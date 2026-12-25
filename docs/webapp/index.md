# HTTP

`@wooksjs/event-http` is an HTTP server for Node.js. A handler is a function without parameters: it returns the answer, and it gets what it needs from the request by calling composables.

```bash
npm install @wooksjs/event-http @wooksjs/http-body
```

```ts
import { createHttpApp, HttpError, useRouteParams } from '@wooksjs/event-http'
import { useBody } from '@wooksjs/http-body'

const orders = new Map([['1', { product: 'Keyboard', quantity: 2 }]])
const app = createHttpApp()

app.get('/orders/:id', () => {
  const order = orders.get(useRouteParams<{ id: string }>().get('id'))
  if (!order) throw new HttpError(404, 'Order not found')
  return order // 200, application/json
})

app.post('/orders', async () => {
  const order = await useBody().parseBody<{ product: string; quantity: number }>()
  const id = String(orders.size + 1)
  orders.set(id, order)
  return { id, ...order } // 201
})

await app.listen(3000)
```

The body is parsed only when a handler calls `parseBody()`. A request that is refused before that costs no parsing.

If you have not used Wooks before, start with the [Quick Start](/wooks/quick-start). It also sets up a project into which you can paste the examples of these pages.

[Routing](./routing): paths with parameters and wildcards, which route wins, `HEAD` and `OPTIONS`.

## Read the request

- [Read the request](./composables/request): `useRequest()`, `useHeaders()`, `useUrlParams()`, `useAuthorization()`, `useAccept()`.
- [Cookies](./cookies): `useCookies()`, and how to set and delete a cookie.
- [Parse the body](./body): `useBody()` for JSON, forms and text.
- [File uploads](./uploads): save files without holding them in memory.
- [Body limits](./body-limits): how large a body may be, and what the client gets when it is larger.
- [Behind a proxy](./proxy-trust): the address of the client, the protocol and the host.
- [How the client is found](./client-address): the rules behind it.
- [Locale](./locale): the language of a request, and error messages in it.

## Answer

- [Send a response](./composables/response): what a handler can return, `useResponse()`, status, headers.
- [Errors](./errors): `HttpError`, error codes, one place to change every error.
- [CORS and security headers](./headers): headers for every answer, calls from other origins.
- [Caching and 304](./caching): `Cache-Control`, `ETag`, `Vary`.
- [Refuse a stale write](./lost-updates): two people change the same thing.
- [Serialize a large answer once](./prerendered-json): `prerenderJson()`.
- [Streams, server-sent events and the raw response](./streaming): also `onClose()`, to clean up after an answer.
- [Compression](./compression): brotli and gzip.
- [Static files](./static): `@wooksjs/http-static`.
- [Proxy requests](./proxy): `@wooksjs/http-proxy`.

## Use it from code

- [Call routes in process](./fetch): `app.request()` without a network, for example while a page is rendered.
- [Your own server, Vite and SSR](./custom-server): put the app into a server that you create.
- [Give a child event its own body](./child-body): run one handler for many payloads.
- [Testing](./testing): whole requests, or one composable alone.
- [HTTP composables of your own](./more-hooks): examples such as the current user.

## Other servers

- [Inside Express, Fastify or h3](./integrations/): use Wooks in an app that you already have.
- [Comparison](./comparison): how Wooks differs from them, and where they are better.

## Reference

- [HTTP API](./api): all options and exports.
- [Benchmarks](/benchmarks/wooks-http)

If you want controllers and dependency injection on top of this, look at [Moost](https://moost.org/webapp/).
