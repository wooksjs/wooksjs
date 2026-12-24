# Compression

Compressed answers are smaller and arrive faster. Wooks compresses with brotli or gzip, whichever the client accepts. It is off by default.

```ts
import { createHttpApp } from '@wooksjs/event-http'

const app = createHttpApp({ compression: true })

app.get('/orders', () => Array.from({ length: 500 }, (_, id) => ({ id, status: 'open' })))
```

::: tip One layer only
If your reverse proxy, your CDN or an Express middleware already compresses, leave this off.
:::

## Options

Pass an object instead of `true`. Options that you leave out keep their defaults.

| Option | Default | Meaning |
|---|---|---|
| `threshold` | `1024` | Bodies with fewer bytes are not compressed |
| `encodings` | `['br', 'gzip']` | What the server may use. The order decides when the client likes both equally |
| `brotliQuality` | `4` | `0` to `11`. Higher is smaller and slower. `11` is far slower: do not use it for answers that you compute for each request |
| `gzipLevel` | `6` | `1` to `9`. Higher is smaller and slower |
| `filter` | `isCompressibleType` | `(contentType, response) => boolean`: which types to compress |

By default these types are compressed: `text/*` except `text/event-stream`, JSON, XML, JavaScript, SVG, GraphQL, NDJSON, WebAssembly, URL-encoded forms, and everything that ends in `+json` or `+xml`. Your own `filter` replaces this list. To add to it, call it:

```ts
import { createHttpApp, isCompressibleType } from '@wooksjs/event-http'

const app = createHttpApp({
  compression: {
    filter: (type) => isCompressibleType(type) || type === 'application/x-measurements',
  },
})
```

## One answer

`setCompression()` changes the setting for the current answer:

```ts
import { createHttpApp, useResponse, useUrlParams } from '@wooksjs/event-http'

const app = createHttpApp({ compression: true })

app.get('/search', () => {
  useResponse().setCompression(false) // the token and the text of the user are in one body
  return { csrfToken: 'k3J9…', query: useUrlParams().params().get('q') }
})

app.get('/report', () => {
  useResponse().setCompression({ brotliQuality: 6 })
  return Array.from({ length: 365 }, (_, day) => ({ day, orders: day * 3 }))
})
```

| Value | |
|---|---|
| `false` | Do not compress |
| `true` | Compress with the options of the app, or with the defaults if the app has compression off |
| an object | The same, with these options changed |

`useResponse().compression` gives the options in effect, or `false`.

## Secrets next to user input {#security-breach}

::: warning BREACH
The size of a compressed answer can give away a secret in it. This is possible when one body contains **both** a secret, such as a CSRF token or an API key, and text that somebody else can choose, such as a search term that you repeat.

An attacker makes the browser of the victim send many requests with different texts. When the text repeats a part of the secret, the answer gets a little shorter. So they find out the secret piece by piece.
:::

Turn compression off for such answers, as in `/search` above, or send the secret in an answer of its own. Pages rendered on the server often have both: a token in the page and the input of the user next to it. Lists and records without secrets are not affected.

## What is never compressed

- a [stream](./streaming), also a [static file](./static), and a `Response` that you return
- a body without a `Content-Type`, for example a `Buffer` for which you have not set one
- an answer that already has a `Content-Encoding`: it is sent as it is
- an answer with `Cache-Control: no-transform`
- the statuses `204`, `206` and `304`
- an answer to [`app.request()` or `app.fetch()`](./fetch), because it stays in the process

Error answers are compressed by the same rules as all others.

If compression fails, the error is logged and the body is sent uncompressed.

## What changes in the headers

- **`Vary: Accept-Encoding`** is added to each answer that could have been compressed, even if this client got the plain body. It is added to a `Vary` that is already there.
- **`Content-Length`** is the compressed size.
- **`ETag`** becomes weak: `"v1"` is sent as `W/"v1"`. A `304` still works. For writes with `If-Match`, turn compression off: see [Keep the tag strong](./lost-updates#keep-the-tag-strong).
- **`HEAD`** gets the headers that `GET` would send, but no `Content-Length` when the body would be compressed.

## Which encoding a client gets

The one with the highest `q` in its `Accept-Encoding`, and with equal values the first one of `encodings`. `q=0` excludes one, and `*` stands for all that the header does not name.

| `Accept-Encoding` | Result |
|---|---|
| `gzip, deflate, br` | `br` |
| `br;q=0.5, gzip` | `gzip` |
| `*` | `br` |
| `*;q=0, gzip` | `gzip` |
| `identity`, `deflate`, or no header | not compressed |

`negotiateEncoding(header, ['br', 'gzip'])` uses the same rules in code of your own, for example for files that you compressed in advance. It returns `undefined` if none fits.

## Large answers and busy servers

- If many requests get the same object, use [`prerenderJson()`](./prerendered-json). Its text is compressed once for each encoding.
- Compression does not block other requests. It runs on the thread pool of Node.js, which has 4 threads and is also used for files, DNS lookups and some of `crypto`. If they become the bottleneck, set the environment variable `UV_THREADPOOL_SIZE` to a higher number.

## Next

- [Caching and 304](./caching)
- [Serialize a large answer once](./prerendered-json)
