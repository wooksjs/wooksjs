# Caching and 304

Tell browsers and other caches how long they may keep an answer, and let them ask whether their copy is still good.

```ts
import { createHttpApp, HttpError, useResponse, useRouteParams } from '@wooksjs/event-http'
import { findOrder } from './orders.ts'

const app = createHttpApp()

app.get('/orders/:id', async () => {
  const order = await findOrder(useRouteParams<{ id: string }>().get('id'))
  if (!order) throw new HttpError(404, 'Order not found')
  useResponse()
    .setCacheControl({ private: true, noCache: true }) // keep it, but ask each time
    .setHeader('etag', `"${order.version}"`)
  return order
})
```

The second time, the browser sends the tag back in `If-None-Match`. If it still fits, Wooks answers `304 Not Modified` without a body.

## Cache-Control

| Method of `useResponse()` | |
|---|---|
| `setCacheControl(directives)` | set `Cache-Control` from an object |
| `setExpires(value)` | set `Expires`: a `Date`, a date as a string, or milliseconds |
| `setAge(value)` | set `Age` |
| `setPragmaNoCache()` | set `Pragma: no-cache`, for very old clients |

| Directive | Meaning |
|---|---|
| `maxAge` | How long a copy may be used without asking |
| `sMaxage` | The same for shared caches such as a CDN |
| `noCache` | A copy may be kept, but the cache must ask before it uses it |
| `noStore` | Keep nothing |
| `private` | Only the browser may keep it, not a shared cache. Use it for everything that depends on the user |
| `public` | Shared caches may keep it, even if the request had an `Authorization` header |
| `mustRevalidate`, `proxyRevalidate` | Do not use a copy that is too old, not even when the server cannot be reached. The second one is for shared caches |
| `noTransform` | Proxies must not change the body. It also turns [compression](./compression) off |

`maxAge`, `sMaxage` and `setAge()` take seconds or a string such as `'2h 30m'`: see [Durations](./cookies#durations). `private` and `noCache` also take the name of a header, and then apply only to that header.

`renderCacheControl(directives)` gives the text of the header, for code outside a handler.

An error answer is [never cached](./errors#errors-are-not-cached), whatever you have set.

## 304 for a copy that is still good {#conditional-get-304}

You only set `ETag`, `Last-Modified` or both. For `GET` and `HEAD`, Wooks then compares them with the request:

| Request header | Answer |
|---|---|
| `If-None-Match` | `304` if one of its tags is the `ETag` of the answer, or if it is `*`. `W/"a"` and `"a"` count as equal |
| `If-Modified-Since`, only without `If-None-Match` | `304` if `Last-Modified` is not later, compared in whole seconds. A date in the future, or one that is not an HTTP date, is ignored |
| `If-Match` | `412` if none of its tags is the `ETag` of the answer. `*` always fits |
| `If-Unmodified-Since`, only without `If-Match` | `412` if `Last-Modified` is later |

- The `412` is checked first. It is an [error](./errors) like any other, and applies to every `2xx` answer. A `304` replaces only a `200`.
- A `304` has no body and no headers that describe one, such as `Content-Type`. `ETag`, `Cache-Control`, `Vary`, cookies and all others are sent.
- It works for every kind of body, also for streams and for a `Response` that you return, and in [`app.fetch()`](./fetch). A stream is closed without being read.
- `setStatus(304)` sends the same kind of answer.

::: warning Strong and weak tags
A tag that begins with `W/` is weak: it says "the same content", not "the same bytes". `If-Match` never accepts a weak tag. The tags of [`prerenderJson({ etag: true })`](./prerendered-json) are weak, and [compression](./compression) makes every tag weak. This matters when you [refuse a stale write](./lost-updates).
:::

If code in front of Wooks adds one of these headers to `req.headers`, it is not seen: Wooks looks at the headers as they were received.

## Skip the work

The comparison happens after your handler. If the answer is expensive, compare before:

```ts
import { checkPreconditions, createHttpApp, useHeaders, useRequest, useResponse } from '@wooksjs/event-http'
import { buildReport, reportVersion } from './orders.ts'

const app = createHttpApp()

app.get('/report', async () => {
  const { etag, updatedAt } = await reportVersion()
  const response = useResponse()
    .setHeader('etag', etag)
    .setHeader('last-modified', updatedAt.toUTCString())
  const status = checkPreconditions(useRequest().method, useHeaders(), {
    etag,
    lastModified: updatedAt,
  })
  if (status) {
    response.setStatus(status) // 304 or 412
    return
  }
  return buildReport()
})
```

`checkPreconditions()` follows the table above and returns `304`, `412`, or `undefined` when you should go on. `parseHttpDate(text)` reads an HTTP date by the same strict rules and gives milliseconds, or `undefined`.

## Vary

If an answer depends on a request header, a cache must know it. Otherwise it gives the answer for one user or language to another.

```ts
import { createHttpApp, useCookies, useResponse } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/theme.css', () => {
  useResponse().vary('Cookie').setContentType('text/css')
  return useCookies().getCookie('theme') === 'dark' ? 'body { background: #000 }' : 'body { background: #fff }'
})
```

`vary()` adds to what is already there and never writes a name twice. [Compression](./compression) adds `Accept-Encoding`, and [`negotiate()`](./locale) adds `Accept-Language` by itself.

## Next

- [Refuse a stale write](./lost-updates)
- [Serialize a large answer once](./prerendered-json)
- [Static files](./static) have `ETag` and `Last-Modified` already
