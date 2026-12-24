# Streams, Server-Sent Events and the Raw Response

Return a `Readable`, and the client gets the data as it comes, without the whole answer in memory. Set the content type yourself.

```ts
import { createReadStream } from 'node:fs'
import { createHttpApp, useResponse } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/export.csv', () => {
  useResponse()
    .setContentType('text/csv; charset=utf-8')
    .setHeader('content-disposition', 'attachment; filename="orders.csv"')
  return createReadStream('./orders.csv')
})
```

To serve a folder, use [`@wooksjs/http-static`](./static), which can do more.

- The stream is read only as fast as the client takes the data.
- If the client leaves, the stream is destroyed.
- If the stream fails in the middle, the connection is closed and the error is logged. So the client notices that the data is not complete.
- A file that does not exist fails in the same way: the client gets no `404`, only a closed connection. Check that it exists before you return the stream.
- Streams are not [compressed](./compression).

If you know the length, set `Content-Length`, and the client can show the progress.

## Server-sent events

A page can listen to a route with `EventSource`. Return a stream of the type `text/event-stream`, for example from an async generator:

```ts
import { EventEmitter, on } from 'node:events'
import { Readable } from 'node:stream'
import { createHttpApp, useResponse } from '@wooksjs/event-http'

const bus = new EventEmitter()
const app = createHttpApp()

app.post('/orders', () => {
  bus.emit('order', { id: 7 })
  return { id: 7 }
})

async function* newOrders(signal: AbortSignal) {
  yield ': connected\n\n' // a comment: the headers are sent with the first data
  for await (const [order] of on(bus, 'order', { signal })) {
    yield `data: ${JSON.stringify(order)}\n\n`
  }
}

app.get('/orders/events', () => {
  const stop = new AbortController()
  useResponse()
    .setContentType('text/event-stream')
    .setCacheControl({ noStore: true })
    .onClose(() => stop.abort()) // the client has left: stop waiting
  return Readable.from(newOrders(stop.signal))
})
```

In the page:

```ts
new EventSource('/orders/events').onmessage = (message) => {
  console.log(JSON.parse(message.data))
}
```

The `AbortController` is important. Without it, the generator waits for the next event long after the client has gone, and its listener stays.

If a proxy in front of you closes quiet connections, send a comment such as `: ping` from time to time.

To send in both directions, use [WebSockets](/wsapp/).

## When the response is over

`onClose()` runs a function when the whole answer has been sent, or when the connection was closed before. Use it to release what the answer needs until its end:

```ts
import { createHttpApp, useResponse } from '@wooksjs/event-http'
import { pool } from './orders.ts'

const app = createHttpApp()

app.get('/orders/all', async () => {
  const connection = await pool.acquire()
  useResponse().onClose(({ finished, error }) => {
    connection.release()
    if (!finished) console.warn('The client did not get everything', error)
  })
  return connection.queryStream('SELECT * FROM orders')
})
```

A `finally` in the handler would be too early: it runs when the handler returns, and the stream is sent after that.

| Member | |
|---|---|
| `finished` | `true` if everything was sent. `false` if the client left before |
| `error` | the error that ended the answer, for example of the stream. `finished` is `false` then |

| Answer | `onClose()` runs |
|---|---|
| Normal body or error | when it is sent |
| `Readable`, or a returned `Response` | after the last byte, not when the handler returns |
| The client leaves, or the stream fails | when the connection closes |
| [`app.fetch()`](./fetch) | when `fetch()` is done. A streamed body: when the caller has read it to the end, or has cancelled it |
| Inside [`withHttpContext()`](./custom-server) | when the response that you passed in closes |
| In [`prepareTestHttpContext()`](./testing) | never, because nothing is sent |

- Call it as often as you like. The functions run in this order, once each, and composables work in them.
- If one throws or rejects, it is logged, and the others still run.
- Called after the end, it runs at once. For `app.fetch()`, register it in the handler if you want to follow a streamed body.
- There is nothing to remove afterwards.

## Raw response

`getRawRes()` gives the `ServerResponse` of Node.js, for a library that writes to it. From then on the answer is yours, and what the handler returns is ignored:

```ts
import { createHttpApp, useResponse } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/legacy', () => {
  const res = useResponse().getRawRes()
  res.writeHead(200, { 'content-type': 'text/plain' })
  res.end('ok')
})
```

::: warning
What you have set with `useResponse()` is not sent: status, headers, cookies, and the [default and security headers](./headers) of the app. Write to `res` whatever the answer needs.
:::

With `getRawRes(true)` you can look at the response while Wooks still sends the answer that you return. Do not write to it: after `writeHead()` or `write()` the answer of Wooks fails and the connection is closed.

`useResponse().responded` is `true` when the answer has been sent, or when you have taken it over with `getRawRes()`.

## Next

- [Send a response](./composables/response)
- [Static files](./static)
- [Compression](./compression)
