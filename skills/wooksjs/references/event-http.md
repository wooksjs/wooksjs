# @wooksjs/event-http — Core & Routing

For request composables, see [http-request.md](http-request.md). For response API, errors, testing, see [http-response.md](http-response.md).

## Contents

- [App Setup](#app-setup) — `createHttpApp`, `TWooksHttpOptions`
- [Route Registration](#route-registration) — HTTP verbs, `on`, `all`, `upgrade`, `ws`
- [Server Lifecycle](#server-lifecycle) — `listen`, `close`, `attachServer`, `getServerCb`
- [Programmatic Invocation](#programmatic-invocation-fetch--request) — `fetch`, `request`, SSR header forwarding, `withHttpContext`
- [Routing](#routing) — pattern syntax pointer
- [Auto-Status Inference](#auto-status-inference) — method × body → status
- [Handler Chains](#handler-chains)
- [Default and Security Headers](#default-and-security-headers) — `securityHeaders()`
- [CORS](#cors) — preflight, several origins
- [Inside Express, Fastify, h3](#inside-express-fastify-h3)
- [Patterns](#patterns) — auth guard, resolve context once
- [Rules & Gotchas](#rules--gotchas)

## App Setup

### `createHttpApp(opts?, wooks?): WooksHttp`

Second argument `wooks?: Wooks | WooksAdapterBase` is the router: `new Wooks()` for a router of its own, another app to share its router. Without it all apps in the process share one ([router.md](router.md#rules--gotchas) rule 13).

```ts
import { createHttpApp } from '@wooksjs/event-http'

const app = createHttpApp()
app.get('/hello', () => 'Hello World!')
app.listen(3000)
```

**Options (`TWooksHttpOptions`):**

| Option           | Type                                 | Description                                                      |
| ---------------- | ------------------------------------ | ---------------------------------------------------------------- |
| `logger`         | `TConsoleBase`                       | Logger. Reaches `useLogger()` only when this app creates the shared router; otherwise `new Wooks({ logger })` |
| `onNotFound`     | `TWooksHandler`                      | Handler when no route matches (default: 404 HttpError). A returned value goes out with 200: throw `HttpError(404)` or set the status |
| `router`         | router options                       | Only for the first app on the shared router; ignored without a message when a `Wooks` is passed — [router.md](router.md#configuration) |
| `requestLimits`  | `Omit<TRequestLimits, 'perRequest'>` | Default body size/timeout limits for all requests                |
| `responseClass`  | `typeof WooksHttpResponse`           | Custom response subclass (default: `WooksHttpResponse`)          |
| `defaultHeaders` | `Record<string, string \| string[]>` | Default headers applied to every response (e.g. securityHeaders); read once at app creation |
| `forwardHeaders` | `string[] \| false`                  | Request headers that in-process `app.fetch()` / `request()` calls take over from the calling request; `false` disables. REPLACES the defaults — spread `DEFAULT_FORWARD_HEADERS` to extend |
| `compression`    | `boolean \| THttpCompressionOptions` | Opt-in brotli/gzip response compression (default off) — see [http-response.md](http-response.md#response-compression) |
| `trustProxy`     | `false \| number \| string \| string[] \| { addresses, hops } \| (addr, hop) => boolean` (string = comma list) | Proxies to trust for `getIp()`/`protocol()`/`host()` (default `false`) — see [http-request.md](http-request.md#proxy-trust) |
| `proxyHeaders`   | `'x-forwarded' \| 'forwarded'`       | Forwarding header family the trusted proxies write (default `'x-forwarded'`) |
| `transformErrorBody` | `(body, error, ctx) => body`      | Maps every rendered error body (translation, field stripping) — see [http-response.md](http-response.md#httperror-and-error-rendering) |
| `exposeErrors` | `boolean` (default `false`) | Sends the text of unexpected errors (not `HttpError`) to the client instead of `Internal Server Error` |
| `resolveLocale`  | `() => string \| undefined`          | Lazy per-request locale policy behind `useLocale().get()` — see [http-request.md](http-request.md#useacceptlanguagectx) |

---

## Route Registration

```ts
app.get(path, handler)
app.post(path, handler)
app.put(path, handler)
app.patch(path, handler)
app.delete(path, handler)
app.head(path, handler)
app.options(path, handler)
app.all(path, handler)                    // any HTTP method, HEAD and OPTIONS too
app.on(method, path, handler)             // generic method
app.upgrade(path, handler)                // UPGRADE method (custom routing of WebSocket upgrade)
app.ws(handler: WooksUpgradeHandler)      // register a WS upgrade handler (fallback when no UPGRADE route matches)
```

Handlers are plain functions. Return value becomes the response body. A `GET` route answers neither `HEAD` nor `OPTIONS` (404): register them yourself, see [CORS](#cors).

`useRouteParams` and `useLogger` are re-exported from `@wooksjs/event-core`. See [event-core.md](event-core.md) for details.

---

## Server Lifecycle

```ts
// Start
await app.listen(3000)
await app.listen(3000, '0.0.0.0')

// Use with a server of your own (node:http, node:https, node:http2)
import { createServer } from 'node:http'
const server = createServer(app.getServerCb())
server.on('upgrade', app.getUpgradeCb()) // only with WebSockets, after createWsApp(app)
server.listen(3000)
app.attachServer(server) // required if you want app.close() to work

// Stop: an open WebSocket keeps the server running, so close them first
ws.close()
await app.close() // resolves when the running requests are answered
```

`getServerCb(onNoMatch?)` returns a `(req, res) => void` callback. Pass `onNoMatch(req, res)` to delegate unmatched routes (mount Wooks as middleware ahead of another handler) instead of emitting the default 404.

`onNoMatch` contract: the request is routed **first**; an unmatched request goes to `onNoMatch(req, res)` before and outside any event context — no response wrapper, `current()` throws / `tryGetCurrent()` is `undefined`, no composables, no `ContextInjector` span or hook, `onNotFound` skipped. `app.fetch()` from inside `onNoMatch` forwards no identity headers (no caller context) — use `withHttpContext(req, res, fn)` for that. **Catch errors in `onNoMatch`**: nobody answers them, and an unhandled rejection stops the process. With Vite in development: create it with `{ server: { middlewareMode: true } }`, pass `(req, res) => vite.middlewares(req, res)`, and call `await vite.close()` on shutdown too. To render pages yourself, add `appType: 'custom'` and render in the `next` callback.

---

## Programmatic Invocation (fetch / request)

Call the app in-process without a socket — for SSR, tests, or composing apps. Returns a Web `Response`, or `null` when no route matches (so a caller can fall through). The route is matched first: on a miss no event context is created and the `Request` body is left unread.

```ts
const res = await app.fetch(new Request('http://local/api/users', { method: 'POST', body }))
// or the convenience overload:
const res = await app.request('/api/users', { method: 'POST' }) // string | URL | Request
if (res === null) { /* no route matched — fall through */ }
```

- `fetch(request: Request): Promise<Response | null>`
- `request(input: string | URL | Request, init?: RequestInit): Promise<Response | null>` — sugar that builds the `Request` then calls `fetch`.
- `fetch(request, { remoteAddress?, encrypted? })` — on Bun / Deno pass the peer, else `getIp()` is `''`. The body is read into memory before the handler runs; WebSockets do not go through `fetch()`.
- **`json()` gives the handler's own object, not a copy**: a `Date` stays a `Date`, `toJSON()` is not applied, and changing it changes the original. `JSON.parse(await res.text())` gives what a real client gets (use it in tests).
- An answer that cannot be sent (`BigInt`, invalid header value) makes the call reject; over a socket it is a 500. Redirects are not followed.
- Client (`getIp()`, `protocol()`, `host()`) and locale come from the calling request; route params, body, status and headers are the inner request's own.
- Headers in `forwardHeaders` (default: `authorization`, `cookie`, `accept-language`, `x-forwarded-for`, `x-request-id`) propagate from the calling HTTP context; `Set-Cookie` from the inner response propagates back out.
- The `forwardHeaders` option REPLACES the default list. To extend: `forwardHeaders: [...DEFAULT_FORWARD_HEADERS, 'x-extra']` (`DEFAULT_FORWARD_HEADERS` is a frozen exported constant).

### `withHttpContext(req, res, fn)` — request context without dispatch

Runs `fn` inside an HTTP event context seeded from a real `(req, res)` pair, without route dispatch. For SSR render sites (e.g. Vite middleware) where the render doesn't go through Wooks routing but nested `fetch()` calls must inherit the viewer's identity.

```ts
try {
  const { result: html, response } = await app.withHttpContext(req, res, () => render(req.url!))
  for (const cookie of response.getSetCookieStrings()) res.appendHeader('set-cookie', cookie)
  res.setHeader('content-type', 'text/html; charset=utf-8')
  res.end(html)
} catch (error) {
  console.error(error)
  res.writeHead(500).end('Something went wrong')
}
```

| # | Invariant |
| - | --------- |
| 1 | Request composables (`useRequest`, `useHeaders`, `useCookies`, `useAuthorization`) read the seeded request; `useRouteParams()` is empty — no route matched |
| 2 | Nested `fetch()`/`request()` inside `fn` see this context as caller → `forwardHeaders` + parent `Set-Cookie` propagation apply |
| 3 | Never writes to `res` — wrapper is capture-mode, a stray `response.send()` inside `fn` can't touch the socket; caller owns the wire |
| 4 | Awaits `fn` before returning — cookies from nested fetches are complete on the returned wrapper |
| 5 | **Default and security headers are not on the page** unless you copy them: `response.headers()` has them |
| 6 | Drain buffered cookies via `response.getSetCookieStrings()` ([http-response.md](http-response.md#cookies-outgoing)) and apply them to `res` yourself |

---

## Routing

Built on `@prostojs/router`. See [router.md](router.md) for full pattern syntax (parametric,
wildcards, regex constraints, optional params, path builders, config options).

---

## Auto-Status Inference

When no explicit status is set, inferred from HTTP method and response body:

| Method              | With body   | Without body   |
| ------------------- | ----------- | -------------- |
| POST                | 201 Created | 204 No Content |
| GET/PUT/PATCH/DELETE/other | 200 OK | 204 No Content |

Exported as `DEFAULT_HTTP_STATUS` (method → status with a body) and `getDefaultHttpStatus(method, hasBody)` — reuse them (e.g. for OpenAPI) instead of copying the table. Set `202` explicitly for queued work.

---

## Handler Chains

Register the same method+path again to append a handler. It is a **fallback** chain, not middleware: the next handler runs only when the one before **throws**.

```ts
app.get('/prices', () => { throw new HttpError(503, 'Cache is empty') })
app.get('/prices', () => loadPrices()) // this is the answer
```

- **Never protect a route this way**: a first handler that throws `401` hands the request to the second one. Check the login inside the handler that does the work ([guard](#auth-guard-composable)).
- If all throw, the last error is sent. A *returned* `HttpError` ends the chain.
- Status, headers and cookies that a failed handler has set stay in the answer; only its body is dropped.

Build a chain inside ONE app. Two apps on the global router registering the same route also land in one chain (the first app answers) and warn — [router.md](router.md#rules--gotchas) rule 13.

---

## Default and Security Headers

Apply default headers to every response:

```ts
import { createHttpApp, securityHeaders } from '@wooksjs/event-http'
const app = createHttpApp({ defaultHeaders: securityHeaders() })
```

`securityHeaders(opts?)` default values:

| Header                         | Default                                                                           |
| ------------------------------ | --------------------------------------------------------------------------------- |
| `content-security-policy`      | `default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'` |
| `cross-origin-opener-policy`   | `same-origin`                                                                     |
| `cross-origin-resource-policy` | `same-origin`                                                                     |
| `referrer-policy`              | `no-referrer`                                                                     |
| `x-content-type-options`       | `nosniff`                                                                         |
| `x-frame-options`              | `SAMEORIGIN`                                                                      |

Each option accepts `string` (override) or `false` (disable). `strictTransportSecurity` is opt-in only.

```ts
securityHeaders({
  contentSecurityPolicy: false,
  referrerPolicy: 'strict-origin-when-cross-origin',
  strictTransportSecurity: 'max-age=31536000; includeSubDomains',
})
```

Per-endpoint override: `response.setHeaders(securityHeaders({ ... }))`. Set `strictTransportSecurity` only when every part of the site has HTTPS. Not sent with a response written through `getRawRes()`.

---

## CORS

`enableCors(origin = '*')` sets `Access-Control-Allow-Origin` and nothing else. The preflight (`OPTIONS`, sent before JSON bodies or an `Authorization` header) needs a route:

```ts
const allowed = new Set(['https://shop.example.com', 'https://admin.example.com'])

function cors() { // call it in the handlers too
  const { origin } = useHeaders()
  const response = useResponse().vary('Origin')
  if (origin && allowed.has(origin)) {
    response.enableCors(origin).setHeader('access-control-allow-credentials', 'true') // only for cookies
  }
  return response
}

app.options('/*?', () => {
  cors().setHeaders({
    'access-control-allow-methods': 'GET, POST',
    'access-control-allow-headers': 'content-type, authorization',
  })
})
```

- One fixed origin: put `'access-control-allow-origin'` into `defaultHeaders`; then the page can read error answers too.
- Never echo every `Origin` together with `Access-Control-Allow-Credentials`: any site could read the data of logged-in users.

---

## Inside Express, Fastify, h3

`new WooksExpress(app, opts?, wooks?)` (`@wooksjs/express-adapter`), `new WooksFastify(…)` (`@wooksjs/fastify-adapter`), `new WooksH3(…)` (`@wooksjs/h3-adapter`, h3 2 on Node.js) are HTTP apps with all options above. Requests without a Wooks route go on to the framework.

- `raise404: true` or `onNotFound` makes Wooks answer the 404 itself.
- Settings of the framework (trust proxy, body limits, error handlers) do not apply to Wooks routes: set them on the adapter.
- Headers set by earlier middleware are kept; Wooks replaces one of the same name, except `Set-Cookie` and `Vary`.
- Express: create `WooksExpress` **before** `express.json()`, else `useBody()` finds an empty body.
- `await wooks.listen(3000)` starts the framework's server and wires WebSockets.
- https://wooks.moost.org/webapp/integrations/

---

## Patterns

### Auth Guard Composable

```ts
app.post('/admin/action', async () => {
  const { is, credentials } = useAuthorization()
  const user = is('bearer') ? await verifyToken(credentials()!) : undefined
  if (!user) throw new HttpError(401, 'Log in first')
  if (!user.isAdmin) throw new HttpError(403, 'Admins only')

  // Body is never parsed if auth fails (lazy evaluation)
  const { parseBody } = useBody() // from @wooksjs/http-body
  return parseBody()
})
```

Shared by many handlers: put the lookup into a module-level `cached()` slot and call `await requireUser()` first in each handler; one that forgets it is open to everybody. `basicCredentials()` only decodes the header: compare the password yourself.

### Performance: Resolve Context Once

When calling multiple composables in a hot path, resolve the context once:

```ts
import { current } from '@wooksjs/event-core'

app.get('/hot-path', () => {
  const ctx = current()
  const { method } = useRequest(ctx)
  const { getCookie } = useCookies(ctx)
  const { params } = useUrlParams(ctx)
  // 1 ALS lookup instead of 3
})
```

---

## Rules & Gotchas

- Handlers receive no arguments. All data comes from composables. Composables are lazy — call them only when you need the data.
- Return value becomes the body; framework handles serialization and auto-status. Throw `HttpError` for error responses — do not manually set error status/body.
- `listen()` returns a Promise — `await` it; it rejects when the port is taken.
- `getServerCb()` does not attach the server. Call `attachServer(server)` separately if you want `close()` to work.
- `getServerCb()` does not wire WebSocket upgrades — attach `getUpgradeCb()` to the server's `upgrade` event yourself (`listen()` does this only for the internally created server). `app.hasUpgradeHandler(): boolean` — whether a handler was registered with `app.ws()`.
- Pass `ctx` explicitly when calling multiple composables — saves ALS lookups.
- `forwardHeaders: ['x-my-header']` REPLACES the default forward list — `authorization`/`cookie` stop forwarding. Spread `DEFAULT_FORWARD_HEADERS` to extend it.
- `withHttpContext()` never sends the response — drain cookies via `getSetCookieStrings()` and write to `res` yourself, before the body.
