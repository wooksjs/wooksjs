# @wooksjs/event-http — Request Composables

All composables accept an optional `ctx` parameter to skip the ALS lookup. See [event-http.md](event-http.md) for app setup/routing, [http-response.md](http-response.md) for response/errors/testing.

## Contents

- [`useRequest`](#userequestctx) — method/url/headers/body/IP/limits
- [`useHeaders`](#useheadersctx-incominghttpheaders) — `IncomingHttpHeaders` shortcut
- [`useCookies`](#usecookiesctx) — `getCookie(name)` (returns `null` if missing)
- [`useUrlParams`](#useurlparamsctx) — query params
- [`useAuthorization`](#useauthorizationctx) — Basic/Bearer parsing
- [`useAccept`](#useacceptctx) — Accept header matching
- [`useAcceptLanguage`](#useacceptlanguagectx) — `negotiate(available, fallback)` + `Vary`
- [Proxy trust](#proxy-trust) — `trustProxy`, `getIp()`/`protocol()`/`host()`, `resolveForwarded`
- [Rules & Gotchas](#rules--gotchas)

## `useRequest(ctx?)`

Primary request composable.

```ts
import { useRequest } from '@wooksjs/event-http'
const { method, url, headers, rawBody, getIp } = useRequest()
```

**Returned properties:**

| Property         | Type                                              | Description                                      |
| ---------------- | ------------------------------------------------- | ------------------------------------------------ |
| `raw`            | `IncomingMessage`                                 | Node.js raw request object                       |
| `url`            | `string`                                          | Path with the query, as sent                     |
| `method`         | `string`                                          | HTTP method                                      |
| `headers`        | `IncomingHttpHeaders`                             | Request headers                                  |
| `rawBody`        | `() => Promise<Buffer>`                           | Lazy: reads and decompresses request body        |
| `bodyStream`     | `(opts?: { maxSize?, readTimeoutMs? }) => Readable` | Body as a stream (backpressure, decompressed), for large uploads |
| `reqId`          | `() => string`                                    | Lazy UUID per request, same as `useEventId().getId()` |
| `getIp()`        | `() => string`                                    | Client IP via the app's `trustProxy` ([Proxy trust](#proxy-trust)) |
| `protocol()`     | `() => 'http' \| 'https'`                         | Client's protocol via `trustProxy`               |
| `host()`         | `() => string`                                    | Requested host (with port) via `trustProxy`      |
| `getIpList()`    | `() => { remoteIp: string; forwarded: string[] }` | RAW socket + X-Forwarded-For entries (forgeable) |
| `isCompressed()` | `() => boolean`                                   | Whether the request body is compressed           |

For parsed bodies (JSON / form-data / urlencoded) use `useBody()` from `@wooksjs/http-body` — see [http-body.md](http-body.md).

**Per-request limit overrides:**

```ts
const { setMaxCompressed, setMaxInflated, setMaxRatio, setReadTimeoutMs } = useRequest()
setMaxCompressed(5 * 1024 * 1024) // 5 MB
setReadTimeoutMs(30_000)          // 30 seconds
```

Default limits (`DEFAULT_LIMITS`): `maxCompressed: 1MB` (compressed bodies as sent), `maxInflated: 10MB` (body as you read it, also when sent uncompressed), `maxRatio: 100`, `readTimeoutMs: 10s` (without a byte from the client). Change them before you read the body; for the whole app: `requestLimits`.

Matching getters read the current (possibly overridden) values: `getMaxCompressed()`, `getMaxInflated()`, `getMaxRatio()`, `getReadTimeoutMs()`.

Limit setters do not affect other requests.

Exceeding limits throws `HttpError` automatically rendered to the client: `413` (compressed/inflated size or compression ratio), `415` (unknown Content-Encoding — supported: gzip/deflate/br, plus identity — or more than two stacked), `400` (body does not decompress), `408` (read timeout). `setReadTimeoutMs(0)` disables the timeout. The answer reaches a client that is still sending; one that has not finished 5 s after it is disconnected. Size limits and decompression apply to `app.fetch()` / `app.request()` bodies too, the time limit does not.

---

## `useHeaders(ctx?): IncomingHttpHeaders`

Returns request headers directly. Shorthand for `useRequest().headers`.

```ts
const { host, authorization, 'content-type': contentType } = useHeaders()
```

---

## `useCookies(ctx?)`

Parses incoming request cookies lazily (per cookie name, via `cachedBy`).

```ts
const { getCookie, raw } = useCookies()
const session = getCookie('session_id') // parsed + cached
// raw = raw Cookie header string
```

`getCookie()` returns the decoded value, or `null` (not `undefined`) when a cookie is missing or empty. Names are case-sensitive. Cookies are neither signed nor encrypted: keep a random id in them, the data on the server.

---

## `useUrlParams(ctx?)`

Access URL query parameters. `params()` returns a `WooksURLSearchParams` — `URLSearchParams` plus `toJson<T>()`.

```ts
const { params, toJson, raw } = useUrlParams()

const page = params().get('page')         // standard URLSearchParams API
const tags = params().getAll('tags')      // raw repeated values
const query = toJson()                    // unknown: a safe plain object (rules below); T is only on params().toJson<T>()
const rawQuery = raw()                     // '?page=1&tags[]=a&tags[]=b'
```

`toJson()` invariants:
1. Arrays use a trailing `[]` and the suffix is **kept** in the key: `?tags[]=a&tags[]=b` → `{ 'tags[]': ['a', 'b'] }`.
2. A repeated **non-`[]`** key throws `HttpError(400)` (`Duplicate key`). Use `[]`, or read repeats with `params().getAll('k')`.
3. Keys `__proto__` / `constructor` / `prototype` throw `HttpError(400)`; the result is a null-prototype object.

---

## `useAuthorization(ctx?)`

Parse the Authorization header (Basic, Bearer, any custom scheme).

```ts
const { authorization, type, credentials, is, basicCredentials } = useAuthorization()
```

**Returned properties:**

| Property             | Type                             | Description                                                    |
| -------------------- | -------------------------------- | -------------------------------------------------------------- |
| `authorization`      | `string \| undefined`            | Raw Authorization header value                                 |
| `type()`             | `string \| null`                 | Auth scheme: `'Basic'`, `'Bearer'`, etc.; `null` for a value without a scheme (`credentials()` is then the whole value) |
| `credentials()`      | `string \| null`                 | Everything after the scheme                                    |
| `is(type)`           | `boolean`                        | Check auth scheme: `'basic'`, `'bearer'`, or any custom scheme |
| `basicCredentials()` | `{ username, password } \| null` | Decoded (UTF-8) Basic credentials, split at the first `:`      |

These only read the header: verifying the token or password is your job. A `401` should carry `useResponse().setHeader('www-authenticate', 'Bearer')`.

---

## `useAccept(ctx?)`

Check the request's `Accept` header for MIME type support. Accepts short names (`'json'`, `'html'`, `'xml'`, `'text'`) or full MIME types.

```ts
const { accept, has } = useAccept()
if (has('json')) { /* ... */ }
if (has('image/png')) { /* ... */ }
```

A text search, not a negotiation: `application/json;q=0` counts as accepted, `*/*` only when it is the whole header, `text/*` never. When the answer depends on it, add `useResponse().vary('Accept')`.

---

## `useAcceptLanguage(ctx?)`

```ts
import { useAcceptLanguage, useLocale } from '@wooksjs/event-http'
const lang = useAcceptLanguage().negotiate(['en', 'de', 'pt-BR'], 'en') // tag as spelled in `available`
```

| # | Rule |
|---|---|
| 1 | Ranges tried by `q` desc, then header order; `q=0` = not acceptable (also excluded from `*`) — and it excludes EVERY tag it covers (`en;q=0, en-US` excludes `en-US`). Malformed entries skipped. Algorithm: RFC 4647 lookup (truncation) + basic filtering (prefix). |
| 2 | Per range: exact tag (case-insensitive) → first available tag it covers (`en` → `en-US`) → truncations (`de-CH` → `de`). `*` = first non-excluded available. |
| 3 | No match → `fallback` (else `undefined`). |
| 4 | **Every `negotiate()` call adds `Vary: Accept-Language`.** `languages()` (ranked list) and `acceptLanguage` (raw) add nothing. |
| 5 | Header only. Query/cookie/user preference = app policy → put the whole policy in `createHttpApp({ resolveLocale })`, read it anywhere with `useLocale().get()` ([event-core.md](event-core.md#uselocalectx--get-set-)). |
| 6 | Compare a cookie or query value with your list; the client can send any text. |

```ts
createHttpApp({
  resolveLocale: () => {
    useResponse().vary('Cookie')
    const chosen = useCookies().getCookie('lang')
    return languages.find((l) => l === chosen) ?? useAcceptLanguage().negotiate(languages, 'en')
  },
})
```

---

## Proxy trust

App-level, off by default. One resolver drives `getIp()`, `protocol()`, `host()`.

```ts
createHttpApp({ trustProxy: 1 })                          // one reverse proxy
createHttpApp({ trustProxy: ['10.0.0.0/8', 'loopback'] }) // by address (IPs, CIDRs, 'loopback'|'linklocal'|'uniquelocal')
createHttpApp({ trustProxy: { addresses: '10.0.0.0/8', hops: 1 } }) // list AND at most N hops
createHttpApp({ trustProxy: (addr, hop) => hop === 0 })   // predicate; hop 0 = socket peer
createHttpApp({ trustProxy: 1, proxyHeaders: 'forwarded' }) // RFC 7239 instead of X-Forwarded-*
```

| # | Rule |
|---|---|
| 1 | Default `false`: forwarding headers ignored; IP = socket peer, protocol = socket TLS, host = `Host`. |
| 2 | Client = right-most hop that is NOT trusted, walking from the socket (hop 0) through `X-Forwarded-For` / `Forwarded: for=` right-to-left. Client-written entries are never reached. An entry a trusted hop wrote that is empty/malformed/not an address (or a `Forwarded` element without `for=`) → client UNKNOWN `''` — never the proxy's own address. |
| 3 | `trustProxy: true` throws at startup (would let clients pick their IP) — use the hop count. Invalid IP/CIDR and `hops` < 1 throw too. Empty list = trust nothing. |
| 4 | `{ addresses, hops }`: hop `i` trusted only if `i < hops` AND its address is in the list. Use it when clients can sit INSIDE the trusted range (same network): a bare list would follow such a client's own `X-Forwarded-For` entries. |
| 5 | A hop count is right only if EVERY request passes that many proxies; with a higher number, or an open way around the proxy, the client chooses its own address. |
| 6 | Addresses are normalised: `::ffff:10.0.0.5` → `10.0.0.5` in lists, predicates and `getIp()`. A throwing predicate trusts nobody (`getIp()` = `''`, logged once). |
| 7 | No forwarding header from a trusted peer → the PEER is the client (internal call). All hops trusted → the left-most entry. `for=unknown` / `for=_x` → that text. A malformed entry of your own proxy makes the client `''` and is warned once: decide what a rate limiter does with `''`. |
| 8 | A proxy copying the raw client `Host` into `Forwarded: host="…"` must escape it (or omit `host`) — else the client can inject an element. |
| 9 | `host()` is client-chosen (malformed → `''`): compare with your own hosts before building links or redirects. |
| 10 | Only ONE header family is read (`proxyHeaders`, default `'x-forwarded'`). |
| 11 | `'x-forwarded'`: `X-Forwarded-Proto`/`-Host` = right-most entry, only if hop 0 is trusted (edge sets, inner proxies pass through). `'forwarded'`: outermost trusted `proto=`/`host=` wins. Invalid values ignored. |
| 12 | CDN → load balancer → app: `trustProxy: 2`, or a predicate that checks hop 0 against your network and hop 1 against the CDN's published ranges. Lock the load balancer to the CDN at the network level — otherwise clients skip the CDN and forge the header. There is no option for a CDN's own address header (`CF-Connecting-IP`, `True-Client-IP`): anybody who gets around the CDN can send it. |
| 13 | `app.fetch()`/`request()` inside a request inherit the caller's resolved ip/protocol/host. With NO caller: `getIp()` = `''`, protocol/host from the URL, list/predicate trust nobody; pass `app.fetch(req, { remoteAddress, encrypted })` on Bun/Deno. A hop count still trusts whatever sits in front. |
| 14 | Outside a request: `resolveForwarded(req, compileTrustProxy(opt), proxyHeaders, onIssue?)` → `{ ip, protocol, host }`. |
| 15 | `getIpList()` is raw and forgeable — never use it for decisions. Call `getIp()` without arguments. |

---

## Rules & Gotchas

- `rawBody()` returns `Promise<Buffer>` — `await` it. Consumed+cached: second call returns same buffer.
- `rawBody()` decompresses gzip/deflate/brotli automatically; limits enforced.
- `onLateBody(check)`: for guards. A client can hold its body back for minutes; `check` runs when a body still on its way is in, before `rawBody()`/`parseBody()` hand it out; a throw fails the read. Not for streams (`bodyStream`, `file`, `parts`), not when the body is in already.
- `bodyStream(opts)`: `maxSize` (default `maxInflated`, counts sent AND inflated bytes; `maxCompressed`/`maxRatio` don't apply), `readTimeoutMs` = no bytes from the client (a slow consumer doesn't count). `413`/`415` known from headers throw at the call, later `413`/`408`/`400` fail the stream with the same `HttpError`; the client still gets the answer. ONCE only: 2nd `bodyStream()` / `rawBody()` after it throws; after `rawBody()` it streams the buffer. Files/forms → `useBody().file()` / `parts()` ([http-body.md](http-body.md)).
- A child `EventContext` reads the PARENT's body through `rawBody()` unless seeded: `seedRawBody(childCtx, bytes)` (`@wooksjs/event-http`), or `seedBody()` from `@wooksjs/http-body` for a parsed value ([http-body.md](http-body.md)).
