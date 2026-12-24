# Give a Child Event Its Own Body

Sometimes one request should run a handler several times, each time with another body: a batch of orders, for example. `seedBody()` gives a [child event](/wooks/child-events) a body of its own, and the handler reads it with `useBody()` as always.

```ts
import { current, EventContext, run } from '@wooksjs/event-core'
import { createHttpApp, HttpError } from '@wooksjs/event-http'
import { seedBody, useBody } from '@wooksjs/http-body'

const app = createHttpApp()

async function createOrder() {
  const order = await useBody().parseBody<{ product: string; quantity: number }>()
  if (!(order.quantity > 0)) throw new HttpError(400, 'quantity must be at least 1')
  return { created: order.product }
}

function failed(error: unknown) {
  if (!(error instanceof HttpError)) throw error // the whole request is a 500, and the log has the error
  return { error: error.message }
}

app.post('/orders', createOrder)

app.post('/orders/batch', async () => {
  const parent = current()
  const results: unknown[] = []
  for (const order of await useBody().parseBody<unknown[]>()) {
    const child = new EventContext({ logger: parent.logger, parent })
    seedBody(child, order)
    results.push(await run(child, createOrder).catch(failed))
  }
  return results
})
```

```bash
curl localhost:3000/orders/batch -H 'content-type: application/json' \
  -d '[{"product":"Lamp","quantity":2},{"product":"Chair","quantity":0}]'
# [{"created":"Lamp"},{"error":"quantity must be at least 1"}]
```

In the child, `parseBody()`, `rawBody()` and `is()` answer from your value. The body of the parent does not change, even if it was read before.

::: warning Seed first
Call `seedBody()` before anything in the child reads the body.
:::

## What is still that of the parent

- The request: address, method, headers, cookies. `useHeaders()['content-type']` is the header that the client has sent. Ask `useBody().is()` for the type of the seeded body.
- The answer: status, headers and cookies that the handler sets are set for the whole request.
- Route parameters. To give the child its own, call `child.setOwn(routeParamsKey, { id: '7' })`, with `routeParamsKey` from `@wooksjs/event-core`.

If the inner call should be a request of its own, with its own address and answer, use [`app.request()`](./fetch).

## Options

`seedBody(context, body, options?)`:

| Option | Default | Meaning |
|---|---|---|
| `raw` | `body` itself if it is a string or a `Buffer`, otherwise `JSON.stringify(body)` | What `rawBody()` gives |
| `contentType` | `text/plain` for a string, `application/octet-stream` for a `Buffer`, otherwise `application/json` | What `is()` compares with |

If you have the bytes and want them parsed, pass `undefined` as the body. Without `contentType`, the type of the request is used:

```ts
import { current, EventContext, run } from '@wooksjs/event-core'
import { createHttpApp } from '@wooksjs/event-http'
import { seedBody, useBody } from '@wooksjs/http-body'

const app = createHttpApp()

app.get('/preview', () => {
  const parent = current()
  const child = new EventContext({ logger: parent.logger, parent })
  seedBody(child, undefined, {
    raw: 'product=Lamp&quantity=2',
    contentType: 'application/x-www-form-urlencoded',
  })
  return run(child, () => useBody().parseBody()) // { product: 'Lamp', quantity: '2' }
})
```

If your app does not use `@wooksjs/http-body`, `seedRawBody(context, raw)` from `@wooksjs/event-http` sets what `useRequest().rawBody()` gives. Do not use it together with `useBody()`: that could still give the parsed body of the parent.

## Next

- [Child events](/wooks/child-events)
- [Parse the body](./body)
