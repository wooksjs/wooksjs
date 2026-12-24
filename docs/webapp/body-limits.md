# Body Limits

Every body that you read has limits for its size and its speed. Set them for the whole app:

```ts
import { createHttpApp } from '@wooksjs/event-http'

const app = createHttpApp({
  requestLimits: {
    maxInflated: 50 * 1024 * 1024, // 50 MB
    readTimeoutMs: 30_000,
  },
})
```

| Limit | Default | Meaning |
|---|---|---|
| `maxInflated` | 10 MB | Size of the body as you read it: sent without compression, or after decompression |
| `maxCompressed` | 1 MB | Size of a compressed body as it was sent |
| `maxRatio` | 100 | How many times larger a compressed body may become. It stops small bodies that are made to fill your memory |
| `readTimeoutMs` | 10,000 | Milliseconds without a byte from the client. Each piece that arrives starts the time again. `0` or `Infinity`: no limit |

A limit that you leave out keeps its default. The defaults are exported as `DEFAULT_LIMITS`.

The limits apply to `parseBody()` and `rawBody()`, which decompress gzip, deflate and brotli, also two of them on top of each other. Streams use only `maxInflated` and `readTimeoutMs`, and have options of their own: see [File uploads](./uploads#limits). A body that no handler reads is not measured.

## One route

Change a limit in the handler, before you read the body:

```ts
import { createHttpApp, useRequest } from '@wooksjs/event-http'
import { useBody } from '@wooksjs/http-body'

const app = createHttpApp()

app.post('/import', async () => {
  useRequest().setMaxInflated(100 * 1024 * 1024) // for this request only
  const rows = await useBody().parseBody<unknown[]>()
  return { rows: rows.length }
})
```

There is `setMaxCompressed()`, `setMaxInflated()`, `setMaxRatio()` and `setReadTimeoutMs()`, and for each a `get…()` that returns the value in effect. Other requests keep the limits of the app.

## What the client gets

| Reason | Answer |
|---|---|
| Larger than `maxInflated`, or a compressed body larger than `maxCompressed` | `413` Payload Too Large |
| Larger than `maxInflated` after decompression | `413` Inflated body too large |
| Grows by more than `maxRatio` | `413` Compression ratio too high |
| A `Content-Encoding` other than gzip, deflate, brotli | `415` Unsupported Content-Encoding "…" |
| More than two encodings | `415` Too many Content-Encodings |
| Does not decompress | `400` Malformed compressed body |
| Nothing arrives for `readTimeoutMs` | `408` Request body timeout |

`parseBody()` and `rawBody()` throw these as an [`HttpError`](./errors), so the client gets the answer without any code of yours.

The answer arrives even while the client is still sending. The rest of the body is thrown away, and a client that has not finished 5 seconds after the answer is disconnected.

For a request made with [`app.fetch()`](./fetch) the same limits apply, except the time: that body is already in memory.

## Next

- [Parse the body](./body): the fixed limits of form fields
- [File uploads](./uploads): bodies too large for memory
