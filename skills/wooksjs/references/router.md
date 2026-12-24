# Routing — @prostojs/router

## Quick start

```ts
app.get('/users/:id', () => {
  const { get } = useRouteParams<{ id: string }>()
  return { id: get('id') }
})
```

## Contents

- [Overview](#overview)
- [Configuration](#configuration) — `ignoreTrailingSlash`, `ignoreCase`, `cacheLimit`, `disableDuplicatePath`, `silent`
- [Parametric Routes](#parametric-routes) — `:param`, separators, regex constraints
- [Wildcards](#wildcards) — `*` positions, suffix filter, multiple wildcards
- [Optional Parameters](#optional-parameters) — `:param?`, perf note
- [Escaping Special Characters](#escaping-special-characters) — `\\:` for literal colons
- [Retrieving Route Params](#retrieving-route-params) — `useRouteParams`
- [Path Builders](#path-builders) — `getPath`, `getStaticPart`, `getArgs`, static/parametric/wildcard flags
- [Query Parameters](#query-parameters)
- [Route Priority](#route-priority) — static → parametric → wildcard
- [Adapter-Specific Methods](#adapter-specific-methods) — HTTP/CLI/WS/WF/shared
- [Programmatic API](#programmatic-api-wooks-package) — `Wooks`, `getGlobalWooks`, `lookupHandlers`
- [Rules & Gotchas](#rules--gotchas), [See also](#see-also)

## Overview

All wooksjs adapters (HTTP, CLI, WebSocket, Workflows) share the same router from `@prostojs/router`.
Routes are registered per adapter, but the pattern syntax is identical everywhere. The router
parses paths, extracts parameters, and resolves handlers. Everything after `?` is ignored (`#` is
not stripped — HTTP clients never send fragments, but `#` in a CLI/WS path is matched literally).

---

## Configuration

The options belong to the router (`Wooks`), not to the app:

```ts
import { Wooks } from 'wooks'

const app = createHttpApp({}, new Wooks({ router: { ignoreTrailingSlash: true } }))
```

`createHttpApp({ router: … })` (also `createCliApp`, `createWfApp`) works only for the first app on the shared global router. It is **ignored without a message** when the app gets a `Wooks` or another adapter, or when the shared router exists already.

| Option                 | Type      | Default | Description                                                                                                                             |
| ---------------------- | --------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `ignoreTrailingSlash`  | `boolean` | `false` | Treat `/path` and `/path/` as identical                                                                                                 |
| `ignoreCase`           | `boolean` | `false` | Case-insensitive route matching                                                                                                         |
| `cacheLimit`           | `number`  | `0`     | Cache up to N looked-up paths per method (0 = off); helps when the same paths repeat                                                    |
| `disableDuplicatePath` | `boolean` | `false` | Registering an already-registered path THROWS instead of appending to its handler chain (param names don't count: `/u/:id` ≡ `/u/:uid`) |
| `silent`               | `boolean` | `true`  | Router writes nothing to the console. `false` → start-up notice + duplicate-path / custom-regex warnings. Errors still throw            |

---

## Parametric Routes

Parameters begin with a colon (`:`) and end at the next `/` or `-`. **A dot belongs to the name**: `/files/:name.json` has a param called `name.json` and matches everything; write `/files/:name([^.]+).json`.

```ts
// Single parameter
app.get('/api/users/:id', handler)
// Matches: /api/users/123 → { id: '123' }

// Two params separated by hyphen
app.get('/api/:key1-:key2', handler)
// Matches: /api/hello-world → { key1: 'hello', key2: 'world' }

// Two params separated by slash
app.get('/api/user/:first/:last', handler)
// Matches: /api/user/john/doe → { first: 'john', last: 'doe' }

// Same name repeated → array value
app.get('/api/array/:name/:name/:name', handler)
// Matches: /api/array/a/b/c → { name: ['a', 'b', 'c'] }
```

### Regex constraints

Constrain parameters with regex in parentheses:

```ts
// Digits only
app.get('/api/item/:id(\\d+)', handler)
// Matches: /api/item/42 ✓    /api/item/abc ✗

// Time format
app.get('/api/time/:hours(\\d{2})h:minutes(\\d{2})m', handler)
// Matches: /api/time/14h30m → { hours: '14', minutes: '30' }

// Filename with extension
app.get('/api/file/:name([a-z]+\\.txt)', handler)
// Matches: /api/file/readme.txt → { name: 'readme.txt' }
```

---

## Wildcards

Wildcards use asterisk (`*`). Can appear at beginning, middle, or end. Results stored under `'*'`. A wildcard needs at least one character: `/static/*` does not match `/static/`, `/*` does not match `/`.

```ts
// Match everything after /static/
app.get('/static/*', handler)
// Matches: /static/css/main.css → { '*': 'css/main.css' }

// Suffix filter
app.get('/static/*.js', handler)
// Matches: /static/vendor/lib.js → { '*': 'vendor/lib' } (without the suffix)

// Multiple wildcards → array
app.get('/static/*/test/*', handler)
// Matches: /static/v1/test/data.js → { '*': ['v1', 'data.js'] }

// Wildcard with regex
app.get('/static/*(\\d+)', handler)
// Matches: /static/12345 (the whole rest is digits, not /static/12/x)
```

**Security:** at most two wildcards per path. With three or more (`/a/*/b/*/c/*.js`) one long address can block the server for seconds.

---

## Optional Parameters

Add `?` after a parameter name to make it optional. Optional parameters **must be at the end** of
the route, separated by `/` or `-`; anything required after them throws at registration. A part missing in
the request is missing in `params`.

```ts
app.get('/api/vars/:optionalKey?', handler)
// Matches: /api/vars, /api/vars/ AND /api/vars/myKey

app.get('/api/vars/*?', handler)
// Optional wildcard — matches: /api/vars, /api/vars/ AND /api/vars/anything/here
// (`:*?` is different: an optional single-segment param stored under '*' that does not cross '/')

app.get('/api/vars/:v1/:v2?/:v3?', handler)
// Matches: /api/vars/a, /api/vars/a/b, /api/vars/a/b/c
```

**Performance note:** Routes with optional parameters are treated as wildcards during lookup,
which is slower than static or parametric matching. Use sparingly.

---

## Escaping Special Characters

Escape a colon with backslash to use it literally (not as a parameter):

```ts
app.get('/api/colon\\:novar', handler)
// Matches: /api/colon:novar (literal colon)

// Useful in CLI where colons appear in commands
app.cli('app build\\:dev', handler)
// Matches: app build:dev
```

---

## Retrieving Route Params

Use `useRouteParams()` inside any handler (works across all adapters):

```ts
import { useRouteParams } from '@wooksjs/event-http' // or event-cli, event-ws, event-core

app.get('/hello/:name', () => {
  const { params, get } = useRouteParams<{ name: string }>()
  return `Hello ${get('name')}!`
})
```

The type argument is your statement about the pattern, nothing checks it. Values arrive decoded.

**Repeated params → array:**

```ts
app.get('/hello/:name/:name', () => {
  const { get } = useRouteParams()
  return get('name') // string[] — e.g. ['alice', 'bob']
})
```

**Wildcards → `'*'` key:**

```ts
app.get('/static/*', () => {
  const { get } = useRouteParams()
  return get('*') // string — e.g. 'css/main.css'
})
// Multiple wildcards → string[]
```

---

## Path Builders

Route registration returns a `TProstoRouterPathHandle` (type re-exported from `wooks`) with
`getPath()` to construct URLs from parameters:

```ts
const user = app.get('/api/user/:name', handler)
user.getPath({ name: 'John' })  // '/api/user/John'

const files = app.get('/static/*', handler)
files.getPath({ '*': 'index.html' })  // '/static/index.html'

const asset = app.get('/api/asset/:type/:type/:id', handler)
asset.getPath({ type: ['CJ', 'REV'], id: '443551' })  // '/api/asset/CJ/REV/443551'
```

`getPath()` does not encode: pass `encodeURIComponent(value)` when a value can contain `/`, a space or `?`.

**Handle properties:**

| Property        | Type      | Description                                |
| --------------- | --------- | ------------------------------------------ |
| `getPath(params?)` | `function` | Build a URL path from parameters        |
| `getStaticPart()` | `function` | First static segment before any variables |
| `getArgs()`     | `function` | List of parameter names in order           |
| `test(path, params, utils)` | `function` | Regex-test a path against the route, filling `params` on match |
| `generalized`   | `string`  | Normalized pattern string                  |
| `isStatic`      | `boolean` | No parameters or wildcards                 |
| `isParametric`  | `boolean` | Has parameters                             |
| `isWildcard`    | `boolean` | Has wildcards                              |

---

## Query Parameters

The router ignores everything after `?`. Use `useUrlParams()` from `@wooksjs/event-http`
to access query parameters. See [http-request.md](http-request.md#useurlparamsctx).

---

## Route Priority

Matching order (fastest to slowest):

1. **Static** — exact path lookup (O(1) object key match)
2. **Parametric** — compiled regex, grouped by segment count
3. **Wildcard / Optional** — scanned in specificity order (longest static prefix first)

Within parametric and wildcard categories, more specific routes win: non-wildcard optional routes
before wildcards, then longest static prefix first. Registration order only breaks exact
specificity ties — e.g. `/static/assets/*` beats `/static/*` even when registered later, but of
`/orders/:id(\\d+)` and `/orders/:slug` the first registered wins (rule 10).

---

## Adapter-Specific Methods

All adapters use the same router, but expose different registration APIs:

### HTTP (`@wooksjs/event-http`)

```ts
app.get(path, handler)       // also: post, put, patch, delete, head, options, upgrade
app.all(path, handler)       // matches any HTTP method
app.on('GET', path, handler) // generic method
```

Each method takes exactly one handler. Registering the same method+path twice appends to the
route's handler chain (registering the identical handler reference again is deduped); the next
handler runs only if the one before throws — see [event-http.md](event-http.md).

`HEAD` and `OPTIONS` are not answered by a `GET` route: without a route of their own they get a 404.
Register the same handler with `app.head(path, handler)`.

### CLI (`@wooksjs/event-cli`)

```ts
app.cli(path, handler)                            // registers with method 'CLI'
app.cli(path, { handler, description, options })  // TWooksCliEntry with command metadata
```

Path segments can use space or `/` (equivalent): `'install :package'` = `'/install/:package'`.

### WebSocket (`@wooksjs/event-ws`)

```ts
ws.onMessage(event, path, handler) // routes by event type + path
```

### Workflows (`@wooksjs/event-wf`)

```ts
app.step(id, opts)               // step ID is a router path (method: 'WF_STEP')
app.flow(id, schema)             // flow ID is a router path (method: 'WF_FLOW')
```

### Shared router

Adapters share one router via the same Wooks instance or by passing an existing adapter:

```ts
const http = createHttpApp()
const ws   = createWsApp(http)        // shares router with http
const wf   = createWfApp({}, http)    // shares router with http
const cli  = createCliApp({}, http)   // shares router with http
```

---

## Programmatic API (`wooks` package)

```ts
import { Wooks, WooksAdapterBase, getGlobalWooks, clearGlobalWooks } from 'wooks'
```

- Adapters created without a `wooks` argument share the global singleton. `getGlobalWooks(logger?, routerOpts?)` creates it on first call — arguments are ignored on every later call. `clearGlobalWooks()` resets it (tests/dev). Two such apps in one process share routes — see rule 13.
- `wooks.lookupHandlers(method, path, ctx?)` — resolve a route: writes route params into the context (`routeParamsKey`) and returns `TWooksHandler[] | null`. `wooks.lookup(method, path, ctx?)` additionally returns `segments`/`firstStatic`/`path`. Both default `ctx` to `current()` — call inside an event context. This is how custom adapters dispatch (see [event-core.md](event-core.md#custom-adapters-advanced)).
- `wooks.matchRoute(method, path)` / `wooks.applyRoute(method, match, ctx?)` — the two halves of `lookupHandlers` (which is exactly `applyRoute(method, matchRoute(method, path), ctx)`). `matchRoute` needs no context, writes nothing, fires no hooks; returns `TWooksRouteMatch` (`{ route, ctx: { params } }`) or `null`. `applyRoute` (inside the context) seeds `routeParamsKey`, fires `Handler:routed`/`Handler:not_found`, returns the handlers (`null` for a `null` match). Use them to decide an event is yours before creating its context — e.g. HTTP `getServerCb(onNoMatch)` and `fetch()` route first so unmatched requests never start an event.
- `wooks.getRouter()` — underlying `ProstoRouter` instance; `wooks.getLogger(topic)` / `wooks.getLoggerOptions()` — logger access.
- `adapter.getWooks()` — the shared `Wooks` instance behind any adapter.

---

## Rules & Gotchas

| #  | Rule                                                                                                                                                                                              |
| -- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1  | Optional params must be terminal — no required segments after optional ones.                                                                                                                       |
| 2  | Same-name params yield arrays: `/:a/:a` → `{ a: ['x', 'y'] }`.                                                                                                                                     |
| 3  | Wildcards capture everything: `/static/*` matches `/static/a/b/c/d`.                                                                                                                               |
| 4  | Colon is always a param marker — escape `\\:` for literal.                                                                                                                                         |
| 5  | CLI paths: space and `/` are equivalent separators.                                                                                                                                                |
| 6  | Duplicate routes accumulate into a handler chain (not replace); over HTTP and WebSocket the next one runs only when the one before throws, in a CLI app all of them run. Within one app this is deliberate and silent; across apps see rule 13.                                                            |
| 7  | URL decoding automatic — `%20` etc. decoded before matching; `%2F` stays encoded during matching (never splits a segment) and is decoded in extracted param values, so `/files/a%2Fb` matches `/files/:name` with `name === 'a/b'`. An invalid escape (`%zz`) is passed on as it is. |
| 8  | Everything after `?` ignored (router never sees `?key=value` — use `useUrlParams()`); `#` is matched literally.                                                                                    |
| 9  | Prefer static > parametric > wildcard for speed.                                                                                                                                                   |
| 10 | Regex constraints disambiguate overlapping routes (`:id(\\d+)` vs `:slug`): register the constrained one first, the first match in registration order serves. A regex that may match a slash (`(.+)`, `(\\D+)`, lookaheads) is tried after plain params.                                                                                                                        |
| 11 | The type in `useRouteParams<{ id: string }>()` is not checked at run time: convert and validate values, or constrain the param with a regex.                                              |
| 12 | Build URLs with `getPath()`, and encode the values yourself.                                                                                                                                       |
| 13 | Apps created without a `Wooks` (`createHttpApp()` twice, several apps in one test file) share ONE router: a route both have is served by the app that registered it FIRST. The later app warns once (`Route "GET /x" is already registered by another app on the shared router …`), naming only the first such route. Fix: `createHttpApp(opts, new Wooks())` per app, or `beforeEach(() => clearGlobalWooks())` and create the app after it. |
| 14 | Same route = same pattern apart from param names (`/u/:id` ≡ `/u/:uid`; a different regex or `?` is a different route). Different methods never collide, so HTTP, CLI, WS and workflows can share a router. An app that was given a `Wooks` or an adapter shares on purpose and never warns. |

---

## See also

- [event-core.md](event-core.md) — `useRouteParams`, `routeParamsKey`, custom adapters
- [event-http.md](event-http.md) — HTTP app and route registration
- [event-cli.md](event-cli.md) — CLI command routing and metadata
- [event-ws.md](event-ws.md) — WebSocket event routing
- [event-wf.md](event-wf.md) — workflow step/flow routing
