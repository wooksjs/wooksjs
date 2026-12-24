# @wooksjs/event-http — Response, Errors & Testing

See [event-http.md](event-http.md) for app setup/routing, [http-request.md](http-request.md) for request composables.

## Contents

- [`useResponse` / `HttpResponse`](#useresponsectx-httpresponse)
- [Status](#status), [Headers](#headers), [Cookies (outgoing)](#cookies-outgoing), [Cache Control](#cache-control)
- [Duration Units](#duration-units) — numbers are seconds
- [Conditional GET (304)](#conditional-get-304) — automatic for any `ETag` / `Last-Modified`; `vary()`
- [Pre-serialized JSON & ETag](#pre-serialized-json--etag) — `prerenderJson`, computed or custom ETag
- [Response Compression](#response-compression) — `compression` option, `setCompression`, `negotiateEncoding`
- [Body Content-Type Inference](#body-content-type-inference)
- [Raw Response Access](#raw-response-access) — `getRawRes()`, `responded`
- [Response Completion: `onClose`](#response-completion-onclose) — release per-request resources when the response is sent or aborted
- [HttpError and Error Rendering](#httperror-and-error-rendering) — `code`/`params`, `transformErrorBody`, content-negotiated body
- [Streaming and SSE](#streaming-and-sse)
- [Testing](#testing) — `prepareTestHttpContext`
- [Rules & Gotchas](#rules--gotchas)

## `useResponse(ctx?): HttpResponse`

Returns the `HttpResponse` for the current request. Methods are chainable.

```ts
const response = useResponse()
response.setStatus(202).setHeader('location', '/reports/7')
```

`setBody(value)` / `body` sets the body: sent when the handler returns nothing (or returns the response itself). A returned value replaces it, `null` too (→ 204).

Redirect: `useResponse().setStatus(303).setHeader('location', '/account')`, return nothing. Check an address from the request against your own list (open redirect).

---

## Status

```ts
response.status = 201              // set via property
response.setStatus(201)            // set via method (chainable)
const code = response.status       // get current status
```

Two constants are exported from `@wooksjs/event-http` to avoid magic numbers (use with `setStatus`, `HttpError`, anywhere):

```ts
import { EHttpStatusCode, httpStatusCodes } from '@wooksjs/event-http'
EHttpStatusCode.Created   // 201 (numeric enum: OK, Created, NotFound, ...)
httpStatusCodes[404]      // 'Not Found' (code → description map)
```

If not set explicitly, status is inferred via [auto-status table](event-http.md#auto-status-inference).

---

## Headers

```ts
response.setHeader('x-custom', 'value')           // set (chainable)
response.setHeaders({ 'x-one': '1', 'x-two': '2' }) // batch-set
response.setHeader('x-multi', ['a', 'b'])          // multi-value
response.getHeader('x-custom')                     // get value
response.removeHeader('x-custom')                  // remove (chainable)
response.headers()                                 // all headers as Record
response.setContentType('application/xml')         // shorthand
response.getContentType()                          // get content-type
response.enableCors('*')                           // Access-Control-Allow-Origin only, no preflight: see event-http.md#cors
```

Names are case-insensitive, stored lower-case, one line per name on the wire. Values must be Latin-1: encode user text (`encodeURIComponent`, `filename*=UTF-8''…`), else the answer is a 500. `Content-Length` is computed; set it yourself only for a stream.

---

## Cookies (Outgoing)

Set-Cookie headers managed via `HttpResponse`:

```ts
response.setCookie('session', 'abc123', {
  path: '/',              // without it: only next to the address that set it
  httpOnly: true,
  secure: true,
  sameSite: 'Lax',
  maxAge: '14d',          // or seconds
})
response.setCookie('session', '', { path: '/', maxAge: 0 }) // DELETE in the browser: same path and domain

response.getCookie('session')        // { value, attrs } of a setCookie() in this answer, or undefined
response.removeCookie('session')     // takes back a setCookie(); deletes nothing in the browser
response.clearCookies()              // takes back all
response.setCookieRaw('name=value; Path=/; HttpOnly')
response.getSetCookieStrings()       // render buffered cookies as Set-Cookie strings WITHOUT sending
```

No attribute has a default: set `httpOnly`, `secure`, `path` yourself. An invalid name or attribute → 500. On logout delete the session on the server too.

`getSetCookieStrings()` — for callers that own the wire themselves (SSR render sites via [withHttpContext](event-http.md#withhttpcontextreq-res-fn--request-context-without-dispatch)): renders named + raw buffered cookies in order, non-destructive (repeat calls return the same list). Does NOT include `set-cookie` values placed via `setHeader()`. If you drain and apply cookies yourself, do not also `send()` through the wrapper — they'd be emitted again.

**`TCookieAttributes`:**

| Attribute  | Type                                     | Description        |
| ---------- | ---------------------------------------- | ------------------ |
| `expires`  | `Date \| string \| number`               | Expiration date (number = ms timestamp) |
| `maxAge`   | `number \| TTimeMultiString`             | Seconds (number) or duration string — see [Duration Units](#duration-units) |
| `domain`   | `string`                                 | Cookie domain      |
| `path`     | `string`                                 | Cookie path        |
| `secure`   | `boolean`                                | Secure flag        |
| `httpOnly` | `boolean`                                | HttpOnly flag      |
| `sameSite` | `boolean \| 'Lax' \| 'None' \| 'Strict'` | SameSite policy (`true` = `Strict`) |

---

## Cache Control

```ts
response.setCacheControl({
  public: true,          // private: true for everything that depends on the user
  maxAge: '1h',
  sMaxage: '2h',
  mustRevalidate: true,
})
response.setCacheControl({ private: true, noCache: true }) // keep it, but ask each time (with an ETag → 304)

response.setAge(300)                          // Age header (seconds)
response.setExpires(new Date(Date.now() + 60_000)) // Expires header; also a date string or milliseconds
response.setPragmaNoCache()                   // Pragma: no-cache
```

### Duration Units

| # | Rule |
|---|---|
| 1 | Cookie `maxAge`, `setCacheControl({ maxAge, sMaxage })`, `setAge()`: **a number is seconds** (`86400` = 1 day), sent as it is. Never multiply by 1000. |
| 2 | A string carries units: `'90s'`, `'1h 30m'`, `'1.5h'` (`ms s m h d w M Y`; `m` = minutes, `M` = 30 days). Unparseable (`'15x'`, `''`) or non-finite numbers throw `TypeError` → the client gets a 500. |
| 3 | Rendered as plain digits: whole seconds, rounded down, clamped to `0`–`2147483648` (never an exponent or sign). Cookie `maxAge <= 0` → `Max-Age=0` (expires the cookie). Bare digit strings (`'3600'`) throw — use a number or add a unit. |
| 4 | Timestamps are milliseconds: cookie `expires` number, `setExpires(number)`. |

---

## Conditional GET (304)

Automatic, no opt-in. `GET`/`HEAD` (304: final status `200`; 412: any 2xx):

| # | Rule |
|---|---|
| 1 | `If-None-Match` present → `304` iff the response's `ETag` (explicit header or `prerenderJson`) weakly matches an entry or `*`. `If-Modified-Since` then ignored. |
| 2 | Else `If-Modified-Since` → `304` iff response `Last-Modified` ≤ it (whole seconds). Counts only if it is ONE valid HTTP-date (IMF-fixdate / RFC 850 / asctime) not in the future — `Date.parse`-style values (`'2026'`, ISO) are ignored. |
| 3 | No validator → never `304`. Other methods/statuses (201, 206, errors) → never `304`. |
| 4 | `304` drops body and the representation headers (`Content-Type/-Length/-Encoding/-Language/-Range/-MD5`); keeps `Content-Location`, `Content-Security-Policy`, `ETag`, `Last-Modified`, `Cache-Control`, `Vary`, cookies. Streams destroyed unread; fetch `Response` bodies cancelled. Same on socket and `app.fetch()`. A handler-set `setStatus(304)` is sent the same way. |
| 5 | Before that: `If-Match` (STRONG; `*` = exists), else `If-Unmodified-Since` → stale = `412` for any GET/HEAD 2xx, rendered as an error. |
| 6 | HEAD headers = GET headers. A HEAD handler may return nothing and set `Content-Length` itself. |
| 7 | Weak ETags (`W/…`: `prerenderJson({ etag: true })`, any ETag on a compressed response) never satisfy `If-Match` → 412. |
| 8 | An `If-*` header that code in front of wooks adds to `req.headers` is not seen: the headers as received count. |
| 9 | The handler still runs. To skip expensive work: `checkPreconditions(method, useHeaders(), { etag, lastModified, exists? })` → `304` \| `412` \| `undefined`; set the validators and `setStatus(verdict)`, return nothing. `parseHttpDate(v)` → epoch ms \| `undefined`. |

**Refuse a stale write** (lost update). The status type of the result includes 304, so throw a literal 412:

```ts
app.get('/orders/:id', async () => {
  const order = await loadOrder()
  useResponse().setHeader('etag', `"${order.version}"`).setCompression(false) // keep the tag strong
  return order
})

app.put('/orders/:id', async () => {
  const order = await loadOrder()
  const headers = useHeaders()
  if (!headers['if-match']) throw new HttpError(428, 'Send If-Match')
  if (checkPreconditions('PUT', headers, { etag: `"${order.version}"` })) {
    throw new HttpError(412, 'Somebody else has changed this order')
  }
  const saved = await saveOrder(order, await useBody().parseBody()) // UPDATE … WHERE version = ?
  useResponse().setHeader('etag', `"${saved.version}"`).setCompression(false)
  return saved
})
```

Create only: `checkPreconditions('PUT', headers, { exists })` → `412` for `If-None-Match: *` when `exists` is true.

`response.vary(...headers)` merges into `Vary` (case-insensitive, deduped, leaves `*`). Compression adds `Accept-Encoding`, `useAcceptLanguage().negotiate()` adds `Accept-Language`.

---

## Pre-serialized JSON & ETag

`prerenderJson(obj, { etag? })` (from `@wooksjs/event-http`) serializes a long-lived response object once and keys the JSON by object identity; returning that same object later skips `JSON.stringify`. Returns `obj`.

```ts
import { prerenderJson, useResponse } from '@wooksjs/event-http'

const meta = prerenderJson(Object.freeze(buildMeta()), { etag: true })
app.get('/meta', () => {
  useResponse().setHeader('cache-control', 'private, no-cache')
  return meta
})
```

| # | Rule |
|---|---|
| 1 | **Never mutate a registered object** (or anything it references) — the stored JSON is never refreshed. Build a new object; deep-freeze registered objects in dev/tests to catch violations. |
| 2 | Hit only on the *same object identity*. A copy/spread (`{ ...meta }`) or an interceptor replacing the body is a plain miss — normal stringify, no ETag. |
| 3 | `{ etag: true }` → weak `ETag` (`W/"…"`, sha256 of the bytes); `{ etag: '"rev-7"' }` → your own tag (must be quoted, optional `W/`, else `TypeError`). Set on `GET`/`HEAD` 2xx responses carrying the object (other methods: no ETag). |
| 4 | `304` follows [Conditional GET](#conditional-get-304). |
| 5 | Errors and non-2xx never get an ETag or `304` (thrown `HttpError`, explicit `setStatus(404)`). |
| 6 | An `ETag` header set explicitly on the response wins — it is sent, and `If-None-Match` is judged against it. |
| 7 | Same behaviour on the socket path and `app.fetch()`. Calling `prerenderJson` again reuses the JSON (adds a computed ETag if newly requested; a string `etag` replaces the stored one); entries are weak (die with the object). |
| 8 | Per-viewer bodies: keep one object per case and send `Vary`/`Cache-Control: private` for shared caches. |

---

## Response Compression

Opt-in brotli/gzip for regular bodies, negotiated from `Accept-Encoding`. Off unless enabled.

```ts
import { createHttpApp, useResponse, isCompressibleType, negotiateEncoding } from '@wooksjs/event-http'

const app = createHttpApp({ compression: true })
// or: { threshold: 1024, encodings: ['br', 'gzip'], brotliQuality: 4, gzipLevel: 6, filter: (type, response) => isCompressibleType(type) }

app.get('/me', () => {
  useResponse().setCompression(false) // per-response opt-out
  return { csrf, echo }
})
```

| # | Rule |
|---|---|
| 1 | Off by default. `compression: true` → defaults above; object overrides individual fields. |
| 2 | `useResponse().setCompression(false \| true \| opts)`: `false` disables for this response; `true`/`opts` enables even when the app has it off (opts layer over app settings). `response.compression` = effective settings or `false`. |
| 3 | Compressed only when ALL hold: regular body (string/number/boolean/object/`Uint8Array`) ≥ `threshold` UTF-8 bytes; status not 1xx/204/206/304; no `Content-Encoding` set; no `Cache-Control: no-transform`; `filter(contentType)` true (default: text/* except event-stream, json/+json, xml/+xml, js, svg, ndjson, wasm, urlencoded); client accepts `br`/`gzip`. HEAD negotiates the same way but sends no body (and no Content-Length next to the encoding). |
| 4 | Never compressed: a body without a `Content-Type` (a `Buffer` for which you set none), `Readable` streams (`serveFile`), SSE, fetch `Response` bodies, `app.fetch()`/`request()` (in-process, SSR local fetch), `withHttpContext`. |
| 5 | Negotiation: highest client q wins, `encodings` order breaks ties; `q=0` excludes; `*` covers unlisted codings; missing header / `identity` only → uncompressed. Exported as `negotiateEncoding(header, supported)`. |
| 6 | `Vary: Accept-Encoding` is merged into existing `Vary` on every eligible response — also for identity clients, HEAD and prerender `304`s. `Vary: *` left alone. |
| 7 | `Content-Length` = compressed size. A strong `ETag` you set is weakened (`W/"…"`) on compressed responses. |
| 8 | `prerenderJson` bodies are compressed once per coding+level (in-flight promise shared by concurrent requests), then served synchronously from memory. Prerender weak ETag shared across codings; `304` unchanged. |
| 9 | Error responses (`HttpError`, thrown errors) follow the same rules — large JSON/HTML errors are compressed. |
| 10 | Compression is async on the libuv threadpool (4 threads default, shared with fs/dns/crypto) — raise `UV_THREADPOOL_SIZE` on busy servers. Non-qualifying responses keep the synchronous path. Compressor error → logged, identity body sent. |
| 11 | BREACH: never compress a body that contains a secret (CSRF/API/session token) together with attacker-reflected input → `setCompression(false)` for those routes; careful with SSR HTML. |
| 12 | Don't stack with a proxy/`compression()` middleware — choose one layer. Keep `brotliQuality` 4–5 for dynamic bodies (11 is far slower). |

---

## Body Content-Type Inference

| Return type                      | Content-Type          | Status         |
| -------------------------------- | --------------------- | -------------- |
| `string`                         | `text/plain`          | Auto           |
| `number` / `boolean`             | `text/plain`          | Auto           |
| `object` / `array`               | `application/json`    | Auto           |
| `Buffer` / `Uint8Array`          | (none -- set manually) | Auto          |
| `Readable` stream                | (none -- set manually) | Auto          |
| `Response` (fetch)               | From fetch response   | From fetch response |
| `undefined` / `null` / `''` / no return | --             | 204 No Content (unless `setBody()` was called) |
| `Error` / `HttpError`            | error rendering       | the error's    |

HTML is a string, so it goes out as `text/plain`, and without a charset: `setContentType('text/html; charset=utf-8')`.

Returning a fetch `Response` forwards its status, headers, and body:

1. Status from the `Response` is used unless already set via `useResponse()`.
2. ALL `Response` headers are forwarded; headers buffered via `useResponse()` win, except `content-length` / `-encoding` / `-range`.
3. Multiple `set-cookie` values are preserved; cookies from `setCookie()` come first.
4. `fetch` decodes compressed bodies but keeps the headers: for a network response (non-empty `response.url`) `content-encoding`/`content-length` of a decoded body are dropped, and so are the hop-by-hop headers (`connection`, `keep-alive`, `transfer-encoding`, …). A hand-built `Response` keeps its headers.
5. A `Response` whose body was already read cannot be returned → `500`.
6. Identical merge policy on the socket path and programmatic `app.fetch()` — see [event-http.md](event-http.md#programmatic-invocation-fetch--request).

---

## Raw Response Access

For a library that writes to the `ServerResponse`. **Everything set through `useResponse()` is lost**: status, headers, cookies, default and security headers of the app.

```ts
// Full control -- framework will not send anything, the handler's return value is ignored
const res = response.getRawRes()
res.writeHead(200, { 'content-type': 'text/plain' })
res.end('ok')

// Passthrough -- read res or listen on it, the framework still sends the response
const res = response.getRawRes(true)
```

**`responded` property:** check `response.responded` before sending to avoid double-send errors.

---

## Response Completion: `onClose`

```ts
const conn = await pool.acquire()
useResponse().onClose(({ finished, error }) => conn.release()) // finished: false = aborted first
return conn.queryStream(sql)
```

| # | Rule |
|---|------|
| 1 | Fires once: after the last byte is flushed (streamed bodies too — NOT when the handler returns), or when the connection closes first (`finished: false`). |
| 2 | `error` is set when a failing body stream (or `getRawRes().destroy(err)`) ended the response; then `finished` is always `false`. |
| 3 | Covers client aborts and pipelined requests whose client leaves while queued. |
| 4 | In-process `app.fetch()` / `request()` / SSR self-fetch: regular body → before `fetch()` resolves; streamed body → once the caller reads it to the end (`finished: true`) or cancels it (`false`). An unread streamed body keeps it pending — never hold unbounded resources on it for SSR self-fetches. Tracked only if registered during the handler; a callback added after `fetch()` resolved runs at once. |
| 5 | Each callback runs in the event context it was registered in (composables work); registered after the response is over → runs immediately. |
| 6 | `withHttpContext()` → fires when the caller's real `res` closes. `prepareTestHttpContext()` → never fires; test through `app.request()`. |
| 7 | A throwing/rejecting callback is logged, never crashes the server; the others still run. No listener to remove. |
| 8 | Prefer it over `getRawRes(true).on('close', …)` — that misses queued pipelined responses and never fires for in-process fetch. |

---

## HttpError and Error Rendering

```ts
import { HttpError } from '@wooksjs/event-http'

throw new HttpError(404)                                      // message: '' — see rule 0
throw new HttpError(400, 'Invalid email')                     // custom message
throw new HttpError(422, { message: 'Too short', code: 'MIN_LENGTH', params: { min: 3 }, field: 'name' })
// body: { statusCode: 422, error: 'Unprocessable Entity', message, code, params, field } — extra fields are typed (inferred)
```

| # | Rule |
|---|---|
| 0 | **Give every error a message**: `new HttpError(422)`, the router's 404 and an automatic 412 send `message: ''`. Clients should fall back to `error` (the status text). |
| 1 | Object body needs `message`; `code` (UPPER_SNAKE) and `params` are optional and pass through, extra fields too. After `e instanceof HttpError`, `e.body.statusCode` / `message` / `error` are typed without a cast. |
| 2 | `statusCode`, `message`, `error` (status text) always come from the error, never from the body object. Passing `error` in the body is a compile error; use `code`. To pass on another error's body: `const { error: _e, ...rest } = upstream.body; throw new HttpError(502, rest)`. |
| 3 | `createHttpApp({ transformErrorBody: (body, error, ctx) => body })` sees EVERY rendered error: thrown/returned `HttpError`, other errors (500 with the text `Internal Server Error`; the original is `error.cause`), router 404. Use it to translate `message` from `code` + `params` (with `useLocale()`). Must return synchronously a plain object with numeric `statusCode` + string `message`; anything else (undefined, Promise, array…) or a throw → logged, original body sent. Status is ALWAYS the error's own. A throwing `renderError` falls back to plain JSON — a response always goes out. |
| 3b | A non-`HttpError` never sends its own text: `500` `Internal Server Error`, the full error is logged. `createHttpApp({ exposeErrors: true })` sends the text. |
| 3a | Every error-path response (thrown/returned errors, router 404, automatic 412, serveFile 412/416) is NEVER storable: `Cache-Control`/`Expires` and representation headers (`Content-Type`, `Content-Encoding`, …) set before the failure are dropped, `Cache-Control: no-store` sent. A deliberately cacheable failure = `setStatus(4xx)` + body + your cache headers (untouched). |
| 4 | Headers and cookies set before the error are sent with it, except those of rule 3a. |
| 5 | Keep `message` in the default language — it is the fallback for clients ignoring `code`. |

`HttpError` has no stack trace.

**Error rendering (`WooksHttpResponse`):** by the request's `Accept` header:

1. contains `application/json` -> JSON `{ statusCode, message, error }`
2. contains `text/html` -> HTML error page (`WooksHttpResponse.registerFramework({ poweredBy, version, link, image })` brands it)
3. contains `text/plain` -> plain text
4. none, or `*/*` -> JSON

Tried in this order, `q` values are not read.

Override by subclassing `WooksHttpResponse`:

```ts
import { WooksHttpResponse, type TWooksErrorBodyExt } from '@wooksjs/event-http'

class ProblemResponse extends WooksHttpResponse {
  protected override renderError(data: TWooksErrorBodyExt) {
    this.setStatus(data.statusCode)
      .setContentType('application/problem+json')
      .setBody(JSON.stringify({ title: data.error, status: data.statusCode, detail: data.message }))
  }
}

const app = createHttpApp({ responseClass: ProblemResponse })
```

---

## Streaming and SSE

### Streaming Response

```ts
import { createReadStream } from 'node:fs'

app.get('/file', () => {
  useResponse().setContentType('application/octet-stream')
  return createReadStream('/path/to/file')
})
```

Returned `Readable`s and fetch `Response` bodies are piped with backpressure (`stream.pipeline`):

| Event | Effect |
|---|---|
| client disconnects | source destroyed / fetch body cancelled — release producer resources (cursors, timers) in the stream's `destroy`/`close` |
| source errors mid-body | connection aborted, error logged — the client sees a failed read, never a truncated body that looks complete |
| file does not exist | the same: a closed connection, no 404 — check before returning the stream |

### Server-Sent Events

Return a stream of the type `text/event-stream`, and stop the generator when the client leaves:

```ts
import { on } from 'node:events'
import { Readable } from 'node:stream'

async function* newOrders(signal: AbortSignal) {
  yield ': connected\n\n' // a comment: the headers go out with the first data
  for await (const [order] of on(bus, 'order', { signal })) yield `data: ${JSON.stringify(order)}\n\n`
}

app.get('/orders/events', () => {
  const stop = new AbortController()
  useResponse()
    .setContentType('text/event-stream')
    .setCacheControl({ noStore: true })
    .onClose(() => stop.abort()) // without it the generator and its listener stay forever
  return Readable.from(newOrders(stop.signal))
})
```

If a proxy closes quiet connections, yield `': ping\n\n'` from time to time.

---

## Testing

### Whole requests: `app.request()`

No server, no port. Give each app its own router, and compare the text when the format matters (`json()` is the handler's own object):

```ts
import { Wooks } from 'wooks'

const app = createHttpApp({}, new Wooks()) // keep app.listen() in another file
const res = await app.request('/orders/7')
expect(res?.status).toBe(200)
expect(JSON.parse(await res!.text())).toEqual({ id: '7' })
expect(await app.request('/unknown')).toBeNull() // no route
```

Cookies: `res.headers.getSetCookie()`. Not covered without a connection: `getIp()` (`''`), compression, body time limit → `await app.listen(0)` and `app.getServer()!.address()`.

### `prepareTestHttpContext(options): (cb) => T`

For a single composable: an HTTP event without an app. No route runs, nothing is sent, app options (`trustProxy`, `resolveLocale`, …) do not apply, `onClose()` never fires.

**Options (`TTestHttpContext`):**

| Option           | Type                                 | Required | Description                                  |
| ---------------- | ------------------------------------ | -------- | -------------------------------------------- |
| `url`            | `string`                             | Yes      | Request URL (e.g. `/api/users?page=1`)       |
| `method`         | `string`                             | No       | HTTP method (default: `'GET'`)               |
| `headers`        | `Record<string, string>`             | No       | Request headers, names in lower case         |
| `params`         | `Record<string, string \| string[]>` | No       | Route parameters; without it `useRouteParams()` throws |
| `requestLimits`  | `TRequestLimits`                     | No       | Custom request limits                        |
| `rawBody`        | `string \| Buffer`                   | No       | Pre-seed raw body (skips stream reading)     |
| `defaultHeaders` | `Record<string, string \| string[]>` | No       | Default headers to pre-populate on response  |

**Returns:** `(cb: () => T) => T` -- a runner that executes the callback inside the context scope.

### Testing a Custom Composable

```ts
import { describe, it, expect } from 'vitest'
import { prepareTestHttpContext, useHeaders } from '@wooksjs/event-http'
import { defineWook } from '@wooksjs/event-core'

const useApiKey = defineWook((ctx) => {
  const headers = useHeaders(ctx)
  return {
    apiKey: headers['x-api-key'] as string | undefined,
    isValid: () => headers['x-api-key'] === 'secret',
  }
})

describe('useApiKey', () => {
  it('extracts API key from headers', () => {
    const run = prepareTestHttpContext({
      url: '/api/data',
      headers: { 'x-api-key': 'secret' },
    })
    run(() => {
      const { apiKey, isValid } = useApiKey()
      expect(apiKey).toBe('secret')
      expect(isValid()).toBe(true)
    })
  })
})
```

### Testing Body Parsing

```ts
import { useBody } from '@wooksjs/http-body'

it('parses JSON body', async () => {
  const run = prepareTestHttpContext({
    url: '/api/users',
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    rawBody: JSON.stringify({ name: 'Alice' }),
  })
  await run(async () => {
    const { parseBody } = useBody()
    const body = await parseBody<{ name: string }>()
    expect(body.name).toBe('Alice')
  })
})
```

`useResponse()` works in it: check `getHeader()`, `getCookie()`, `status` after your code ran. Errors: `expect(() => run(() => useTenant())).toThrow(HttpError)`.

---

## Rules & Gotchas

- Use `useResponse()` only when explicit control over headers/cookies/status is needed.
- Use `HttpError` for error responses; do not manually set error status/body.
- Calling `send()` twice throws — check `response.responded`.
- `getRawRes()` (no arg) marks response "responded"; framework will not touch it.
- `getRawRes(true)` passthrough: use res for reading or side effects, framework still sends the response. Don't write the head through it: the framework's own send then fails and closes the connection.
- A response that cannot be sent (BigInt/circular body, non-Latin-1 header value, invalid cookie name) → `500`, cause logged; when a buffered header/cookie is the cause, a plain JSON `500` WITHOUT any buffered header/cookie. Encode user input in header values. In-process `app.fetch()` rejects instead.
- Release per-request resources with `useResponse().onClose(cb)`, not raw `'close'` listeners — see [Response Completion](#response-completion-onclose).
- `setContentType()` overwrites any prior content-type.

Testing:
- Use `prepareTestHttpContext` or `app.request()`; do not manually construct `EventContext`.
- Pre-seed `rawBody` for body tests; pre-seed `params` for route-param tests.
- `await run(async () => { ... })`: without `await` the test is over before `expect` runs, and passes whatever happens.
- `prepareTestHttpContext` uses base `HttpResponse`, not `WooksHttpResponse` — no content-negotiated error rendering in tests.
