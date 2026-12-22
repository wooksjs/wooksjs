# Wire Protocol

::: warning Experimental
This package is in an experimental phase. The API may change without following semver until it reaches a stable release.
:::

The server (`@wooksjs/event-ws`) and client (`@wooksjs/ws-client`) communicate using a simple JSON protocol over WebSocket text frames. No custom framing, no binary encoding — just JSON.

[[toc]]

## Message Types

There are three message shapes:

### Client → Server

```ts
interface WsClientMessage {
  event: string            // Event registered with onMessage() (e.g. "message", "join", "subscribe")
  path: string             // Route path (e.g. "/chat/general")
  data?: unknown           // Payload
  id?: string | number     // Correlation ID — present for RPC (call()), absent for fire-and-forget (send())
}
```

### Server → Client: Reply

Sent when the client message included an `id`. Exactly one reply per request.

```ts
interface WsReplyMessage {
  id: string | number               // Matches the client's correlation ID
  data?: unknown                     // Handler return value
  error?: { code: number; message: string }  // Present on error, mutually exclusive with data
}
```

### Server → Client: Push

Server-initiated messages: broadcasts, direct sends, subscription notifications.

```ts
interface WsPushMessage {
  event: string                      // Event type
  path: string                       // Concrete path
  params?: Record<string, string>    // Route params extracted by server router
  data?: unknown                     // Payload
}
```

## Message Flow

### RPC (call)

```
Client                              Server
  │                                   │
  │  { event: "join",                 │
  │    path: "/chat/general",         │
  │    data: { name: "Alice" },       │
  │    id: 1 }                        │
  │ ──────────────────────────────▶  │
  │                                   │ routes by event + path
  │                                   │ runs handler
  │                                   │
  │  { id: 1,                         │
  │    data: { joined: true } }       │
  │ ◀──────────────────────────────  │
```

### Fire-and-forget (send)

```
Client                              Server
  │                                   │
  │  { event: "message",             │
  │    path: "/chat/general",        │
  │    data: { text: "Hi!" } }       │
  │ ──────────────────────────────▶  │
  │                                   │ routes by event + path
  │                                   │ runs handler
  │                                   │ return value ignored (no id)
```

### Push (broadcast)

```
Client A                Server               Client B
  │                       │                     │
  │  { event: "message",  │                     │
  │    path: "/chat/gen", │                     │
  │    data: { text } }   │                     │
  │ ─────────────────────▶│                     │
  │                       │  { event: "message",│
  │                       │    path: "/chat/gen",│
  │                       │    params: { room: "gen" },
  │                       │    data: { text } } │
  │                       │────────────────────▶│
```

## Routing

The server routes incoming messages using `event` as the method and `path` as the route pattern, identical to how HTTP uses `GET`/`POST` + URL:

```ts
// Server
ws.onMessage('join', '/chat/:room', handler)     // matches event="join", path="/chat/general"
ws.onMessage('message', '/chat/:room', handler)  // matches event="message", path="/chat/general"
ws.onMessage('query', '/users/:id', handler)     // matches event="query", path="/users/42"
ws.onMessage('echo', '/*', handler)              // matches event="echo", any path
```

Route parameters are extracted by the router and available via `useRouteParams()`.

Only events registered with `onMessage()` are reachable. When the router is shared with an HTTP, CLI or workflow app, a message such as `{ "event": "GET", "path": "/users" }` does not reach the `GET /users` route: it gets the same `404` as any unknown event.

## Error Responses

### Handler error

When a handler throws and the client sent an `id`:

```json
{ "id": 1, "error": { "code": 400, "message": "Name is required" } }
```

### No matching handler

When no handler matches the event + path and the client sent an `id`:

```json
{ "id": 1, "error": { "code": 404, "message": "Not found" } }
```

### Unhandled error

When a non-`WsError` exception is thrown:

```json
{ "id": 1, "error": { "code": 500, "message": "Internal Error" } }
```

If the client didn't send an `id`, nothing is sent to the client; unexpected (non-`WsError`) exceptions are logged server-side, while thrown `WsError` instances are silently swallowed.

## Message Discrimination

The client distinguishes incoming messages by shape:

| Shape | Type | Routed to |
|-------|------|----------|
| Has `id` field | Reply | RPC tracker — resolves or rejects a pending `call()` |
| Has `event` + `path` fields | Push | Push dispatcher — fires matching `on()` handlers |
| Unparseable | — | Silently dropped |

## Edge Cases

| Scenario | Behavior |
|----------|---------|
| Message exceeds `maxMessageSize` (default: 1 MB) | The connection is closed with code `1009` |
| Message arrives while an async `onConnect` is pending | Held, then handled in order once the connection is accepted. More than 1000 messages, or more bytes than 1 MB (`maxMessageSize` when larger), close the connection with code `1008` |
| Message arrives after the server closed the connection | Ignored |
| JSON parse failure, or `event` / `path` is not a string | Silently dropped |
| No handler matched, no `id` | Silently dropped |
| No handler matched, has `id` | `{ id, error: { code: 404, message: "Not found" } }` |

## Custom Serialization

Both server and client support pluggable serialization for advanced use cases (e.g. MessagePack, CBOR):

```ts
// Server
const ws = createWsApp(http, {
  messageParser: myDecode,
  messageSerializer: myEncode,
})

// Client
const client = createWsClient(url, {
  messageParser: myDecode,
  messageSerializer: myEncode,
})
```

Both sides must use the same serialization format.

A broadcast (`useWsServer().broadcast()`, `useWsRooms().broadcast()`) serializes its message **once** and sends the same frame to every open recipient, so the server serializer must not produce per-recipient output.
