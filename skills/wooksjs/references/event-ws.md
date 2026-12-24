# @wooksjs/event-ws -- API Reference

WebSocket adapter for Wooks. Path-based message routing, connection management, rooms, and broadcasting.

Key imports (everything ships from the package root — no subpath exports):

```ts
import {
  createWsApp, WooksWs, WsError, WsRoomManager,
  useWsConnection, useWsMessage, useWsRooms, useWsServer, currentConnection,
  prepareTestWsConnectionContext, prepareTestWsMessageContext,
} from '@wooksjs/event-ws'
```

## Contents

- [Context Layers](#context-layers) — connection vs message context
- [Wire Protocol](#wire-protocol) — `WsClientMessage`, `WsReplyMessage`, `WsPushMessage`
- [App Setup](#app-setup) — `createWsApp`, `TWooksWsOptions`
- [WooksWs Class](#wooksws-class) — `onMessage`, `onConnect`, `onDisconnect`, `upgrade`, `handleUpgrade`, `listen`, `close`
- [WsError](#wserror)
- [Composables](#composables) — `useWsConnection`, `useWsMessage`, `useWsRooms`, `useWsServer`, `currentConnection`
- [Rooms & Broadcasting](#rooms--broadcasting) — `WsRoomManager`, `WsBroadcastTransport`, `WsConnection`
- [Patterns](#patterns) — login + `Origin`, logout, ticket, standalone, chat rooms, Redis transport, custom serializer, dead connections, shutdown
- [Testing](#testing) — `prepareTestWsConnectionContext`, `prepareTestWsMessageContext`
- [Rules & Gotchas](#rules--gotchas)
- [See Also](#see-also)

## Context Layers

The adapter creates two nested `EventContext` layers per connection:

1. **Connection context** (`ws:connection` kind) -- long-lived, one per connected client. Seeded with `id` (UUID) and `ws` (WsSocket). Created via `createWsConnectionContext`.
2. **Message context** (`ws:message` kind) -- short-lived, one per incoming message. Parent is the connection context. Created via `createWsMessageContext`.

Context availability by handler type:

| Handler         | Connection ctx | Message ctx |
|-----------------|:--------------:|:-----------:|
| `onConnect`     | yes            | no          |
| `onDisconnect`  | yes            | no          |
| `onMessage`     | yes (parent)   | yes         |

With `http.upgrade()`, the HTTP context is the parent of the connection context: `useHeaders()`, `useCookies()`, `useAuthorization()`, `useUrlParams()`, `useRequest()` work in every message and show the request as it was at connect time. `useResponse()` is `undefined`. `useRouteParams()` gives the params of the message; those of the upgrade route: `useRouteParams(currentConnection())`.

A composable called in the upgrade route or in `onConnect` is computed once and shared by all messages of the connection ([event-core.md](event-core.md#parent-chain-behavior)). Own data per connection: `currentConnection().set(myKey, value)`.

### Event Kinds

| Kind            | Seeded slots                                                                                          |
|-----------------|-------------------------------------------------------------------------------------------------------|
| `ws:connection` | `id` (UUID string), `ws` (`WsSocket`)                                                                  |
| `ws:message`    | `data` (unknown), `rawMessage` (Buffer/string), `messageId` (string/number/undefined), `messagePath`, `messageEvent` |

`wsConnectionKind` / `wsMessageKind` are exported from `@wooksjs/event-ws` for advanced slot access.

---

## Wire Protocol

Three message types define the client-server protocol. This is the canonical definition -- `ws-client.md` references these types.

### WsClientMessage (client -> server)

```ts
interface WsClientMessage {
  event: string           // event registered with onMessage() (e.g. "message", "rpc", "subscribe")
  path: string            // route path (e.g. "/chat/rooms/lobby")
  data?: unknown          // payload
  id?: string | number    // correlation ID -- triggers a reply when present
}
```

### WsReplyMessage (server -> client reply)

```ts
interface WsReplyMessage {
  id: string | number                        // matches the client's id
  data?: unknown                             // handler return value; null when it returns nothing
  error?: { code: number; message: string }  // mutually exclusive with data
}
```

### WsPushMessage (server -> client push)

```ts
interface WsPushMessage {
  event: string                       // event type
  path: string                        // concrete path; for a broadcast the room name
  params?: Record<string, string>     // route params extracted by server router
  data?: unknown                      // payload
}
```

---

## App Setup

### `createWsApp(wooksOrOpts?, opts?)`

Factory that creates a `WooksWs` instance.

- `wooksOrOpts` -- the HTTP app (integration), or `TWooksWsOptions` (standalone). A `Wooks` or another kind of app shares only the router
- `opts` -- `TWooksWsOptions` when the first arg is a Wooks instance

Returns: `WooksWs`

```ts
// HTTP-integrated (recommended). Create it before http.listen()
const http = createHttpApp()
const ws = createWsApp(http)
http.upgrade('/ws', () => ws.upgrade()) // the address; message paths are something else

// Standalone
const ws = createWsApp({ heartbeatInterval: 30_000 })
```

### TWooksWsOptions

| Option               | Default                | Effect                                                                          |
|----------------------|------------------------|----------------------------------------------------------------------------------|
| `heartbeatInterval`  | `30000`                | ping interval ms; `0` disables. Standalone `listen()` mode only, else see [Dead connections](#dead-connections) |
| `messageParser`      | JSON parse + shape check | `(raw: Buffer \| string) => WsClientMessage`                                   |
| `messageSerializer`  | `JSON.stringify`       | `(msg: WsReplyMessage \| WsPushMessage) => string \| Buffer`                     |
| `logger`             | built-in logger        | `TConsoleBase`                                                                   |
| `maxMessageSize`     | 1 MB                   | largest incoming message; a larger one closes the connection with 1009           |
| `wsServerAdapter`    | `ws`-based default     | custom WS engine factory (see below)                                             |
| `broadcastTransport` | —                      | cross-instance pub/sub (see [Rooms & Broadcasting](#rooms--broadcasting))        |

### WsSocket / WsServerAdapter

`WsSocket` is a minimal WebSocket interface compatible with `ws`, uWebSockets.js, and Bun. Methods: `send(data)`, `close(code?, reason?)`, `on('message'|'close'|'error'|'pong', handler)`, `ping()`, optional `terminate()`, `readonly readyState`.

`WsServerAdapter` is a factory (`{ create({ maxPayload }): WsServerInstance }`, `maxPayload` = `maxMessageSize`) for custom WS engine integration. `WsServerInstance` provides `handleUpgrade(req, socket, head, cb)` and `close()`.

---

## WooksWs Class

Extends `WooksAdapterBase`, implements `WooksUpgradeHandler`.

### `ws.onMessage(event, path, handler)`

Register a routed message handler. Supports path params via the Wooks router. Only events registered here are reachable by clients — never HTTP, CLI or workflow routes of a shared router, also when an event is named like an HTTP method.

Messages are handled in parallel: the next one does not wait for an async handler, replies can overtake each other. Several handlers for one event and path: the next runs only if the one before throws; only the last error is reported.

```ts
ws.onMessage('message', '/chat/rooms/:roomId', () => {
  const { data } = useWsMessage<{ text: string }>() // T is not checked, data may be undefined
  if (typeof data?.text !== 'string') throw new WsError(400, 'text is missing')
  return { ok: true }
})
```

### `ws.onConnect(handler)` / `ws.onDisconnect(handler)`

Register handlers for connection lifecycle. Both run inside the connection context. Throwing or rejecting in `onConnect` closes the connection immediately.

While an async `onConnect` is pending, incoming messages are held and then handled in order (above 1000 messages or 1 MB — `maxMessageSize` when larger — the connection is closed with 1008), and the connection is not in `useWsServer().connections()`. `onDisconnect` runs once per connection `onConnect` accepted, also when the client left while `onConnect` was pending (then right after it succeeds); never for rejected connections. `onConnect` that calls `close()` and returns: not listed, no messages handled, `onDisconnect` runs (throw to refuse without it). Messages received after the server called `close()` are ignored.

Each accepts exactly ONE handler — calling `onConnect`/`onDisconnect` again replaces the previous handler (last registration wins). Compose multiple concerns (auth + metrics + ...) inside a single handler.

### `ws.upgrade()`

Complete the WebSocket handshake from inside an HTTP UPGRADE route handler. Reads `req`/`socket`/`head` from the current HTTP context. The HTTP context becomes the parent of the WS connection context. Usage: `http.upgrade('/ws', () => ws.upgrade())`. Refuse by throwing an `HttpError` before it: the upgrade request is answered with that status and no body (`WsError` with an HTTP status likewise, any other `WsError` code → 403, unexpected errors → 500); a browser cannot read the status, it only sees close code 1006. To give a page a reason, accept and throw a `WsError` in `onConnect`.

### `ws.handleUpgrade(req, socket, head)`

Called by the HTTP adapter when the app has NO UPGRADE route at all: then **every path is accepted, unchecked** — always register one. With at least one `http.upgrade()` route, an upgrade to any other path is a `404`. Signature: `handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void`

### `ws.listen(port, hostname?)` / `ws.close()` / `ws.getServer()`

`listen` starts a standalone server (without `event-http`), returns `Promise<void>`, starts heartbeat automatically. `close` stops the heartbeat, closes the WS server and all connections, also those whose `onConnect` is still pending (code 1001 "Server shutting down"; clients that have not answered after 2 s are dropped via `WsSocket.terminate`, if the socket has it); it also stops the `http.Server` created by `listen()`, not one of `event-http`: there `ws.close()` first, then `await http.close()` (it waits until all connections are gone). `getServer` returns the underlying `http.Server` (standalone mode) or `undefined`.

---

## WsError

Error class with a numeric `code` following HTTP conventions. Throw in any handler to send a structured error reply.

```ts
class WsError extends Error {
  constructor(readonly code: number, message?: string)
}

// Usage
throw new WsError(403, 'Forbidden')
throw new WsError(404, 'Not found')
```

Throw it: a returned `WsError` is sent as an ordinary value. It is not logged.

When thrown in `onConnect`, the connection is rejected with WebSocket close code:
- 401/403 -> close code 1008 (Policy Violation)
- Other -> close code 1011 (Internal Error)

The error message is the close reason, cut to 123 bytes (protocol limit; `close()` cuts its `reason` the same way).

When thrown in `onMessage`, the error is sent as a `WsReplyMessage` (only if the client message had an `id`).

---

## Composables

### `useWsConnection(ctx?)`

Access the current WebSocket connection. Works in both connection and message contexts (traverses parent chain).

```ts
{
  id: string                                          // unique connection ID (UUID)
  send(event: string, path: string, data?: unknown,
       params?: Record<string, string>): void         // push message to this client
  close(code?: number, reason?: string): void         // close the connection
  context: EventContext                                // the connection EventContext
}
```

### `useWsMessage<T>(ctx?)`

Access the current message. **Only available in message context** (`onMessage` handlers).

```ts
{
  data: T                              // parsed message data (generic typed)
  raw: Buffer | string                 // raw message before parsing
  id: string | number | undefined      // correlation ID (undefined = fire-and-forget)
  path: string                         // message path
  event: string                        // message event type
}
```

### `useWsRooms(ctx?)`

Room management scoped to the current connection and message path. **Only available in message context.**

```ts
{
  join(room?: string): void             // default: current message path
  leave(room?: string): void            // default: current message path
  broadcast(event: string, data?: unknown, options?: WsBroadcastOptions): void // path of the push = the room
  rooms(): string[]                     // rooms this connection has joined
}
```

```ts
interface WsBroadcastOptions {
  room?: string          // target room (default: current message path)
  excludeSelf?: boolean  // exclude sender (default: true)
}
```

- **Rooms check nothing**: whoever can send your `join` event is in, and `broadcast()` works for non-members. Check rights in the handler; members only: `rooms().includes(useWsMessage().path)`.
- The default room is the path as the client wrote it: `/chat/my%20room` and `/chat/my room` reach one handler but are two rooms. Name the room yourself from the decoded param: `` `chat:${useRouteParams().get('room')}` ``.
- Throws in `onConnect` / `onDisconnect`: a client joins with its first message.

### `useWsServer()`

Server-wide operations. **Not a `defineWook`** -- works anywhere. Inside a WS handler it reads the adapter the connection belongs to, elsewhere the most recently constructed one.

```ts
{
  connections(): Map<string, WsConnection>
  broadcast(event: string, path: string, data?: unknown, params?: Record<string, string>): void
  getConnection(id: string): WsConnection | undefined
  roomConnections(room: string): Set<WsConnection>
}
```

Broadcasts (`useWsServer().broadcast()`, `useWsRooms().broadcast()`, transport-delivered room messages) call `messageSerializer` **once per broadcast** and send the same frame to every open recipient — keep the serializer pure (no per-recipient output).

`useWsServer()` sees the current instance only, `broadcast()` included; `broadcastTransport` applies to `useWsRooms().broadcast()` alone. To reach everybody across instances, let each client join one common room.

### `currentConnection(ctx?)`

Returns the connection `EventContext` in every WS handler: the parent of `current()` in `onMessage`, `current()` itself in `onConnect`/`onDisconnect`. Same as `useWsConnection().context`. Throws outside a WS connection.

### Re-exports from @wooksjs/event-core

`useRouteParams` and `useLogger` are re-exported for convenience. See `event-core.md` for full API.

---

## Rooms & Broadcasting

### WsRoomManager

Internal — use `useWsRooms()` in handlers. A connection leaves all rooms by itself when it closes; joining with a closed one does nothing.

### WsBroadcastTransport

Pluggable transport for multi-instance broadcasting:

```ts
interface WsBroadcastTransport {
  publish(channel: string, payload: string): void | Promise<void>
  subscribe(channel: string, handler: (payload: string) => void): void | Promise<void>
  unsubscribe(channel: string): void | Promise<void>
}
```

Broadcast flow:
1. Local connections in the room receive the message directly
2. If a transport is configured, the message is published to channel `ws:room:{roomName}`
3. Other instances receive it via transport subscription and forward to their local connections

The transport must NOT call the handler for messages that this instance published itself: local members already have them and would get each message twice. A method that throws or rejects is logged (not retried); handlers and local delivery are unaffected.

Transport payload format (JSON-stringified):

```ts
{ event: string, path: string, data?: unknown, params?: Record<string, string>, excludeId?: string }
```

### WsConnection

Obtained via `useWsServer().connections()` / `getConnection(id)` / `roomConnections(room)`. Methods: `send(event, path, data?, params?)`, `reply(id, data?)`, `replyError(id, code, message)`, `sendSerialized(payload)`, `close(code?, reason?)`. Fields: `id`, `ws` (`ping()`, `terminate?.()`), `ctx` (event context), `rooms` (read only), `alive`, `isOpen`. Send methods silently drop if `ws.readyState !== 1` (not OPEN). `sendSerialized(payload)` sends an already serialized frame as is (no `messageSerializer` call).

---

## Patterns

### Login of a browser client

A page cannot add headers to a WebSocket, but the browser sends the cookies of your site — **also when a foreign page opens the connection**. So check the login AND the `Origin`, in the upgrade route:

```ts
import { defineWook } from '@wooksjs/event-core'

const pages = ['https://chat.example.com']

const useUser = defineWook(async () => {
  const user = await findUser(useCookies().getCookie('sid'))
  if (!user) throw new HttpError(401, 'Log in first')
  return user
})

http.upgrade('/ws', async () => {
  const { origin } = useHeaders()
  if (!origin || !pages.includes(origin)) throw new HttpError(403, 'Unknown origin')
  await useUser()
  ws.upgrade()
})

ws.onMessage('say', '/chat/:room', async () => {
  const { name } = await useUser() // from the login, never from the message; loaded once per connection
  useWsRooms().broadcast('said', { from: name, text: useWsMessage<{ text: string }>().data?.text })
})
```

- `SameSite` does not replace the `Origin` check (sibling subdomains are the same site), `Origin` does not replace the login (programs send any `Origin`).
- Clients that are not browsers: a route of their own with `useAuthorization()`.
- The check runs once per connection. At logout, close the open ones of this process:

```ts
for (const connection of useWsServer().connections().values()) {
  if (useCookies(connection.ctx).getCookie('sid') === sid) connection.close(1008, 'Logged out')
}
```

### Ticket instead of a cookie

For a page on another site. `POST /ticket` (normal login over HTTP, with [CORS](event-http.md#cors) for that page only) returns a ticket that works once and for seconds:

```ts
const tickets = new Map<string, string>() // several instances: a common store
const userName = key<string>('userName')

http.post('/ticket', async () => {
  const { name } = await useUser() // here: your login over HTTP, e.g. a bearer token
  const ticket = randomUUID()
  tickets.set(ticket, name)
  setTimeout(() => tickets.delete(ticket), 30_000).unref()
  return { ticket }
})

http.upgrade('/ws', () => {
  const ticket = useUrlParams().params().get('ticket') ?? ''
  const name = tickets.get(ticket)
  tickets.delete(ticket)
  if (!name) throw new HttpError(401, 'Ask for a new ticket')
  current().set(userName, name) // messages read it: current().get(userName)
  ws.upgrade()
})
```

Client: `createWsClient(`wss://api.example.com/ws?ticket=${ticket}`)`, without `reconnect` (a used ticket is refused): make a new client with a new ticket. Never put a session id or long-lived token into the address, addresses end up in logs.

### Standalone mode

Accepts every client on every path: no upgrade route, no HTTP request, so neither cookie nor `Origin` can be checked. Only for trusted clients, not for the internet.

```ts
const ws = createWsApp({ heartbeatInterval: 30_000 })
ws.onMessage('rpc', '/users/:id', () => {
  const { params } = useRouteParams()
  return { userId: params.id }
})
await ws.listen(3000)
```

### Chat rooms (subscribe/unsubscribe/broadcast)

```ts
ws.onMessage('subscribe', '/chat/rooms/:roomId', () => { useWsRooms().join(); return { subscribed: true } })
ws.onMessage('unsubscribe', '/chat/rooms/:roomId', () => { useWsRooms().leave(); return { unsubscribed: true } })
ws.onMessage('message', '/chat/rooms/:roomId', () => {
  const { data } = useWsMessage<{ text: string }>()
  useWsRooms().broadcast('message', data)  // excludes sender by default
  return { sent: true }
})
```

### Redis broadcast transport

```ts
import { randomUUID } from 'node:crypto'
import type { WsBroadcastTransport } from '@wooksjs/event-ws'
import { createClient } from 'redis'

export async function redisTransport(url: string): Promise<WsBroadcastTransport> {
  const me = randomUUID() // names this process
  const pub = createClient({ url })
  const sub = pub.duplicate() // a client that listens cannot publish
  for (const client of [pub, sub]) client.on('error', console.error)
  await Promise.all([pub.connect(), sub.connect()])
  return {
    async publish(channel, payload) {
      await pub.publish(channel, `${me} ${payload}`)
    },
    async subscribe(channel, handler) {
      await sub.subscribe(channel, (message) => {
        const end = message.indexOf(' ')
        if (message.slice(0, end) !== me) handler(message.slice(end + 1)) // skip our own
      })
    },
    async unsubscribe(channel) {
      await sub.unsubscribe(channel)
    },
  }
}

const ws = createWsApp(http, { broadcastTransport: await redisTransport('redis://localhost:6379') })
```

Nothing is stored: a client that is offline at that moment misses the message. From an HTTP route or `onDisconnect`, publish to a channel of your own and send with `roomConnections()` in each process.

### Custom serializer (e.g. MessagePack)

```ts
import { decode, encode } from '@msgpack/msgpack'

const ws = createWsApp(http, {
  messageParser: (raw) => decode(raw as Buffer) as WsClientMessage,
  messageSerializer: (msg) => Buffer.from(encode(msg, { ignoreUndefined: true })),
})
```

The client needs the same format: [ws-client.md](ws-client.md#custom-serializer). The transport between processes always uses JSON.

### Broadcast from outside message context

```ts
const { roomConnections } = useWsServer()
for (const conn of roomConnections('/chat/rooms/lobby')) {
  conn.send('notification', '/chat/rooms/lobby', { text: 'New event!' })
}
```

Also the way to tell a room in `onDisconnect` that somebody left: loop over `getConnection(id)?.rooms`, before the first `await` (then they are empty). During `ws.close()` it finds nothing.

### Dead connections

With an HTTP app nothing pings the clients. Do it yourself (it also keeps proxies from closing quiet connections):

```ts
setInterval(() => {
  for (const connection of useWsServer().connections().values()) {
    if (!connection.alive) {
      connection.ws.terminate?.()
      continue
    }
    connection.alive = false // the pong sets it to true
    connection.ws.ping()
  }
}, 30_000).unref()
```

---

## Testing

Whole app: `createHttpApp({}, new Wooks())`, `await http.listen(0)`, connect with `createWsClient()` (Node.js 22+), wait for `onOpen`; at the end close the clients, `ws.close()`, `await http.close()`. The global `WebSocket` of Node.js takes headers for login tests: `new WebSocket(url, { headers: { origin, cookie } } as never)`.

One function without a server: the helpers below.

### `prepareTestWsConnectionContext(options?)`

Create a connection context with a mock `WsSocket`. Returns a runner function `<T>(cb: (...a: any[]) => T) => T`.

| Option      | Default          | Effect                                       |
|-------------|------------------|----------------------------------------------|
| `id`        | `'test-conn-id'` | connection ID                                |
| `params`    | —                | pre-set route params                         |
| `parentCtx` | —                | parent context (e.g. an HTTP test context)   |

```ts
import { prepareTestWsConnectionContext, useWsConnection } from '@wooksjs/event-ws'

const runInCtx = prepareTestWsConnectionContext({ id: 'conn-1' })

runInCtx(() => {
  const { id } = useWsConnection()
  expect(id).toBe('conn-1')
})
```

### `prepareTestWsMessageContext(options)`

Create a message context with a parent connection context. Both contexts are fully seeded. Returns a runner function. Accepts all `prepareTestWsConnectionContext` options plus:

| Option       | Default                       | Effect                                  |
|--------------|-------------------------------|------------------------------------------|
| `event`      | required                      | message event type                       |
| `path`       | required                      | message path                             |
| `data`       | —                             | parsed message data                      |
| `messageId`  | —                             | correlation ID                           |
| `rawMessage` | `JSON.stringify` of the message | raw message before parsing             |

```ts
import { prepareTestWsMessageContext, useWsMessage } from '@wooksjs/event-ws'

const runInCtx = prepareTestWsMessageContext({
  event: 'message',
  path: '/chat/lobby',
  data: { text: 'hello' },
  messageId: 42,
})

runInCtx(() => {
  const { data, id, path } = useWsMessage<{ text: string }>()
  expect(data.text).toBe('hello')
  expect(id).toBe(42)
  expect(path).toBe('/chat/lobby')
})
```

### Testing with adapter state

Composables that read adapter state (`useWsRooms`, `useWsServer`) require a constructed adapter — call `createWsApp({})` once in test setup (the `WooksWs` constructor publishes the adapter state singleton):

```ts
import { createWsApp } from '@wooksjs/event-ws'

beforeAll(() => { createWsApp({}) })
```

### Testing with HTTP parent / route params

Pass `parentCtx` to simulate HTTP-integrated mode — build it with `prepareTestHttpContext` from `@wooksjs/event-http`. Pass `params` to pre-set route params:

```ts
import { current } from '@wooksjs/event-core'
import { prepareTestHttpContext } from '@wooksjs/event-http'

const httpCtx = prepareTestHttpContext({ url: '/ws' })(() => current())
const runInCtx = prepareTestWsMessageContext({
  event: 'message', path: '/chat/rooms/lobby',
  params: { roomId: 'lobby' }, parentCtx: httpCtx,
})
runInCtx(() => {
  expect(currentConnection().parent).toBe(httpCtx)
  expect(useRouteParams().params.roomId).toBe('lobby')
})
```

---

## Rules & Gotchas

| #  | Invariant |
|----|-----------|
| 1  | Handler return value is sent as a reply only if the client message had `id`. Fire-and-forget messages get no reply, not even an error. |
| 2  | Unmatched event/path: error reply `{ code: 404, message: 'Not found' }` if the message has an `id`; silently dropped otherwise. |
| 3  | A non-`WsError` throw from a handler replies `{ code: 500, message: 'Internal Error' }` (when `id` present) and is logged; `WsError` code/message pass through verbatim. |
| 4  | `useWsMessage()` / `useWsRooms()` throw outside message context (e.g. in `onConnect`/`onDisconnect`). |
| 5  | `useWsServer()` is NOT a `defineWook` — works anywhere, but throws until a `WooksWs` adapter has been constructed. |
| 6  | `useWsServer()` reaches connections on the current instance only — see [`useWsServer`](#usewsserver). |
| 7  | `useWsConnection().send()` silently drops when `ws.readyState !== 1`. |
| 8  | HTTP-integrated mode: connection context's parent is HTTP context, so HTTP composables (headers/cookies) work in WS handlers — by design. |
| 9  | `onConnect`/`onDisconnect` each hold exactly ONE handler — a second registration silently replaces the first. |
| 10 | `WsError` in `onConnect`: 401/403 → WS close code 1008; others → 1011, reason = its message. Any other error: 1011 `Internal Error`, logged. |
| 11 | A message exceeding `maxMessageSize` (default 1MB) closes the connection with 1009. Invalid JSON, or a non-string `event`/`path`, is silently dropped (no error reply). |
| 12 | Heartbeat runs only in standalone `listen()` mode — it is NOT started in HTTP-integrated mode — see [Dead connections](#dead-connections). |
| 13 | Heartbeat interval defaults to 30s; set to 0 to disable. Dead connections are closed (1001 "Heartbeat timeout") on the next interval tick. |
| 14 | `ws.close()` stops the `http.Server` created by `listen()`; in HTTP-integrated mode the server stays up until `http.close()`. |
| 15 | `excludeSelf` is per connection — same user on multiple sockets will still get the broadcast on other sockets. |
| 16 | The `ws` package is a peer dependency — install explicitly. |
| 17 | Cookie login without an `Origin` check lets any web page connect as your user — see [Login](#login-of-a-browser-client). |

Testing:

| # | Invariant |
|---|-----------|
| 1 | Use `prepareTestWs*Context` helpers — do not construct `EventContext` manually. Build an HTTP parent with `prepareTestHttpContext` from `@wooksjs/event-http`. |
| 2 | `prepareTestWsMessageContext` requires `event` and `path`. |
| 3 | Mock `WsSocket` has `readyState = 1` (OPEN) and no-op methods. For assertions on sent messages, wire a custom mock. |
| 4 | Test contexts use `console` as the logger — no direct override. |
| 5 | Composables that read adapter state (`useWsRooms`, `useWsServer`) need `createWsApp({})` called once in test setup; `useWsConnection` does not. |

---

## See Also

| Ref | Covers |
|-----|--------|
| [ws-client.md](ws-client.md) | client counterpart — `createWsClient`, RPC, reconnection, push listeners |
| [event-http.md](event-http.md) | HTTP adapter — `http.upgrade` routes, `prepareTestHttpContext` |
| [event-core.md](event-core.md) | `EventContext`, `current()`, `useRouteParams`, `useLogger` |
