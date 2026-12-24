# Request Composables

Composables for reading incoming HTTP request data: headers, query parameters, cookies, authorization, client IP, body size limits.

[[toc]]

## Raw Request Instance

To get a reference to the raw request instance, you can use the `useRequest` composable function.
However, in most cases, you won't need to directly access the raw request instance unless
you're developing a new feature or require low-level control over the request.

```js
import { useRequest } from '@wooksjs/event-http'

app.get('/test', () => {
    const { raw } = useRequest()
    // Access the raw request instance if needed
})
```

## URI Parameters

URI parameters are automatically parsed by the router
and are covered in the [Retrieving URI Parameters section](../routing.md#retrieving-uri-params).

## Query Parameters

The `useUrlParams` composable provides three functions for working with query parameters:

-   `params()` — returns an instance of `WooksURLSearchParams`, which extends the standard `URLSearchParams` with a `toJson` method that returns a **JSON** object of the query parameters.
-   `toJson()` — is a shortcut for `params().toJson()`, returning the query parameters as a **JSON** object.
-   `raw()` — returns the raw search parameter string, such as `?param1=value&...`.

```js
import { useUrlParams } from '@wooksjs/event-http'

app.get('hello', () => {
    const { params, toJson, raw } =
        useUrlParams()

    // curl http://localhost:3000/hello?name=World
    console.log(toJson()) // { name: 'World' }
    console.log(raw()) // ?name=World

    return `Hello ${params().get('name')}!`
})
```

Example usage with cURL:

```bash
curl http://localhost:3000/hello?name=World
# Hello World!
```

### Arrays and safe `toJson()` conversion

`params()` returns a `WooksURLSearchParams` — a subclass of the standard `URLSearchParams` whose only addition is a typed `toJson<T>()` method. The standard accessors (`get`, `getAll`, `has`, `entries`, …) work exactly as in Node's `URLSearchParams`.

`toJson()` follows a few rules that protect against malformed or hostile query strings:

-   **Arrays use a trailing `[]`.** A key ending in `[]` collects all its values into a `string[]`, and the `[]` is kept in the resulting key. So `?tags[]=a&tags[]=b` becomes `{ 'tags[]': ['a', 'b'] }`.
-   **Repeated plain keys throw.** A non-`[]` key that appears more than once raises `HttpError(400)` (`Duplicate key`). Use the `[]` form when you expect multiple values; if you need the raw repeated values without the array convention, read them with `params().getAll('key')` instead of `toJson()`.

`toJson()` also rejects the prototype-pollution keys `__proto__`, `constructor`, and `prototype` with `HttpError(400)`, and builds a null-prototype object.

```js
// ?status=open&tags[]=urgent&tags[]=api
const query = useUrlParams().toJson()
// { status: 'open', 'tags[]': ['urgent', 'api'] }
```

## Method and Headers

The `useRequest` composable provides additional shortcuts for accessing useful data related to the request, such as the URL, method, headers, and the raw request body.

```js
import { useRequest } from '@wooksjs/event-http'

app.get('/test', async () => {
    const {
        url, // Request URL (string)
        method, // Request method (string)
        headers, // Request headers (object)
        rawBody, // Request body (() => Promise<Buffer>)
        bodyStream, // Request body as a stream ((opts?) => Readable)
        reqId, // Per-event UUID (() => string)
        isCompressed, // Whether the body is gzip/deflate/br compressed (() => boolean)
    } = useRequest()

    const body = await rawBody() // Body as a Buffer
})

```

`reqId()` returns a stable per-event UUID — the same value as `useEventId().getId()` from `@wooksjs/event-core`.

`useHeaders()` is a shortcut that returns the request headers record directly (`IncomingHttpHeaders`, lowercased names) — equivalent to `useRequest().headers`:

```js
import { useHeaders } from '@wooksjs/event-http'

app.get('/test', () => {
    const { 'content-type': contentType } = useHeaders()
})
```

## Client IP, protocol and host

`useRequest()` resolves who the client is, through the app's [proxy trust](../proxy-trust.md) setting:

```js
import { useRequest } from '@wooksjs/event-http'

app.get('/test', () => {
    const { getIp, protocol, host, getIpList } = useRequest()

    getIp()    // client address — the socket peer unless trustProxy is configured
    protocol() // 'https' | 'http' as the client used it
    host()     // the host (with port) the client asked for

    getIpList()
    // raw, unvalidated (client-forgeable):
    // { remoteIp: '…', forwarded: ['…'] } — socket peer and every X-Forwarded-For entry
})
```

By default no proxy is trusted: forwarding headers are ignored, so `getIp()` is the socket's address and `protocol()`/`host()` come from the socket and the `Host` header. Behind a reverse proxy, set `trustProxy` on the app — see [Behind a Proxy](../proxy-trust.md).

::: warning Deprecated
`getIp({ trustProxy })` still works for one minor version, with either value, and logs a warning once. `{ trustProxy: true }` trusts exactly **one** proxy hop of a known socket peer (the right-most `X-Forwarded-For` entry), not the left-most one, which any client can forge. With no known peer (a programmatic `fetch()` without one) it returns `''`. `{ trustProxy: false }` returns the socket peer, with an IPv4-mapped address turned into plain IPv4 like `getIp()` does. Configure `createHttpApp({ trustProxy: 1 })` and call `getIp()` instead.
:::

## Cookies

Cookies are not automatically parsed unless requested. The `useCookies` composable function provides a cookie getter and access to the raw cookies string.

```js
import { useCookies } from '@wooksjs/event-http'

app.get('/test', async () => {
    const {
        raw, // Raw "cookie" from headers (string | undefined)
        getCookie, // Cookie getter ((name) => string | null)
    } = useCookies()

    console.log(getCookie('session'))
    // Prints the value of the cookie with the name "session"
})
```

Cookie names are case-sensitive: `getCookie('session')` does not find a cookie named `Session`.

## Authorization

The `useAuthorization` function provides helpers for working with authorization headers:

```js
import { useAuthorization } from '@wooksjs/event-http'

app.get('/test', async () => {
    const {
        authorization, // The raw value of the "authorization" header (string | undefined)
        type, // The authentication type (Bearer/Basic) (() => string | null)
        credentials, // The credentials that follow the auth type (() => string | null)
        is, // Checks auth type: is('basic'), is('bearer'), etc. ((type) => boolean)
        basicCredentials, // Parsed basic auth credentials (() => { username, password } | null)
    } = useAuthorization()

    if (is('basic')) {
        const { username, password } = basicCredentials()
        console.log({ username, password })
    } else if (is('bearer')) {
        const token = credentials()
        console.log({ token })
    } else {
        // Unknown or empty authorization header
    }
})
```

`basicCredentials()` decodes the credentials as UTF-8 and splits them at the first colon, so a password may contain colons.

Note: `authorization` is a plain string value. All other properties are lazy functions — they compute on first call and cache the result. The `is()` argument is typed as `KnownAuthType` (`'basic' | 'bearer'`), but any other string is also accepted.

## Accept Header

The `useAccept` composable checks the request's `Accept` header for MIME type support:

```js
import { useAccept } from '@wooksjs/event-http'

app.get('/test', () => {
    const { accept, has } = useAccept()

    // Use short names for common types
    if (has('json')) {
        return { data: 'json response' }
    } else if (has('html')) {
        return '<p>html response</p>'
    }

    // Or full MIME types for anything else
    if (has('image/webp')) {
        // ...
    }
})
```

Short names: `'json'` (application/json), `'html'` (text/html), `'xml'` (application/xml), `'text'` (text/plain) — typed as `KnownAcceptType`. Full MIME strings are also accepted.

The `accept` property returns the raw `Accept` header value.

## Streaming the Body

`bodyStream()` gives the request body as a Node `Readable` instead of a `Buffer`, for uploads too large to keep in memory:

```ts
import { createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { useRequest } from '@wooksjs/event-http'

app.post('/backup', async () => {
    const { bodyStream } = useRequest()
    await pipeline(bodyStream({ maxSize: 500 * 1024 * 1024 }), createWriteStream('/var/backups/upload.bin'))
    return 'ok'
})
```

-   The client is read only as fast as you consume the stream. `gzip`, `deflate` and `br` bodies are decompressed on the way.
-   `maxSize` (default: the `maxInflated` limit) counts the bytes as sent and as decompressed; `maxCompressed` and `maxRatio` do not apply.
-   `readTimeoutMs` (default: the limit of that name) is the time without bytes from the client. The time you take does not count. For the request as a whole, Node's own `server.requestTimeout` applies: see [long uploads](/webapp/body#limits).
-   Refusals are the ones of `rawBody()` (`413`, `408`, `415`, `400`): thrown by the call when the headers already tell, otherwise the stream fails with the `HttpError`. The client gets the answer although it is still sending.
-   A body is streamed once: a second `bodyStream()`, or `rawBody()` after it, throws. After `rawBody()`, `bodyStream()` streams the bytes in memory.

For uploaded files and forms, use [`useBody().file()` and `parts()`](/webapp/body#file-uploads).

## Body Size Limits

Request body reading is protected by configurable limits:

| Limit | Default | Description |
|-------|---------|-------------|
| `maxCompressed` | 1 MB | Max compressed body size in bytes |
| `maxInflated` | 10 MB | Max decompressed body size in bytes |
| `maxRatio` | 100 | Max compression ratio (zip-bomb protection) |
| `readTimeoutMs` | 10 000 ms | Body read timeout (`0` or `Infinity` disables the timeout) |

The default values are exported as `DEFAULT_LIMITS` from `@wooksjs/event-http`.

`rawBody()` transparently decompresses `gzip`, `deflate`, and `br` request bodies (up to two stacked encodings) and always resolves to the decompressed `Buffer`, cached across calls — that is why the `maxInflated` and `maxRatio` limits exist.

### App-level configuration

```js
import { createHttpApp } from '@wooksjs/event-http'

const app = createHttpApp({
    requestLimits: {
        maxCompressed: 50 * 1024 * 1024,  // 50 MB
        maxInflated: 100 * 1024 * 1024,   // 100 MB
        maxRatio: 200,
        readTimeoutMs: 30_000,
    },
})
```

### Per-request overrides

Override limits inside a handler before reading the body:

```js
import { useRequest } from '@wooksjs/event-http'

app.post('/upload', async () => {
    const {
        setMaxCompressed,
        setMaxInflated,
        setMaxRatio,
        setReadTimeoutMs,
        rawBody,
    } = useRequest()

    // Raise limits for this route only
    setMaxCompressed(50 * 1024 * 1024)  // 50 MB
    setMaxInflated(100 * 1024 * 1024)   // 100 MB

    const body = await rawBody()
    return { size: body.length }
})
```

Per-request setters use copy-on-write — they do not mutate the app-level configuration. Each setter has a matching getter (`getMaxCompressed()`, `getMaxInflated()`, `getMaxRatio()`, `getReadTimeoutMs()`) returning the currently effective value.

### What happens on violation

When a limit is violated, `rawBody()` throws an `HttpError` that the framework renders automatically as an error response:

| Condition | Error |
|-----------|-------|
| Body exceeds `maxCompressed` (or `maxInflated` when uncompressed) | `413` Payload Too Large |
| Decompressed body exceeds `maxInflated` | `413` Inflated body too large |
| Compression ratio exceeds `maxRatio` | `413` Compression ratio too high |
| Unsupported `Content-Encoding` | `415` Unsupported Content-Encoding |
| More than two stacked `Content-Encoding`s | `415` Too many Content-Encodings |
| Body does not decompress | `400` Malformed compressed body |
| No data received for `readTimeoutMs` (the timer resets on every received chunk) | `408` Request body timeout |

The error reaches the client even while it is still sending: the rest of the body is discarded, and a client that has not finished 5 seconds after the answer is disconnected.

The same limits and decompression apply to a body passed to the programmatic [`app.fetch()`](../fetch.md) (there is no read timeout there: the body is already in memory).

## Body Parser

The implementation of the body parser is isolated into a separate package
called `@wooksjs/http-body`. For more details on using the body parser, refer to the [Body Parser section](../body.md).

To give a child event context its own body instead of reading the parent request's, see [Seeding a Body in a Child Context](../body.md#seeding-a-body-in-a-child-context) (`seedRawBody()` / `seedBody()`).
