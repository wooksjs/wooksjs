# Serialize a Large Answer Once

If many requests get the same large object, such as a schema or a configuration, `prerenderJson()` turns it into JSON once and sends that text each time.

```ts
import { createHttpApp, prerenderJson, useResponse } from '@wooksjs/event-http'

const catalog = prerenderJson(
  { products: [{ id: 1, name: 'Keyboard' }] }, // imagine a large one
  { etag: true },
)

const app = createHttpApp()

app.get('/catalog', () => {
  useResponse().setCacheControl({ private: true, noCache: true })
  return catalog
})
```

It returns the object that you pass in. Whenever a handler returns this same object, the stored text is sent. With `etag: true`, a client that already has it gets a [`304`](./caching#conditional-get-304).

## Rules

- **Do not change the object afterwards.** The stored text stays as it was. Build a new object and pass that one. During development, `Object.freeze()` helps you to find such mistakes; freeze nested objects too.
- **Return the object itself.** A copy such as `{ ...catalog }` is serialized again and has no `ETag`.
- **If the answer depends on the user**, keep one object for each case, send `Cache-Control: private`, and name the headers it depends on with [`vary()`](./caching#vary).

When the object is no longer used, its text is removed from memory with it.

## The tag

| `etag` | |
|---|---|
| not set | No `ETag` |
| `true` | Computed from the text. It is a weak tag: good for `304`, but `If-Match` never accepts it |
| `'"rev-7"'` | Your own tag, with its quotes, or `'W/"rev-7"'`. Anything else throws |

Two different texts never have the same computed tag. If a user logs in with another role and gets another object, the old tag does not fit, and the full answer is sent.

The tag is sent with `GET` and `HEAD` answers that have a `2xx` status. If you set an `ETag` header yourself, yours is used.

Calling `prerenderJson()` again with the same object keeps the text. It can add a computed tag or replace it with your own.

With [compression](./compression) on, the text is compressed once for each encoding, and the result is kept as well.

## Next

- [Caching and 304](./caching)
- [Compression](./compression)
