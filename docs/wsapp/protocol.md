# Wire Protocol

What the server and the client send to each other. You need this page to write a client in another language, or to use another format than JSON. Each message is one JSON object in a WebSocket text frame.

## Messages

### From the client

```json
{ "event": "say", "path": "/chat/general", "data": { "text": "Hi" }, "id": 1 }
```

| Field | Type | |
|---|---|---|
| `event` | string | the first argument of [`onMessage()`](./handlers) |
| `path` | string | a path that fits the pattern of the handler |
| `data` | anything | optional |
| `id` | string or number | optional. With an `id` the server replies. Use another one for each message that waits for its reply |

### Reply

One reply for each message with an `id`, with the same `id`. It has either `data` or `error`:

```json
{ "id": 1, "data": { "saved": true } }
```

```json
{ "id": 1, "error": { "code": 400, "message": "Say something" } }
```

`data` is `null` if the handler returns nothing. Replies may come in another order than the messages.

### Push

What the server sends by itself. It has no `id`:

```json
{ "event": "said", "path": "/chat/general", "params": { "room": "general" }, "data": { "text": "Hi" } }
```

`params` and `data` may be missing. `path` of a broadcast is the name of the [room](./rooms).

`@wooksjs/ws-client` uses the events `subscribe` and `unsubscribe` for its [subscriptions](./reconnect#subscribe). For the server they are ordinary events.

## Which message gets what

| Message | Without `id` | With `id` |
|---|---|---|
| the handler returns | nothing | the reply |
| the handler throws a `WsError` | nothing | its code and message |
| the handler throws another error | nothing, the error is logged | `500`, `Internal Error`, the error is logged |
| no handler for event and path | nothing | `404`, `Not found` |
| not JSON, or `event` or `path` is not a string | nothing | nothing |
| arrives while [`onConnect`](./connections#when-a-connection-opens) is running | is handled afterwards | is handled afterwards |
| arrives after the server has closed the connection | nothing | nothing |

## Close codes

| Code | When the server sends it |
|---|---|
| `1001` | the server stops (`Server shutting down`), or a client did not answer a ping (`Heartbeat timeout`, only [without an HTTP app](./connections#without-an-http-app)) |
| `1008` | `onConnect` threw a `WsError` with 401 or 403, or the client sent [too much](./connections#when-a-connection-opens) before it was accepted |
| `1009` | a message was larger than `maxMessageSize`, by default 1 MB (1,048,576 bytes) |
| `1011` | `onConnect` threw another error |

A server that refuses the upgrade answers with an [HTTP status](./connections#refuse-a-connection) instead.

## Another format {#custom-serialization}

Both sides can use another format, for example [MessagePack](https://msgpack.org), which is smaller than JSON and can hold bytes. Set the functions on both sides:

```ts
// server.ts
import { decode, encode } from '@msgpack/msgpack'
import { createHttpApp } from '@wooksjs/event-http'
import { createWsApp, type WsClientMessage } from '@wooksjs/event-ws'

const http = createHttpApp()
const ws = createWsApp(http, {
  messageParser: (raw) => decode(raw as Buffer) as WsClientMessage,
  messageSerializer: (message) => Buffer.from(encode(message, { ignoreUndefined: true })),
})
```

```ts
// client.ts
import { decode, encode } from '@msgpack/msgpack'
import { createWsClient, type WsReplyMessage } from '@wooksjs/ws-client'

const client = createWsClient('ws://localhost:3000/ws', {
  messageParser: (raw) => decode(raw as ArrayBuffer) as WsReplyMessage,
  messageSerializer: (message) => encode(message, { ignoreUndefined: true }),
})
```

| | Parser gets | Serializer returns |
|---|---|---|
| Server | `Buffer`, or a string from a WebSocket engine other than `ws` | a string, or a `Buffer` for a binary frame |
| Client | a string for a text frame, an `ArrayBuffer` for a binary one | a string, or an `ArrayBuffer` or `Uint8Array` for a binary frame |

A message for which the parser throws is dropped without a reply. A broadcast is serialized once, and all clients get the same bytes.

A [transport](./instances) between processes always uses JSON. So bytes inside `data` do not survive a broadcast to another process.

## Next

- [Handle messages](./handlers)
- [Client](./client)
