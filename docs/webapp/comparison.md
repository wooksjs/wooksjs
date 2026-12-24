# Comparison with Other HTTP Frameworks

A concrete look at how Wooks HTTP differs from Express, Fastify, and h3. Wooks and h3 share similar philosophy — on-demand parsing, return-value responses. The core difference is the path each took: h3 threads an `event` object; Wooks uses `AsyncLocalStorage` and provides context primitives that make lazy computation with caching the default by design.

## Request Lifecycle

**Express / Fastify:** Middleware and hooks run before your handler, in the order you register them. A body parser mounted for the whole app parses the body of every request it matches, whether the handler needs it or not; mounted on a route after the auth check, it runs only for the requests that pass.

**h3:** Philosophically close to Wooks — on-demand parsing, return values as responses. `readBody(event)` reads the stream when you call it, not before. The difference is in the wiring: h3 threads an `event` object through every call. (h3 v2 added a `next()`-based middleware system, but the on-demand philosophy remains.)

**Wooks:** Same on-demand philosophy, different mechanism. Context lives in `AsyncLocalStorage` — composables need no arguments. And the context primitives (`cached`, `cachedBy`, `defineWook`) make lazy-with-caching the default: `useBody().parseBody()` parses once, caches for the event lifetime, returns the cached result on repeat calls — all by design, not by manual memoization.

```ts
// Express with a parser for the whole app: the body is parsed before the handler
app.use(express.json())
app.post('/users', (req, res) => {
  if (!req.headers.authorization) return res.status(401).end()
  // req.body was parsed anyway
})

// Wooks: nothing happens until you ask
app.post('/users', () => {
  const { authorization } = useHeaders()
  if (!authorization) throw new HttpError(401)
  // body is never touched
  const { parseBody } = useBody()
  return parseBody() // parsed only now
})
```

## Routing

All four frameworks support parametric routes. The differences are in edge cases and performance.

**Express:** Linear scan — checks routes in registration order. No indexing, no caching. Slows down with large route tables.

**Fastify (find-my-way):** Radix-tree based. Fast for static routes, handles parameters well. Some quirks with URI encoding/decoding in edge cases.

**h3 (rou3):** Fast for static lookups. Supports regex constraints on parameters (`:id(\\d+)`), one wildcard per path, and no regex constraints on wildcards.

**Wooks ([@prostojs/router](https://github.com/prostojs/router)):** Categorizes routes into statics, parameters, and wildcards with indexing and caching. Notable capabilities:

- Multiple wildcards in one path: `/static/*/assets/*`
- Regex constraints on parameters: `/api/time/:hours(\\d{2})h:minutes(\\d{2})m`
- Regex constraints on wildcards: `/static/*(\\d+)`
- On-the-fly generated parsers — parameter extraction in a single function call

### Router Performance

In a [pure router benchmark](https://github.com/prostojs/router-benchmark) at 22 routes (ops/ms, higher is better; indicative estimate, single round on a laptop, Node.js 26.14, 2026-12-06):

| Route type | @prostojs/router | rou3 (compiled) | rou3 | Hono RegExpRouter | find-my-way | Express |
|---|---:|---:|---:|---:|---:|---:|
| Short routes | 40,509 | **124,591** | 58,559 | 51,900 | 35,096 | 2,427 |
| Long routes | 8,993 | **39,850** | 6,592 | 8,867 | 10,625 | 1,129 |
| Mixed routes | 27,386 | **58,348** | 31,590 | 47,972 | 27,730 | 2,112 |

rou3's compiled mode (`compileRouter()`) is the fastest on every route shape. `@prostojs/router` is mid-pack: ahead of find-my-way on short routes, behind it on long (deep, parametric) routes and level with it on mixed routes. As route tables grow to 200 routes, find-my-way loses the least throughput overall and Hono's router the most — see the [scaling results](/benchmarks/router#scaling).

### HTTP Framework Throughput

In a [full HTTP lifecycle benchmark](https://github.com/prostojs/router-benchmark) with 22 routes, authentication, cookies, and body parsing (traffic-mix req/s = weighted harmonic mean over 20 tests; indicative estimate on a laptop, median of 3 rounds, Node.js 26.14, 2026-12-06):

| Framework | Traffic-mix req/s | Relative |
|---|---:|---|
| **Fastify** | **131,034** | **fastest** |
| Wooks | 128,172 | 1.02x slower |
| Hono | 107,889 | 1.21x slower |
| h3 | 96,037 | 1.36x slower |
| Express | 66,498 | 1.97x slower |

Wooks has the highest throughput on all three cookie-authenticated GET routes (the largest share of browser traffic), 7–11% ahead of Fastify, helped by lazy cookie parsing. Fastify is ahead on the other tests except the large (~25 KB) JSON body, where all five frameworks are within 8% of each other; overall Fastify is 2% ahead of Wooks. Wooks is behind Fastify and Hono on auth failures and 404s. Every framework in the benchmark checks auth before parsing the body, so none of them parses the body of an unauthorized request.

See the full benchmark analysis with charts: [Router benchmarks](/benchmarks/router) and [HTTP framework benchmarks](/benchmarks/wooks-http).

## Context Passing

**Express / Fastify:** Attach data to `req`. Custom properties (`req.user`, `req.parsedBody`) have no type definitions unless you extend the interface. Every function that needs context receives `(req, res)`.

**h3:** Replaces `req`/`res` with a single `event` object — cleaner, but still threaded explicitly: `readBody(event)`, `getQuery(event)`, `getCookie(event)`. Every utility takes `event` as its first argument, which means every helper function you extract must accept and forward it.

**Wooks:** `AsyncLocalStorage` eliminates the threading entirely. Composables take no arguments — they resolve context from the current async scope:

```ts
// h3
export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const query = getQuery(event)
  const cookie = getCookie(event, 'session')
})

// Wooks
app.post('/endpoint', async () => {
  const body = await useBody().parseBody()
  const query = useUrlParams()
  const cookie = useCookies().getCookie('session')
})
```

No `event` threading. Composables work at any depth in the call stack — inside utility functions, inside library code, inside `async` helpers — without passing anything.

## Response Control

**Express:** `res.status(200).json(data)` — imperative calls on the response object, which you must receive as a parameter.

**Fastify:** `reply.code(200).send(data)` — similar pattern, similar coupling.

**h3:** Return values become the response — same idea as Wooks. `setResponseStatus(event, 200)` for explicit control. Still requires `event` threading.

**Wooks:** Return values become the response too. For explicit control, `useResponse()` returns an `HttpResponse` with chainable methods — no arguments needed:

```ts
app.get('/data', () => {
  useResponse()
    .setStatus(200)
    .setHeader('x-custom', 'value')
    .setCookie('session', 'abc', { httpOnly: true })
    .setCacheControl({ public: true, maxAge: 3600 })

  return { data: 'hello' }
})
```

All response methods live on one chainable object — `useResponse()` is the single entry point for status, headers, cookies, and cache control.

## Summary

| | Express | Fastify | h3 | Wooks |
|---|---------|---------|-----|-------|
| Body parsing | Middleware, before the handler | Built in, before the handler | `readBody(event)` (on demand) | `useBody().parseBody()` (on demand, cached) |
| Context passing | `req` / `res` params | `request` / `reply` params | `event` param | Implicit (AsyncLocalStorage) |
| Routing | Linear scan | Radix tree | Radix tree | Indexed + cached, regex params, several wildcards |
| Response API | `res.status().json()` | `reply.code().send()` | Return value + `setResponseStatus(event)` | Return value + `useResponse()` chainable |
| TypeScript | Types from `@types/express` | Built in, inferred from schemas with a type provider | Built in | Built in, inferred from each composable |
| Other events with the same API | — | — | WebSocket (crossws) | CLI, WebSocket, workflows, custom events |
