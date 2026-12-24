# @wooksjs/ws-client -- Reference

## Contents

- [Overview](#overview)
- [Setup](#setup) — `createWsClient`
- [WsClientOptions](#wsclientoptions) — `protocols`, `reconnect`, `rpcTimeout`, parser/serializer
- [WsClient API](#wsclient-api) — `send`, `call`, `subscribe`, `on`, `close`, lifecycle events
- [Push Listeners](#push-listeners) — matching rules, `WsClientPushEvent`
- [RPC](#rpc) — correlation IDs
- [Reconnection](#reconnection) — `WsClientReconnectOptions`, backoff, queuing, auto-resubscribe
- [WsClientError Codes](#wsclienterror-codes) — 408, 503, 4xx/5xx server codes
- [Patterns](#patterns) — error handling, UI feedback, custom serializer/backoff, typed RPC
- [Rules & Gotchas](#rules--gotchas)
- [See Also](#see-also)

## Overview

Standalone WebSocket client -- no dependency on `@wooksjs/event-core` or any wooks package. Designed to pair with `@wooksjs/event-ws` using the same JSON wire protocol.

Wire protocol types are defined in [event-ws.md](event-ws.md#wire-protocol) -- do not duplicate them here.

Provides:

- Fire-and-forget messaging via `send()`
- RPC (request-response) via `call()` with correlation IDs and timeouts
- Subscriptions via `subscribe()` with auto-resubscribe on reconnect
- Push listeners via `on()` with exact and wildcard path matching
- Auto-reconnection with configurable backoff
- Message queuing when disconnected (with reconnect enabled)

Uses the native `WebSocket` API (browsers and Node.js >= 22). Node.js < 22: the package never imports `ws` itself — expose it as the global before constructing the client: `import { WebSocket } from 'ws'; globalThis.WebSocket = WebSocket as any`; otherwise the constructor throws `TypeError`.

---

## Setup

### `createWsClient(url, options?): WsClient`

Factory function. Create and immediately connect a `WsClient`.

```ts
import { createWsClient } from '@wooksjs/ws-client'

const client = createWsClient('wss://api.example.com/ws', {
  reconnect: true,
  rpcTimeout: 5000,
})
```

The client connects immediately on construction -- there is no `connect()` method. The connection is not there yet when `createWsClient()` returns: **`call()` and `subscribe()` before `onOpen` reject with 503**, also with `reconnect`.

```ts
client.onOpen(async () => { // after every reconnect too: the new connection is in no room
  try {
    await client.call('join', '/chat/general')
  } catch (error) {
    console.error(error) // an unhandled rejection ends a Node.js process
  }
})
```

A browser sends cookies and `Origin` by itself, but no other headers can be added: login and tickets are in [event-ws.md](event-ws.md#login-of-a-browser-client). On an HTTPS page use `wss://`.

---

## WsClientOptions

| Option              | Default          | Effect                                                            |
|---------------------|------------------|--------------------------------------------------------------------|
| `protocols`         | —                | WebSocket sub-protocols (`string \| string[]`)                     |
| `reconnect`         | disabled         | `true` for defaults, or a [WsClientReconnectOptions](#reconnection) object |
| `rpcTimeout`        | `10000`          | ms before `call()` rejects with code 408                           |
| `messageParser`     | `JSON.parse`     | `(raw: string \| ArrayBuffer) => WsReplyMessage \| WsPushMessage` (text frame: string, binary frame: ArrayBuffer) |
| `messageSerializer` | `JSON.stringify` | `(msg: WsClientMessage) => string \| ArrayBuffer \| Uint8Array` (bytes = binary frame, e.g. MessagePack) |

---

## WsClient API

### `client.send(event, path, data?)`

Fire-and-forget message; you do not learn about an error. Queued when disconnected if reconnect is enabled; otherwise silently dropped.

```ts
client.send('message', '/chat/rooms/lobby', { text: 'hello' })
```

### `client.call<T>(event, path, data?): Promise<T>`

RPC call. Auto-generate a correlation ID. Reject with `WsClientError` on timeout, server error, or disconnect.

- Reject with `WsClientError(503)` if not connected
- Reject with `WsClientError(408)` on timeout (default: 10s); the handler may have run anyway
- Reject with `WsClientError(code, message)` if the server replies with an `error`
- Reject with the serializer's error if `data` cannot be serialized (never throws synchronously)
- Resolve with `reply.data` typed as `T`

```ts
const user = await client.call<User>('rpc', '/users/me')
```

### `client.subscribe(path, data?): Promise<() => void>`

Subscribe to a server path. **The server needs handlers for the events `subscribe` and `unsubscribe`** on that path (join / leave the room, [event-ws.md](event-ws.md#chat-rooms-subscribeunsubscribebroadcast)); without them it rejects with 404. Listen with `on()` as well: `subscribe()` only tells the server.

1. Send `{ event: 'subscribe', path, data, id }` via RPC
2. Wait for server confirmation (reply)
3. Store `{ path, data }` for auto-resubscribe on reconnect
4. Return an unsubscribe function that:
   - Remove the stored subscription
   - Send `{ event: 'unsubscribe', path }` (fire-and-forget) if still connected

Several subscribers can share a path: the subscription is kept (and resubscribed) until the last unsubscribe function is called; only that one sends `unsubscribe`.

```ts
const unsub = await client.subscribe('/chat/rooms/lobby')
// later:
unsub() // sends "unsubscribe" event
```

`subscribe()` rejects if the server's subscribe handler throws/rejects -- the subscription is NOT stored in that case.

### `client.on<T>(event, pathPattern, handler): () => void`

Register a client-side push listener; the server is not told, so join or subscribe too. Without `<T>`, `data` is `unknown`. Support exact paths and wildcard (`*`) suffix. Return an unregister function.

```ts
const off = client.on<{ text: string }>('message', '/chat/rooms/*', ({ data, path }) => {
  console.log(`${path}: ${data.text}`)
})
```

See [Push Listeners](#push-listeners) for matching rules.

### `client.close()`

Close the connection. Disable reconnect permanently. Reject all pending RPCs. Clear the message queue.

### Lifecycle Events

```ts
client.onOpen(() => console.log('Connected'))
client.onClose((code, reason) => console.log(`Closed: ${code}`))
client.onError((event) => console.error('Error:', event))
client.onReconnect((attempt) => console.log(`Reconnecting #${attempt}`))
```

`onClose` also runs when the connection could not be opened. Code `1006`: lost network or refused in the upgrade route (not distinguishable; ask over HTTP whether the login is still valid). Other codes come from the server.

All lifecycle methods return an unregister function.

---

## Push Listeners

### `WsClientPushEvent<T>`

Handlers receive a single `WsClientPushEvent<T>` argument (type exported from `@wooksjs/ws-client`):

| Field    | Meaning                                                          |
|----------|-------------------------------------------------------------------|
| `event`  | event type from server                                            |
| `path`   | concrete path from server                                         |
| `params` | route params extracted by the server router (`Record<string, string>`) |
| `data`   | typed payload (`T`)                                               |

### Matching Rules

Two dispatch modes:

1. **Exact match** -- event and path are equal
2. **Wildcard match** -- path pattern ends with `*`: every path that begins like this. All handlers that fit are called

**Exact:**

```ts
client.on('message', '/chat/rooms/lobby', handler)
// Matches: { event: 'message', path: '/chat/rooms/lobby' }
// No match: { event: 'message', path: '/chat/rooms/general' }
```

**Wildcard:**

```ts
client.on('message', '/chat/rooms/*', handler)
// Matches: { event: 'message', path: '/chat/rooms/lobby' }
// Matches: { event: 'message', path: '/chat/rooms/general' }
// No match: { event: 'notification', path: '/chat/rooms/lobby' }
```

The wildcard `*` only works as a **suffix** -- `"/*/rooms"` is NOT supported.

The `params` field comes from the server (extracted by the Wooks router) -- the client does NOT parse path params itself.

---

## RPC

RPC uses correlation IDs to match requests with responses. When `call()` is invoked:

1. Generate an auto-incrementing numeric `id`
2. Send `{ event, path, data, id }` to the server
3. Start a timeout timer
4. Return a `Promise` that resolves/rejects when the server replies with the same `id`

The server must include the `id` in its `WsReplyMessage` for the response to be matched.

Subscriptions build on RPC -- `subscribe()` calls `call('subscribe', path, data)` and remembers the subscription for auto-resubscribe on reconnect.

---

## Reconnection

### WsClientReconnectOptions

| Option       | Default         | Effect                            |
|--------------|-----------------|------------------------------------|
| `enabled`    | required        | must be `true` to enable          |
| `maxRetries` | `Infinity`      | give up after N attempts, without an event; queued `send()`s are never sent |
| `baseDelay`  | `1000`          | initial delay ms                  |
| `maxDelay`   | `30000`         | delay cap ms                      |
| `backoff`    | `'exponential'` | or `'linear'`                     |

Shorthand: pass `reconnect: true` for defaults, `reconnect: false` to disable.

### Backoff Calculation

- Exponential (default): `baseDelay * 2^n`: 1, 2, 4, 8 s … up to `maxDelay`
- Linear: `baseDelay * (n + 1)`: 1, 2, 3 s … up to `maxDelay`

### Reconnection Flow

1. Backoff delay elapses -> new WebSocket connection attempt
2. On open -> reset attempt counter, flush queued messages, re-subscribe all stored subscriptions
3. On failure -> increment attempt, schedule next attempt (up to `maxRetries`)

### `client.onReconnect(handler): () => void`

Register a handler called before each reconnection attempt. Receive the attempt number, beginning at 1.

### Message Queuing

When disconnected and reconnect is enabled:

- `send()` queue messages (serialized strings)
- `call()` reject immediately with code 503 (NOT queued)
- On reconnect success, all queued messages are flushed in order, BEFORE your `onOpen` joins rooms again: for messages that only members may send, use `call()` after `onOpen`

### What the client does not notice

- It never checks whether the server is still there. When the network disappears silently, the connection seems open for a while: `call()` fails with 408, `send()` is lost. For a message that must arrive, use `call()`.
- It also reconnects after a deliberate close. At a logout: `client.onClose((code) => { if (code === 1008) client.close() })`.

### Auto-resubscribe

Subscriptions created via `subscribe()` are stored per path with the `data` of the latest successful `subscribe()`. On successful reconnect, the client calls `call('subscribe', path, data)` for each stored subscription. Failures (a right was taken away) are silent and retried on the next reconnect. What others sent in the meantime is lost: load it over HTTP.

---

## WsClientError Codes

`WsClientError` extends `Error` with a numeric `code` field. Import from `@wooksjs/ws-client`; check `err instanceof WsClientError` when catching `call()` rejections.

| Code  | Meaning                                              | Source           |
| ----- | ---------------------------------------------------- | ---------------- |
| `408` | RPC timeout                                          | Client           |
| `503` | Not connected / connection lost / connection closed  | Client           |
| `4xx` | Server-side client errors (e.g. 403, 404)            | Server reply     |
| `5xx` | Server-side server errors (e.g. 500)                 | Server reply     |

Server error codes come from `WsReplyMessage.error.code`.

---

## Patterns

### RPC with Error Handling

```ts
try {
  const result = await client.call('rpc', '/protected/resource')
} catch (err) {
  if (err instanceof WsClientError) {
    switch (err.code) {
      case 403:
        console.log('Forbidden')
        break
      case 404:
        console.log('Not found')
        break
      case 408:
        console.log('Timeout')
        break
      case 503:
        console.log('Not connected')
        break
      default:
        console.log(`Error ${err.code}: ${err.message}`)
    }
  }
}
```

### Reconnect with UI Feedback

```ts
const client = createWsClient('wss://api.example.com/ws', { reconnect: true })

client.onClose((code, reason) => {
  showBanner('Connection lost, reconnecting...')
})

client.onReconnect((attempt) => {
  updateBanner(`Reconnecting (attempt ${attempt})...`)
})

client.onOpen(() => {
  hideBanner()
})
```

### Custom Serializer

```ts
import { decode, encode } from '@msgpack/msgpack'
import { createWsClient, type WsReplyMessage } from '@wooksjs/ws-client'

const client = createWsClient('wss://api.example.com/ws', {
  messageSerializer: (msg) => encode(msg, { ignoreUndefined: true }),
  messageParser: (raw) => decode(raw as ArrayBuffer) as WsReplyMessage,
})
```

Set the same format on the server. A frame for which the parser throws is dropped.

### Custom Backoff

```ts
const client = createWsClient('wss://api.example.com/ws', {
  reconnect: {
    enabled: true,
    maxRetries: 10,
    baseDelay: 500,
    maxDelay: 15000,
    backoff: 'linear',
  },
})
```

### Typed RPC Calls

```ts
interface CreateRoomResponse {
  roomId: string
  created: boolean
}

const response = await client.call<CreateRoomResponse>('rpc', '/rooms/create', {
  name: 'My Room',
})
console.log(response.roomId)
```

---

## Rules & Gotchas

| #  | Invariant |
|----|-----------|
| 1  | Client connects immediately on construction — no `connect()` method. |
| 2  | `close()` permanently disables reconnection — create a new `WsClient` to reconnect. Queued messages cleared. |
| 3  | Node.js < 22: the package never imports `ws` — set `globalThis.WebSocket` (e.g. from the `ws` package) before constructing the client, or the constructor throws `TypeError`. |
| 4  | `send()` while disconnected queues **only if** `reconnect` is enabled, else silently dropped. |
| 5  | `call()` while disconnected rejects immediately with `WsClientError(503)` — never queued, even with reconnect. |
| 6  | On disconnect, ALL pending RPCs reject with 503 — no retry. |
| 7  | Order on reconnect: backoff reset → flush queue → initiate subscribe RPCs → fire `onOpen` (subscribe RPCs still in flight when `onOpen` runs). |
| 8  | Attempt counter resets on successful connect; a later drop restarts from `baseDelay`. |
| 9  | Auto-resubscribe swallows subscribe errors — next reconnect retries. |
| 10 | `subscribe()` rejects (and does NOT store) if the server's subscribe handler throws — no auto-resubscribe for rejected subscriptions. |
| 11 | RPC IDs auto-increment starting at 1 per `WsClient` instance (not UUIDs, no per-reconnect reset). |
| 12 | Always catch `WsClientError` from `call()` — timeout/disconnect rejections are common. |
| 13 | Wildcard `*` is **suffix-only** (`/path/*`) — not glob/regex. Event type must match exactly. |
| 14 | `params` comes from the server's router extraction — client does NOT parse path params. |
| 15 | Unmatched pushes silently dropped. Handlers run sync in registration order; a handler may unregister itself or others while running. |

Usage tips:
- Enable `reconnect` in production.
- Store returned unsubscribe/unregister functions; call them on teardown.
- Use `send()` for fire-and-forget, `call()` only when a response is required.
- Use `subscribe()` for durable subscriptions (survive reconnects).

---

## See Also

| Ref | Covers |
|-----|--------|
| [event-ws.md](event-ws.md) | server adapter — canonical wire protocol, reply/error semantics, rooms & broadcasting |
