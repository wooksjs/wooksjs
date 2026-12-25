# Parse the Body

`useBody()` parses the body of a request by its `Content-Type`. Nothing is read until you ask for it, and the result is kept for the rest of the request.

```bash
npm install @wooksjs/http-body
```

```ts
import { createHttpApp, HttpError } from '@wooksjs/event-http'
import { useBody } from '@wooksjs/http-body'

const app = createHttpApp()

app.post('/orders', async () => {
  const order = await useBody().parseBody<{ product: string; quantity: number }>()
  if (!(order?.quantity > 0)) throw new HttpError(400, 'quantity must be at least 1')
  return { id: 1, ...order }
})
```

::: warning
The type in `parseBody<…>()` is only a promise to the compiler. The client can send anything, also `null`, so check the values: by hand, as here, or with a validation library. With [Atscript](https://atscript.dev/packages/typescript/validation), the type and the check come from one file.
:::

## What you get

| `Content-Type` | `parseBody()` gives |
|---|---|
| `application/json` | the parsed value |
| `application/x-www-form-urlencoded` | an object with strings |
| `multipart/form-data` | an object with the text fields. For files, see [File uploads](./uploads) |
| anything else, or none | the body as a string, without an error |

Other JSON types, such as `application/ld+json`, are in the last row: call `JSON.parse()` yourself.

These requests are answered with a `400`:

- JSON that does not parse. An empty body with the type `application/json` is one of them.
- JSON with a key `__proto__`, `constructor` or `prototype` at any depth, and form fields with these names.
- A form without a boundary in its `Content-Type`, and a JSON part of a form that does not parse.

A body that is too large or arrives too slowly is refused too: [Body limits](./body-limits).

## Forms

Both kinds of forms follow the same rule as [the query](./composables/request#query-parameters). A name with `[]` at its end is a list, and any other name may occur only once:

```
title=Desk&tags[]=wood&tags[]=used   →  { "title": "Desk", "tags[]": ["wood", "used"] }
title=Desk&title=Chair               →  400 Duplicate key "title"
```

- The object has no prototype, so `form.hasOwnProperty` does not exist. Use `Object.hasOwn(form, 'title')`.
- An empty field is `''`.

For `multipart/form-data` there is more to know:

- Spaces around each line of a value are cut off.
- A part of the type `application/json` is parsed. An empty one is left out.
- The limits are fixed: 255 fields, names of 100 characters, 100 KB per value. More is a `413`.

## File uploads

`parseBody()` holds the whole body in memory and changes the content of files. Read files with [`file()` or `parts()`](./uploads).

## Look at the type first

`is()` compares the `Content-Type`. It takes a short name (`'json'`, `'html'`, `'xml'`, `'text'`, `'binary'`, `'form-data'`, `'urlencoded'`) or a full type:

```ts
import { createHttpApp, HttpError } from '@wooksjs/event-http'
import { useBody } from '@wooksjs/http-body'

const app = createHttpApp()

app.post('/import', async () => {
  const { is, parseBody } = useBody()
  if (!is('json')) throw new HttpError(415, 'Send JSON')
  return parseBody()
})
```

`'xml'` stands for `text/xml`. Ask for `application/xml` by its full name.

## Parse another format

`rawBody()` gives the bytes as a `Buffer`. A composable of your own keeps the result, so the body is parsed once, however often you ask:

```ts
import { cached, defineWook } from '@wooksjs/event-core'
import { createHttpApp, HttpError } from '@wooksjs/event-http'
import { useBody } from '@wooksjs/http-body'

// one JSON value per line
const linesSlot = cached(async (ctx) => {
  const body = await useBody(ctx).rawBody()
  try {
    return body.toString().split('\n').filter(Boolean).map((line) => JSON.parse(line) as unknown)
  } catch {
    throw new HttpError(400, 'Each line must be JSON')
  }
})

export const useJsonLines = defineWook((ctx) => ({
  lines: () => ctx.get(linesSlot),
}))

const app = createHttpApp()

app.post('/events', async () => {
  const lines = await useJsonLines().lines()
  return { received: lines.length }
})
```

How `cached` and `defineWook` work is explained in [Write your own composables](/wooks/custom-composables).

A compressed body (gzip, deflate or brotli) is decompressed for you, by `rawBody()` and by `parseBody()`.

## Check rights again when the body is slow {#late-body}

A check at the start of a request runs before the body is there. A client can send its body slowly, for minutes, and the user may lose a right in that time. Give the check to `onLateBody()` too:

```ts
import { createHttpApp, HttpError, useAuthorization, useRequest } from '@wooksjs/event-http'
import { useBody } from '@wooksjs/http-body'

const tokens = new Set(['secret-1'])

function requireToken() {
  const { is, credentials } = useAuthorization()
  if (!is('bearer') || !tokens.has(credentials() ?? '')) throw new HttpError(401)
}

const app = createHttpApp()

app.post('/orders', async () => {
  requireToken()
  useRequest().onLateBody(requireToken)
  return useBody().parseBody()
})
```

The check runs once the body is in, before `parseBody()` or `rawBody()` gives it to anybody. If it throws, the client gets that error. It does not run when the whole body is in already at the moment you call `onLateBody()`.

It does not run for a body that you read as a stream, with `bodyStream()`, `file()` or `parts()`. There, check again before you keep the result.

## Next

- [File uploads](./uploads)
- [Body limits](./body-limits)
- [Give a child event its own body](./child-body)
