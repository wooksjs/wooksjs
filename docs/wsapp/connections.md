# Accept and Close Connections

Every connection begins at an upgrade route. The route accepts it with `ws.upgrade()` or refuses it with an error. Two more handlers run when a connection has opened and when it is over.

```ts
import { createHttpApp, HttpError, useUrlParams } from '@wooksjs/event-http'
import { createWsApp, useWsConnection } from '@wooksjs/event-ws'

const http = createHttpApp()
const ws = createWsApp(http)

http.upgrade('/ws', () => {
  if (useUrlParams().params().get('v') !== '2') throw new HttpError(400, 'Reload the page')
  ws.upgrade()
})

ws.onConnect(() => {
  const { id, send } = useWsConnection()
  console.log(`${id} is here`)
  send('welcome', '/', { id })
})

ws.onDisconnect(() => {
  console.log(`${useWsConnection().id} has left`)
})

http.listen(3000)
```

To check a login, see [Log in users](./login).

Create the WebSocket app before you call `http.listen()`. Routes and handlers can be added later.

## Refuse a connection

| In the upgrade route | The client gets |
|---|---|
| `throw new HttpError(401)`, or a `WsError` with this number | the status `401` |
| any other error | `500`. The error is in the log |
| no route for this path | `404` |

The code of a web page cannot read this status: it only sees that the connection was closed with the code `1006`. Other clients see it, but not the text of the error.

::: warning Always add an upgrade route
An app without any `http.upgrade()` route accepts connections on every path, unchecked. As soon as there is one, all other paths are a `404`.
:::

A page can read the reason if you accept the connection first and refuse it in `onConnect`:

```ts
import { createWsApp, useWsServer, WsError } from '@wooksjs/event-ws'

const ws = createWsApp()

ws.onConnect(() => {
  if (useWsServer().connections().size >= 1000) throw new WsError(503, 'The server is full')
})
```

The connection is closed. The text is the reason, cut to 123 bytes, the limit of WebSocket. The code is `1008` for a `WsError` with 401 or 403, otherwise `1011`. An error that is not a `WsError` gives the reason `Internal Error`, and the real one is in the log.

## When a connection opens

`onConnect` runs after `ws.upgrade()`. It may be `async`. Until it is done:

- messages of the client wait and are then handled in order. A client that sends more than 1000 messages or 1 MB in this time is closed with `1008`. If `maxMessageSize` is larger than 1 MB, it is the limit;
- the connection is not in `useWsServer().connections()`, so it gets no broadcasts.

There is no message yet, so `useWsRooms()` and `useWsMessage()` throw here. A client joins a room with its [first message](./rooms).

## When a connection ends

`onDisconnect` runs once for each connection that `onConnect` has accepted, whoever closed it, also if the client left while `onConnect` was still running. It does not run for a refused one. Clean up here what you have set up in `onConnect`. The connection leaves its rooms by itself.

`onConnect` and `onDisconnect` have one handler each: a second call replaces the first.

## Close a connection

`useWsConnection().close(code, reason)` closes the connection of the current message, `useWsServer().getConnection(id)?.close(code, reason)` any other of this process. Use `1000` for a normal end, `1008` if the client broke a rule, or a number of your own from `4000` to `4999`. The reason is cut to 123 bytes.

What the client still sends after that is ignored.

If you call `close()` in `onConnect` and return normally, the connection counts as accepted for `onDisconnect`, which runs. If you throw, it does not.

## Find dead connections

If a client loses its network, nobody tells the server: the connection seems open, sometimes for hours. Ask all clients from time to time, and drop those that did not answer the last question:

```ts
import { createHttpApp } from '@wooksjs/event-http'
import { createWsApp, useWsServer } from '@wooksjs/event-ws'

const http = createHttpApp()
const ws = createWsApp(http)
http.upgrade('/ws', () => ws.upgrade())

const timer = setInterval(() => {
  for (const connection of useWsServer().connections().values()) {
    if (!connection.alive) {
      connection.ws.terminate?.()
      continue
    }
    connection.alive = false // the answer sets it to true
    connection.ws.ping()
  }
}, 30_000)
timer.unref()
```

Browsers and other clients answer a ping by themselves. It also keeps proxies from closing a connection on which nothing is sent.

## Stop the server

```ts
import { createHttpApp } from '@wooksjs/event-http'
import { createWsApp } from '@wooksjs/event-ws'

const http = createHttpApp()
const ws = createWsApp(http)

process.on('SIGTERM', async () => {
  ws.close()
  await http.close()
  process.exit()
})
```

`ws.close()` closes every connection with the code `1001` and drops clients that have not answered after 2 seconds. `http.close()` waits until all are gone.

## Without an HTTP app

For a server that has only WebSockets, and only clients that you trust, `ws.listen()` is enough:

```ts
import { createWsApp, useWsMessage } from '@wooksjs/event-ws'

const ws = createWsApp({ heartbeatInterval: 10_000 })

ws.onMessage('echo', '/', () => useWsMessage().data)

await ws.listen(3000)
```

- It accepts every client on every path. There is no upgrade route and no HTTP request to read, so you cannot check a cookie or the `Origin`. Do not open it to the internet.
- It finds dead connections by itself: it sends a ping every `heartbeatInterval` milliseconds, by default 30,000. A client that has not answered by the next one is closed with `1001`. `0` turns this off.
- `ws.close()` stops the server too.

## Next

- [Log in users](./login)
- [Handle messages](./handlers)
- [Rooms and broadcasting](./rooms)
