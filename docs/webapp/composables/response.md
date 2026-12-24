# Send a Response

What a handler returns is the answer. Wooks chooses the status and the content type.

```ts
import { createHttpApp } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/hello', () => 'Hello!') // 200, text/plain
app.get('/orders/1', () => ({ id: 1, product: 'Keyboard' })) // 200, application/json
app.post('/orders', async () => ({ id: 2 })) // 201, application/json
app.delete('/orders/1', () => {}) // 204, no body
```

| You return | Content type |
|---|---|
| a string, number or boolean | `text/plain` |
| an object or array | `application/json` |
| `undefined`, `null` or `''` | none, there is no body |
| a `Buffer` or `Uint8Array` | none: set it yourself |
| a [`Readable` stream](../streaming) | none: set it yourself |
| a [`Response`](#return-a-fetch-response) of `fetch` | that of the `Response` |
| an [`HttpError`](../errors) or another `Error` | an error answer |

::: tip HTML
HTML is a string like any other, so it goes out as `text/plain`. `text/plain` has no charset either. Say what it is:

```ts
import { createHttpApp, useResponse } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/', () => {
  useResponse().setContentType('text/html; charset=utf-8')
  return '<h1>Olá</h1>'
})
```
:::

## Change the answer

`useResponse()` gives the response of this request. Its methods can be chained:

```ts
import { createHttpApp, useResponse } from '@wooksjs/event-http'

const app = createHttpApp()

app.post('/reports', () => {
  useResponse()
    .setStatus(202)
    .setHeader('location', '/reports/7')
  return { id: 7, state: 'queued' }
})
```

You can call it in every function that the handler calls. The answer goes out when the handler has returned.

## Status

Without `setStatus()` the status follows from the method and the body:

| | Status |
|---|---|
| `POST` with a body | `201` |
| Any other method with a body | `200` |
| No body | `204` |

Set `202` yourself when the handler only accepts the work, as above. `useResponse().status` reads and sets it as well.

`EHttpStatusCode` has names for the numbers, `httpStatusCodes` the texts:

```ts
import { EHttpStatusCode, getDefaultHttpStatus, httpStatusCodes } from '@wooksjs/event-http'

EHttpStatusCode.Accepted // 202
httpStatusCodes[404] // 'Not Found'
getDefaultHttpStatus('POST', true) // 201: the rule above, for tools that describe your API
```

## Headers

| Method of `useResponse()` | |
|---|---|
| `setHeader(name, value)` | set a header. An array sends it several times |
| `setHeaders(headers)` | set several from an object |
| `getHeader(name)`, `headers()` | read one, or all that are set so far |
| `removeHeader(name)` | remove one, for example a [default header](../headers) |
| `setContentType(value)`, `getContentType()` | the same for `Content-Type` |

- Upper and lower case do not matter: `ETag` replaces `etag`. `headers()` has the names in lower case, and every header is sent once, except `Set-Cookie`.
- Values may have only Latin-1 characters. A value with others, for example a name in Greek, makes the answer a `500`. Encode text from users: `encodeURIComponent(name)`, or in `Content-Disposition` `filename*=UTF-8''…`.
- `Content-Length` is set for you. Only for a stream do you set it yourself, if you know it.

## Redirect

Set a `3xx` status and `Location`, and return nothing:

```ts
import { createHttpApp, useResponse } from '@wooksjs/event-http'

const app = createHttpApp()

app.post('/login', () => {
  useResponse().setStatus(303).setHeader('location', '/account') // 303: the browser goes on with GET
})
```

If the address comes from the request, compare it with a list of your own. Otherwise somebody can send your users to another site.

## Return a fetch Response

A `Response` is passed on with its status, headers and body. This is the shortest way to forward another server's answer:

```ts
import { createHttpApp } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/rates', () => fetch('https://api.example.com/rates'))

app.get('/sitemap.xml', () => new Response('<urlset/>', {
  headers: { 'content-type': 'application/xml', 'cache-control': 'public, max-age=3600' },
}))
```

- A status and headers that you set with `useResponse()` win over those of the `Response`. Only the headers of its body (`Content-Length`, `Content-Encoding`, `Content-Range`) always come from the `Response`.
- Cookies of both are sent, yours first.
- The body is streamed. If the client leaves, the download from the other server is cancelled.
- `fetch` has already decompressed the body, so `Content-Encoding` and the old `Content-Length` are dropped, and also the headers of the connection such as `Keep-Alive`. A `Response` that you build yourself keeps all its headers.
- A `Response` whose body was already read makes the answer a `500`.
- The same rules apply when the route is called with [`app.fetch()`](../fetch).

To forward the request as well, use [`@wooksjs/http-proxy`](../proxy).

## Return the response object

To set the body on the response, for example in a helper, return the response itself:

```ts
import { createHttpApp, useResponse } from '@wooksjs/event-http'

const app = createHttpApp()
const created = (body: unknown) => useResponse().setStatus(201).setBody(body)

app.put('/orders/3', () => created({ id: 3 }))
```

A handler that returns nothing sends the body that was set on the response. A returned value replaces it.

## More about answers

- <a id="error-responses"></a><a id="transforming-every-error-body"></a><a id="multiple-handlers-on-one-route"></a><a id="content-negotiation"></a>[Errors](../errors): [codes](../errors#error-codes-and-params), [change every error body](../errors#transforming-every-error-body), [JSON, HTML or text](../errors#content-negotiation), [several handlers on one route](../errors#multiple-handlers-on-one-route)
- [Cookies](../cookies)
- [CORS and security headers](../headers)
- <a id="cache-control"></a><a id="conditional-get-304"></a>[Caching](../caching) and [`304` answers](../caching#conditional-get-304)
- <a id="pre-serialized-json-etag"></a>[Serialize a large answer once](../prerendered-json)
- <a id="when-the-response-is-over"></a>[Streams, server-sent events, the raw response](../streaming), and [when the response is over](../streaming#when-the-response-is-over)
- [Compression](../compression)
