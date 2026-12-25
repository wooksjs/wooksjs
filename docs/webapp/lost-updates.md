# Refuse a Stale Write

Two people open the same order. Both change it, and the second one to save overwrites the work of the first without knowing. To prevent it, give each version a tag, and refuse a write that is based on an old one.

```ts
import {
  checkPreconditions, createHttpApp, HttpError, useHeaders, useResponse, useRouteParams,
} from '@wooksjs/event-http'
import { useBody } from '@wooksjs/http-body'
import { findOrder, saveOrder } from './orders.ts'

const app = createHttpApp()

async function loadOrder() {
  const order = await findOrder(useRouteParams<{ id: string }>().get('id'))
  if (!order) throw new HttpError(404, 'Order not found')
  return order
}

app.get('/orders/:id', async () => {
  const order = await loadOrder()
  useResponse().setHeader('etag', `"${order.version}"`).setCompression(false)
  return order
})

app.put('/orders/:id', async () => {
  const order = await loadOrder()
  const headers = useHeaders()
  if (!headers['if-match']) throw new HttpError(428, 'Send If-Match')
  if (checkPreconditions('PUT', headers, { etag: `"${order.version}"` })) {
    throw new HttpError(412, 'Somebody else has changed this order. Load it again.')
  }
  const saved = await saveOrder(order, await useBody().parseBody())
  useResponse().setHeader('etag', `"${saved.version}"`).setCompression(false)
  return saved
})
```

The client sends the tag of its version back in `If-Match`:

```
GET /orders/7                         → 200  ETag: "3"
PUT /orders/7   If-Match: "3"         → 200  ETag: "4"
PUT /orders/7   If-Match: "3"         → 412  Somebody else has changed this order. Load it again.
PUT /orders/7                         → 428  Send If-Match
```

Without the check for a missing header, a client that does not send `If-Match` would still overwrite everything.

::: warning Check once more in the database
Two requests can pass this check at the same moment. Let the write itself depend on the version, for example `UPDATE … WHERE id = ? AND version = ?`, and answer `412` if it changed no row. In Atscript DB, a [version field](https://db.atscript.dev/api/versioning) does this for you.
:::

## Keep the tag strong

`If-Match` accepts only strong tags. With [compression](./compression) on, `"3"` leaves the server as `W/"3"`, and a client that sends that back always gets a `412`. So either turn compression off for every answer that has the tag, as above, or send the version in the body and let the client build the header from it.

The computed tag of [`prerenderJson()`](./prerendered-json) is weak too.

## Refuse to create something twice

A client that sends `If-None-Match: *` wants to create, not to overwrite. `exists` tells whether there is something already:

```ts
import { checkPreconditions, createHttpApp, HttpError, useHeaders, useRouteParams } from '@wooksjs/event-http'

const app = createHttpApp()
const files = new Map<string, string>()

app.put('/files/:name', () => {
  const name = useRouteParams<{ name: string }>().get('name')
  if (checkPreconditions('PUT', useHeaders(), { exists: files.has(name) })) {
    throw new HttpError(412, `${name} exists already`)
  }
  files.set(name, '…')
})
```

If you leave `exists` out, something exists when you pass an `etag` or `lastModified`. For writes, `checkPreconditions()` returns `412` or `undefined`.

## Next

- [Caching and 304](./caching): all conditions that a request can have
- [Errors](./errors)
