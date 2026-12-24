# WebSocket API

Everything that `@wooksjs/event-ws` and `@wooksjs/ws-client` export.

## The server

### `createWsApp(http?, options?)` {#createwsapp}

Creates an app: an instance of `WooksWs`. The first argument is the HTTP app that it belongs to. Without one, pass only the options and start it with [`listen()`](./connections#without-an-http-app). If you pass a `Wooks` or another app instead of an HTTP app, only the [router](/wooks/shared-router) is shared.

| Option | Default | Meaning |
|---|---|---|
| `maxMessageSize` | `1048576` (1 MB) | the largest message from a client, in bytes. A larger one closes the connection with `1009` |
| `heartbeatInterval` | `30000` | milliseconds between pings, only with `ws.listen()`. `0`: none. With an HTTP app, [send them yourself](./connections#find-dead-connections) |
| `broadcastTransport` | | passes broadcasts to [other processes](./instances) |
| `messageParser` | JSON | `(raw: Buffer \| string) => WsClientMessage`, for [another format](./protocol#custom-serialization) |
| `messageSerializer` | JSON | `(message) => string \| Buffer` |
| `logger` | the console | the [logger](/wooks/advanced/logging) |
| `wsServerAdapter` | the package `ws` | another [WebSocket engine](#another-websocket-engine) |

Type: `TWooksWsOptions`.

### Methods of the app

| Method | |
|---|---|
| `onMessage(event, path, handler)` | adds a [message handler](./handlers) |
| `onConnect(handler)` | sets the handler for a [new connection](./connections#when-a-connection-opens) |
| `onDisconnect(handler)` | sets the handler for the [end of a connection](./connections#when-a-connection-ends) |
| `upgrade()` | accepts the connection. Call it in an `http.upgrade()` route |
| `listen(port, hostname?)` | starts a server without an HTTP app. Resolves when it listens |
| `close()` | closes all connections, and the server of `listen()`. [Details](./connections#stop-the-server) |
| `getServer()` | the `http.Server` of `listen()`, otherwise `undefined` |
| `handleUpgrade(req, socket, head)` | accepts a connection from the `upgrade` event of a Node.js server of your own. It has no HTTP request to read |

`getLogger()` and the other methods of every app are in the [Core API](/wooks/api#wooksadapterbase).

On the HTTP app, `http.upgrade(path, handler)` adds an [upgrade route](./connections).

### `WsError`

`new WsError(code, message?)`: an error for the client, see [What the client gets](./handlers#what-the-client-gets).

## Composables

| Function | Works in |
|---|---|
| [`useWsMessage<T>()`](#usewsmessage) | message handlers |
| [`useWsRooms()`](./rooms) | message handlers |
| [`useWsConnection()`](#usewsconnection) | all WebSocket handlers |
| [`currentConnection()`](./handlers#currentconnection) | all WebSocket handlers |
| [`useWsServer()`](./rooms#from-anywhere) | everywhere, once an app was created. Before that it throws `No active WooksWs adapter` |

The package also exports `useRouteParams()`, `useLogger()` and `useLocale()`, which work in [every kind of event](/wooks/generic-wooks). In a message, those of `@wooksjs/event-http` that read the request [work too](./handlers#use-the-http-request).

### `useWsMessage<T>()` {#usewsmessage}

| Field | |
|---|---|
| `data` | what the client sent, with the type `T`, which is not checked |
| `event`, `path` | as the client sent them |
| `id` | the number of the message, if the client waits for a reply, otherwise `undefined` |
| `raw` | the message before it was parsed: `Buffer \| string` |

### `useWsConnection()` {#usewsconnection}

| Field | |
|---|---|
| `id` | the id of the connection, a random UUID |
| `send(event, path, data?, params?)` | sends a push to this client |
| `close(code?, reason?)` | [closes the connection](./connections#close-a-connection) |
| `context` | the same as `currentConnection()` |

### `currentConnection()` {#currentconnection}

Returns the [event context](/wooks/advanced/wooks-context) of the connection: in `onConnect` and `onDisconnect` the current one, in a message handler its parent. Pass it to a composable to ask about the connection instead of the message, or [keep data](./handlers#currentconnection) in it.

### `useWsRooms()` {#usewsrooms}

`join(room?)`, `leave(room?)`, `rooms()`, `broadcast(event, data?, { room?, excludeSelf? })`. See [Rooms](./rooms). Type of the options: `WsBroadcastOptions`.

### `useWsServer()` {#usewsserver}

`connections()`, `getConnection(id)`, `roomConnections(room)`, `broadcast(event, path, data?, params?)`. See [Send from anywhere](./rooms#from-anywhere).

### `WsConnection`

What `useWsServer()` returns for each connection:

| Member | |
|---|---|
| `id` | its id |
| `rooms` | a `Set` with its rooms. Only read it |
| `ctx` | its [event context](/wooks/advanced/wooks-context) |
| `isOpen` | `false` as soon as one side has begun to close it |
| `alive` | is set to `true` by the answer to a ping |
| `ws` | the socket: `send()`, `ping()`, `terminate()`, `readyState` and others. Type: `WsSocket` |
| `send(event, path, data?, params?)` | sends a push |
| `reply(id, data?)`, `replyError(id, code, message)` | sends the reply to the message with this `id` |
| `sendSerialized(payload)` | sends a string or a `Buffer` as it is |
| `close(code?, reason?)` | closes it |

All four that send do nothing if the connection is not open.

## The client

### `createWsClient(url, options?)` {#createwsclient}

Creates a [client](./client), an instance of `WsClient`, and begins to connect.

| Option | Default | Meaning |
|---|---|---|
| `reconnect` | `false` | `true`, or an object with [waiting times](./reconnect) |
| `rpcTimeout` | `10000` | how long `call()` and `subscribe()` wait for the reply, in milliseconds |
| `protocols` | | the subprotocols for the `WebSocket`, a string or an array |
| `messageParser` | JSON | `(raw: string \| ArrayBuffer) => message`, for [another format](./protocol#custom-serialization) |
| `messageSerializer` | JSON | `(message) => string \| ArrayBuffer \| Uint8Array` |

| Method | |
|---|---|
| `call<T>(event, path, data?)` | [sends and waits](./client#send-and-wait) for the reply |
| `send(event, path, data?)` | [sends without waiting](./client#send-without-waiting) |
| `on<T>(event, path, handler)` | [listens](./client#listen). Returns a function that stops it |
| `subscribe(path, data?)` | [subscribes](./reconnect#subscribe). Resolves with a function that unsubscribes |
| `onOpen`, `onClose`, `onError`, `onReconnect` | [the state of the connection](./client#know-the-state-of-the-connection) |
| `close()` | [ends it for good](./client#close) |

`WsClientError` has a [`code`](./client#send-and-wait) and a `message`.

Types: `WsClientOptions`, `WsClientReconnectOptions`, `WsPushHandler<T>` and `WsClientPushEvent<T>` for handlers of `on()`, `WsFrame` for what a serializer returns, and the [messages](./protocol) `WsClientMessage`, `WsReplyMessage`, `WsPushMessage`. The last three are exported by both packages.

## Tests

Both functions return `run(fn)`, which calls `fn` in the event and returns its result. See [Testing](./testing#test-a-function-without-a-server).

| Option | `prepareTestWsMessageContext()` | `prepareTestWsConnectionContext()` |
|---|---|---|
| `event`, `path` | required | |
| `data`, `messageId`, `rawMessage` | the parts of the message. `rawMessage` is made from the others if you leave it out | |
| `id` | the id of the connection, by default `'test-conn-id'` | the same |
| `params` | the route parameters | the same |
| `parentCtx` | the context of an HTTP request | the same |

Types: `TTestWsMessageContext`, `TTestWsConnectionContext`.

## For adapters

| Export | |
|---|---|
| `createWsConnectionContext(options, { id, ws }, fn)` | runs `fn` in the context of a connection |
| `createWsMessageContext(options, values, fn)` | runs `fn` in the context of a message. `values` are the fields of `wsMessageKind`. `options.parent` is the connection |
| `wsConnectionKind` | the event kind `ws:connection` with the slots `id` and `ws` |
| `wsMessageKind` | the event kind `ws:message` with the slots `data`, `rawMessage`, `messageId`, `messagePath` and `messageEvent` |
| `WsRoomManager` | the class behind the rooms: `join`, `leave`, `leaveAll`, `connections`, `broadcast` |
| `WsBroadcastTransport` | the type of a [transport](./instances): `publish`, `subscribe`, `unsubscribe` |

### Another WebSocket engine

`wsServerAdapter` is an object with `create({ maxPayload })`, which returns `handleUpgrade(req, socket, head, callback)` and `close()`. `maxPayload` is `maxMessageSize`. The callback gets a socket with the methods of `WsSocket`. Types: `WsServerAdapter`, `WsServerInstance`, `WsServerOptions`, `WsSocket`.

```ts
import { createWsApp } from '@wooksjs/event-ws'
import { WebSocketServer } from 'ws'

const ws = createWsApp({
  wsServerAdapter: {
    create({ maxPayload }) {
      const server = new WebSocketServer({
        noServer: true,
        maxPayload,
        perMessageDeflate: true,
      })
      return {
        handleUpgrade: (req, socket, head, callback) => {
          server.handleUpgrade(req, socket, head, (ws) => callback(ws as never))
        },
        close: () => server.close(),
      }
    },
  },
})
```

This one uses `ws` like the default, with compression turned on.
