# Errors

Throw an `HttpError` with a status and a message, and the client gets it:

```ts
import { createHttpApp, HttpError, useRouteParams } from '@wooksjs/event-http'
import { findOrder } from './orders.ts'

const app = createHttpApp()

app.get('/orders/:id', async () => {
  const id = useRouteParams<{ id: string }>().get('id')
  const order = await findOrder(id)
  if (!order) throw new HttpError(404, `Order ${id} not found`)
  return order
})
```

```json
{ "statusCode": 404, "message": "Order 7 not found", "error": "Not Found" }
```

::: tip Give every error a message
`new HttpError(422)` sends `"message": ""`. So do the `404` for an unknown route and the `412` of a [failed condition](./caching#conditional-get-304). A client that shows errors should use `error`, the text of the status, when `message` is empty.
:::

Without arguments, `new HttpError()` is a `500`. You can throw from any function that the handler calls. Headers and cookies that you have set before are sent with the error, except those that describe the body or allow caching.

## Error codes and params

A client that reacts to an error, or translates it, needs more than a text. Pass an object: `code` is a fixed name for the error, `params` are the values in its message, and any other field is yours.

```ts
import { createHttpApp, HttpError } from '@wooksjs/event-http'

const app = createHttpApp()

app.post('/users', () => {
  throw new HttpError(422, {
    message: 'At least 3 characters',
    code: 'MIN_LENGTH',
    params: { min: 3 },
    field: 'name',
  })
})
```

```json
{
  "message": "At least 3 characters",
  "code": "MIN_LENGTH",
  "params": { "min": 3 },
  "field": "name",
  "statusCode": 422,
  "error": "Unprocessable Entity"
}
```

Write `message` in your default language: it is there for clients that do not know the code.

`statusCode`, `message` and `error` always come from the error itself. A field `error` in your object does not compile: use `code`. When you pass on the body of another server's error, leave `error` out:

```ts
import { HttpError } from '@wooksjs/event-http'

try {
  throw new HttpError(409, 'Sold out')
} catch (e) {
  if (!(e instanceof HttpError)) throw e
  const { error, ...rest } = e.body // statusCode, message and error are typed
  throw new HttpError(502, rest)
}
```

## Unexpected errors

Every other error is a `500` with the message `Internal Server Error`. Its own text stays on the server, because it may contain a query or a file path. The log has the whole error.

For an internal tool you can send the text to the client with `createHttpApp({ exposeErrors: true })`. To tell the client about one case, throw an `HttpError` instead.

An answer that cannot be sent is a `500` too:

- the body does not serialize, for example because of a `BigInt` or an object that contains itself;
- a header has an invalid value, or a cookie an invalid name. Then the client gets none of your headers and cookies;
- a duration has no valid unit, see [Durations](./cookies#durations).

If the headers are already out, for example in the middle of a stream, the connection is closed instead.

## Transforming every error body

`transformErrorBody` gets the body of every error before it is sent, those of the router and unexpected ones too, and returns the body to send:

```ts
import { createHttpApp, useRequest } from '@wooksjs/event-http'

const app = createHttpApp({
  transformErrorBody: (body, error, ctx) => ({
    ...body,
    message: body.message || body.error,
    requestId: useRequest(ctx).reqId(),
  }),
})
```

`error` is the `HttpError`. For an unexpected error, `error.cause` has the original one. To translate messages, see [Locale](./locale#error-messages-in-the-language-of-the-client).

- Return a plain object with a number in `statusCode` and a string in `message`, and not a promise. With anything else, or if the function throws, the original body is sent and the mistake is logged.
- The status of the answer cannot be changed here.

## Content negotiation

An error is sent as JSON, HTML or text, by the `Accept` header of the request:

| `Accept` contains | Answer |
|---|---|
| `application/json` | JSON |
| `text/html` | an error page |
| `text/plain` | text |
| none of them, or `*/*` | JSON |

The rows are tried from top to bottom, whatever the client prefers. A browser that opens an address gets the page.

To put your own name on the page, call `WooksHttpResponse.registerFramework({ poweredBy, version, link, image })` once. For another format, write a response class:

```ts
import { createHttpApp, HttpError, WooksHttpResponse } from '@wooksjs/event-http'
import type { TWooksErrorBodyExt } from '@wooksjs/event-http'

class ProblemResponse extends WooksHttpResponse {
  protected override renderError(data: TWooksErrorBodyExt) {
    this.setStatus(data.statusCode)
      .setContentType('application/problem+json')
      .setBody(JSON.stringify({ title: data.error, status: data.statusCode, detail: data.message }))
  }
}

const app = createHttpApp({ responseClass: ProblemResponse })

app.get('/orders/1', () => {
  throw new HttpError(409, 'Sold out')
})
```

If `renderError()` throws, the error is sent as plain JSON.

## Errors are not cached

An error answer always has `Cache-Control: no-store`. A `Cache-Control` or `Expires` that you set before the error is dropped, and so are the headers of the body, such as `Content-Type`.

If caches should keep a "not found", do not throw it. Send it as a normal answer:

```ts
import { createHttpApp, useResponse } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/images/:name', () => {
  useResponse().setStatus(404).setCacheControl({ public: true, maxAge: 60 })
  return 'No such image'
})
```

## Throw or return

A handler can also return an `HttpError`, or any other `Error`. The client sees no difference, and it is a little faster, which can matter for a check that refuses many requests. Throw in functions that the handler calls.

There is one difference: a returned error is the answer, also when the route has more handlers.

## Multiple handlers on one route

If you register several handlers for one route, they form a chain. When one throws, the next one runs. The error of the last one is sent.

```ts
import { createHttpApp, HttpError } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/prices', () => {
  throw new HttpError(503, 'Cache is empty') // the next handler runs
})
app.get('/prices', () => ({ keyboard: 49 })) // this is the answer
```

An `HttpError` that is skipped in this way is not logged, any other error is. The status, headers and cookies that the first handler has set stay in the answer; only its body is dropped.

::: warning Not a way to protect a route
A handler that throws `401` does not stop the ones after it. Check the login inside the handler that does the work.
:::

Build a chain within one app. Two apps without a `Wooks` of their own share a router, so their equal routes become a chain by accident: see [Several apps in one process](/wooks/shared-router).

## Next

- [Send a response](./composables/response)
- [Locale](./locale)
