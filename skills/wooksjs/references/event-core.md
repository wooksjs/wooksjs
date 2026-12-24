# @wooksjs/event-core -- API Reference

Typed per-event context engine. Foundation for all Wooks adapters.

## Quick start

```ts
import { key, cached, defineWook } from '@wooksjs/event-core'

const userId = key<string>('userId')              // module-level typed slot
const profile = cached((ctx) => loadProfile(ctx)) // lazy, cached per event

export const useUser = defineWook((ctx) => ({
  id: () => ctx.get(userId),
  profile: () => ctx.get(profile),
}))

// inside any adapter handler:
const { id } = useUser()
```

## Contents

- [Primitives](#primitives) — `key`, `cached`, `cachedBy`, `slot`, `defineEventKind`
- [Composables](#composables) — `defineWook`, `useRouteParams`, `useEventId`, `useLogger`, `useLocale`
- [Composable Patterns](#composable-patterns) — lazy props, async cached, class-based, deps, plain functions
- [EventContext](#eventcontext) — constructor, `get`/`set`/`has`, `getOwn`/`setOwn`/`hasOwn`, `seed`, parent chain
- [Runtime](#runtime) — `run`, `current`, `tryGetCurrent`, `createEventContext`, one copy per process
- [Custom adapters (advanced)](#custom-adapters-advanced) — context factory + `WooksAdapterBase`
- [ContextInjector](#contextinjector) — observability hook point
- [Key Imports](#key-imports), [Standard Keys](#standard-keys)
- [Rules & Gotchas](#rules--gotchas), [See also](#see-also)

## Primitives

All primitives are defined at **module level** (not per request). They produce lightweight descriptors with auto-incremented numeric IDs used as Map keys.

### `key<T>(name: string): Key<T>`

Create a writable typed slot. `name` is for debugging only -- lookup is by numeric ID.

```ts
import { key, EventContext } from '@wooksjs/event-core'

const userId = key<string>('userId')

ctx.set(userId, 'u-123')
ctx.get(userId) // 'u-123' (typed as string)
```

- Throws `Key "name" is not set` if `get` called before `set`
- Falsy values count as set, also `undefined`: `has()` is then `true`

### `cached<T>(fn: (ctx: EventContext) => T): Cached<T>`

Create a lazy computed slot. Factory runs on first `ctx.get()`, result cached for context lifetime. `ctx.set(slot, value)` replaces the result.

```ts
const parsedQuery = cached((ctx) => {
  return Object.fromEntries(new URL(ctx.get(url)).searchParams)
})
```

**Async deduplication:** The Promise itself is cached -- concurrent access deduplicates:

```ts
const rawBody = cached(async (ctx) => {
  const chunks: Buffer[] = []
  for await (const chunk of ctx.get(reqStream)) chunks.push(chunk)
  return Buffer.concat(chunks)
})

// Two concurrent calls -> one stream read, one Promise
const [a, b] = await Promise.all([ctx.get(rawBody), ctx.get(rawBody)])
a === b // true
```

- **Errors are cached** -- a failed computation throws the same error on subsequent access without re-executing; a rejected promise is kept as well
- **Circular dependencies** detected at runtime: `Circular dependency detected for "cached:12"`

### `cachedBy<K, V>(fn: (key: K, ctx: EventContext) => V): (key: K, ctx?: EventContext) => V`

Parameterized cached computation. Maintains a `Map<K, V>` per context -- one cached result per unique key. A child context reuses what a parent has computed; what a child computes stays its own. A factory that throws is not cached (runs again), unlike `cached`; a rejected promise is kept.

```ts
const getCookie = cachedBy((name: string, ctx) => {
  const header = ctx.get(rawHeaders)['cookie'] ?? ''
  const match = header.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`))
  return match?.[1]
})

getCookie('session')       // computes + caches
getCookie('session')       // cache hit
getCookie('theme')         // computes + caches (different key)
getCookie('session', ctx)  // explicit context, no ALS overhead
```

- Keys compared like `Map` keys, not deep equality -- use strings or numbers
- Useful for sparse access -- parse only requested cookies, not all 40

### `slot<T>(): SlotMarker<T>`

Phantom type marker for `defineEventKind` schemas. No runtime behavior -- carries type `T` only.

```ts
const schema = {
  method: slot<string>(),
  path: slot<string>(),
  req: slot<IncomingMessage>(),
}
```

### `defineEventKind<S>(name: string, schema: S): EventKind<S>`

Group slots into a named kind. Creates a `Key<T>` for each slot in the schema, namespaced under the kind name.

```ts
const webhookKind = defineEventKind('webhook', {
  method: slot<string>(),
  path: slot<string>(),
  rawHeaders: slot<Record<string, string>>(),
})

// webhookKind.keys.method is Key<string> with _name 'webhook.method'
```

Seed into a context:

```ts
ctx.seed(webhookKind, {
  method: 'POST',
  path: '/api/users',
  rawHeaders: { 'content-type': 'application/json' },
})

ctx.get(webhookKind.keys.method) // 'POST'
```

Multiple kinds layered via parent-linked contexts:

```ts
const parentCtx = new EventContext({ logger })
parentCtx.seed(webhookKind, { method: 'POST', path: '/webhook', rawHeaders: {} })

const childCtx = new EventContext({ logger, parent: parentCtx })
childCtx.seed(workflowKind, { triggerId: 'deploy-42', payload: { env: 'prod' } })

childCtx.get(webhookKind.keys.method)          // 'POST' (from parent)
childCtx.get(workflowKind.keys.triggerId)   // 'deploy-42' (local)
```

---

## Composables

### `defineWook<T>(factory: (ctx: EventContext) => T): WookComposable<T>`

Create a composable `(ctx?) => T`. Factory runs on the first call in an event, result (or thrown error) cached. **A child event (WS message, workflow with `eventContext`) gets the parent's object if the parent has already called the composable** -- see [Parent Chain Behavior](#parent-chain-behavior). The underlying slot is `useX._slot`.

```ts
const useRequest = defineWook((ctx) => ({
  method: ctx.get(webhookKind.keys.method),
  path: ctx.get(webhookKind.keys.path),
}))

// In handler:
const { method, path } = useRequest()

// Caching guarantee:
const a = useRequest()
const b = useRequest()
a === b // true -- same object reference
```

Pass `ctx` to skip ALS lookup:

```ts
const ctx = current()
const { method } = useRequest(ctx)
const { parseBody } = useBody(ctx)
```

### `useRouteParams<T>(ctx?): { params: T; get: <K>(name: K) => T[K] }`

Return route parameters set by the router. Generic `T` is only declared by you, nothing checks it. Throws `Key "routeParams" is not set` when no route was looked up for the event.

```ts
// Given route /users/:id
const { params, get } = useRouteParams<{ id: string }>()
get('id') // typed as string
```

### `useEventId(ctx?): { getId: () => string }`

Lazy UUID per event. Generated on first `getId()` call, cached for event lifetime. A child event (WebSocket message, nested workflow run) has its own ID -- to correlate, log the parent's too: `useEventId(currentConnection()).getId()`. Only composable the adapter packages do not re-export: import it from `@wooksjs/event-core` or `wooks`.

```ts
const { getId } = useEventId()
getId() // 'a1b2c3d4-...' (stable for this event)
```

### `useLogger(topic?, ctx?)`

Return the logger from the current event context (`useLogger(ctx)` works too). A `topic` creates a child logger via `logger.createTopic()` (base logger when `createTopic` is unavailable).

```ts
const log = useLogger()
log.info('handling request')

const scoped = useLogger('auth')
scoped.warn('token expired')

const explicit = useLogger('db', ctx)
```

- Outside events: `app.getLogger('topic')`. Default level is 4 (`info`); `debug` lines (e.g. the 404 log) are hidden.
- The logger belongs to the `Wooks` (router), not to the app: `createHttpApp({ logger })` reaches `useLogger()` only when that app creates the shared `Wooks`. With several apps or a `Wooks` of your own: `new Wooks({ logger })`.
- `logger` accepts any object with `error`, `warn`, `log`, `info`, `debug`, `trace` (e.g. `console`). A `ProstoLogger` without a transport writes nothing.

### `useLocale(ctx?): { get, set }`

Kind-agnostic locale carrier (HTTP, CLI, WS, workflows). Wooks never translates.

```ts
useLocale().set('de')                         // this event + its child events
useLocale().set(() => pickLocale())           // lazy: first get() runs it once, value kept
useLocale().get()                             // nearest value up the parent chain, else undefined
```

| # | Rule |
|---|---|
| 1 | `set()` is local (`setOwn`): children inherit, the parent never sees a child's value. `set(undefined)` clears for this event. |
| 2 | A lazy resolver runs on the first `get()` that reaches it, once; its value is shared by every child. If it throws, the next `get()` retries. A resolver reading the locale itself gets `undefined`. |
| 3 | Plain function, not a `defineWook` — safe to call with a child `ctx`. |
| 4 | HTTP: `createHttpApp({ resolveLocale })` installs the app policy per request (lazy) — see [http-request.md](http-request.md#useacceptlanguagectx). |

---

## Composable Patterns

### 1. Lazy Properties

Wrap non-trivial computations in thunks so they only run when accessed:

```ts
const useRequest = defineWook((ctx) => ({
  method: ctx.get(webhookKind.keys.method),   // cheap -- direct key lookup
  query: () => ctx.get(parsedQuery),   // deferred until called
  cookies: () => ctx.get(parsedCookies), // deferred until called
}))

// Only method computed eagerly:
const { method } = useRequest()
// query computed only if accessed:
const q = useRequest().query()
```

### 2. Async Cached Values

Combine `defineWook` with `cached` for async computations:

```ts
const parsedBody = cached(async (ctx) => {
  const buf = await ctx.get(rawBody)
  return JSON.parse(buf.toString())
})

const useBody = defineWook((ctx) => ({
  parseBody: () => ctx.get(parsedBody),
}))

// In handler:
const { parseBody } = useBody()
const body = await parseBody()   // parses once
const again = await parseBody()  // cache hit, same object
```

### 3. Class-Based Composable

When a composable exposes many methods, use a class to avoid per-event closure allocation:

```ts
class ResponseState {
  status = 200
  body: unknown = undefined
  readonly headers = new Map<string, string>()

  setHeader(name: string, value: string) {
    this.headers.set(name, value)
    return this
  }
  setStatus(code: number) { this.status = code; return this }
  json(data: unknown) { this.body = data; return this }
}

const useResponse = defineWook(() => new ResponseState())
```

Methods live on the prototype -- zero closures per event.

### 4. Composable Dependencies

Composables can call other composables inside their factory. Pass `ctx` to avoid redundant ALS lookups:

```ts
const useCurrentUser = defineWook((ctx) => {
  const { basicCredentials } = useAuthorization(ctx)
  const username = basicCredentials()?.username
  return {
    username,
    profile: async () => (username ? await db.findUser(username) : null),
  }
})
```

### 5. Plain Function for Single-Value Access

For trivial single-value access, use a plain function. Also when the value must be that of the innermost event (a job started by a job), because a `defineWook` result is shared with child events:

```ts
export function useJob(ctx = current()) {
  return { id: ctx.get(jobKind.keys.id) }
}
```

### 6. Callbacks of Shared Emitters

A listener on an object that several events share (`EventEmitter`, pool) runs in the event that calls `emit()`, not in the one that registered it. Take the context first and pass it:

```ts
const ctx = current()
stock.once('empty', () => notify(useTenant(ctx).id))
```

---

## EventContext

Per-event container backed by `Map<number, unknown>`. Propagated via `AsyncLocalStorage`.

### Constructor

```ts
const ctx = new EventContext({ logger })
const child = new EventContext({ logger, parent: ctx })
```

Every context requires a `Logger`. Access via `ctx.logger`; the parent via `ctx.parent`.

### Methods (with parent chain traversal)

#### `ctx.get<T>(accessor: Key<T> | Cached<T>): T`

Read a value. Traverses parent chain: checks local first, then parent, grandparent, etc.

- For `Key<T>`: returns first value found in chain. Throws `Key "name" is not set` if not found anywhere.
- For `Cached<T>`: if computed value found anywhere in chain, returns it (no re-computation). If not found, computes and caches **locally**.

#### `ctx.set<T>(key: Key<T> | Cached<T>, value: T): void`

Write a value. Traverses parent chain: writes to first context in chain where key exists. If key is new, writes locally.

#### `ctx.has(accessor: Accessor<any>): boolean`

Check if slot is set/computed. Traverses parent chain. Returns `false` for unset keys and uncomputed cached values.

### Methods (local only -- no traversal)

#### `ctx.getOwn<T>(accessor: Key<T> | Cached<T>): T`

Like `get()` but local only. Returns value from this context only. If `Cached<T>` not found locally, computes and caches locally.

#### `ctx.setOwn<T>(key: Key<T> | Cached<T>, value: T): void`

Always writes to this context, even if key exists in parent.

#### `ctx.hasOwn(accessor: Accessor<any>): boolean`

Returns `true` only if slot set in this context.

### `ctx.seed(kind, seeds[, fn])`

Populate context from an `EventKind` schema. Also sets `eventTypeKey` to the kind's name.

```ts
ctx.seed(webhookKind, { method: 'GET', path: '/api', rawHeaders: {} }) // all slots of the kind
ctx.get(webhookKind.keys.method) // 'GET'
```

Overloaded with optional callback:

```ts
ctx.seed(webhookKind, seeds, () => {
  // seeds are available here
})
```

### Parent Chain Behavior

- `get()` on `Cached<T>` found in parent returns parent's cached value without re-computing. If only the child computes it, neither parent nor siblings see it
- A composable called in `onConnect` or in an upgrade route is therefore **one object for all messages** of the connection, also those handled in parallel. Right for a loaded user, wrong for per-message state: keep that in a `key` with `setOwn()` / `getOwn()`
- Pass the parent's context to ask about the parent: `useRouteParams(currentConnection())` gives the params of the upgrade route
- `set()` writes to first context in chain where key exists -- use `setOwn()` to shadow a parent value
- Traversal has O(depth) cost per lookup -- keep chains shallow

---

## Runtime

### `run<R>(ctx: EventContext, fn: () => R): R`

Execute `fn` within ALS scope of `ctx`. Returns fn's return value. Works with async functions.

```ts
run(ctx, () => {
  // current() returns ctx here
  return 'hello'
})
```

Supports nesting -- inner `run` creates child scope, outer scope restored after:

```ts
run(outer, () => {
  current() === outer // true
  run(inner, () => {
    current() === inner // true
  })
  current() === outer // true (restored)
})
```

### `current(): EventContext`

Get active context. Throws `[Wooks] No active event context` if called outside `run` scope.

### `tryGetCurrent(): EventContext | undefined`

Like `current()` but returns `undefined` instead of throwing. Use in library code that may run outside event scope.

### `createEventContext`

Convenience: create context, seed a kind, run `fn` inside ALS; returns what `fn` returns. Without kind and seeds (`createEventContext({ logger: console }, fn)`) it suits unit tests of composables only: no event type, invisible to tracing.

```ts
createEventContext({ logger }, webhookKind, { method: 'GET', path: '/', rawHeaders: {} }, () => {
  current().get(webhookKind.keys.method) // 'GET'
})
```

### One copy per process

| Message at import | Meaning | Fix |
|---|---|---|
| `[wooks] Incompatible versions of @wooksjs/event-core detected: …` (throws) | Two versions installed | `npm ls @wooksjs/event-core`; update `wooks` and all `@wooksjs/*` packages in one step, they share one version |
| `[wooks] A second copy of @wooksjs/event-core v… was loaded (first: …, now: …).` (warns) | Same version from two places, mostly an SSR build that bundles one part and leaves the rest in `node_modules` | Bundle the whole wooks/moost runtime or keep it entirely external, together with every library that depends on it. Vite: `ssr.noExternal: ['wooks', /^@wooksjs\//, …]` |

A slot set by one copy is invisible to the other. Later symptoms: `Key "http.req" is not set`, `Cannot read properties of undefined (reading 'headers')`.

---

## Custom adapters (advanced)

Only needed to build a new adapter. Skip when consuming an existing one (HTTP/CLI/WS/WF).

```ts
const myKind = defineEventKind('my-event', { data: slot<unknown>() })

export function createMyEventContext<R>(
  options: EventContextOptions,
  seeds: EventKindSeeds<typeof myKind>,
  fn: () => R,
): R {
  return createEventContext(options, myKind, seeds, fn)
}
```

Built-ins: `createHttpContext`, `createCliContext`, `createWsConnectionContext`, `createWsMessageContext`, `createWfContext`, `resumeWfContext`.

Layer contexts with parent links (child seeds new kind, inherits parent slots):

```ts
createEventContext({ logger, parent: parentCtx }, workflowKind, seeds, fn)
```

### Routing half — extend `WooksAdapterBase`

The context factory covers slots only. To route events, extend `WooksAdapterBase` from the `wooks` package:

```ts
import { WooksAdapterBase, Wooks } from 'wooks'
import type { TWooksHandler } from 'wooks'

export class WooksMy extends WooksAdapterBase {
  constructor(wooks?: Wooks | WooksAdapterBase) {
    super(wooks) // no wooks arg -> shared global instance (getGlobalWooks)
  }

  // Register routes under your own "method" via this.on(method, path, handler)
  my(path: string, handler: TWooksHandler) {
    return this.on('MY_EVENT', path, handler)
  }

  // Dispatch: create the context, resolve handlers, run them inside it
  async trigger(path: string, data: unknown, parent?: EventContext) {
    const match = this.wooks.matchRoute('MY_EVENT', path) // before the context exists
    if (!match) throw new Error(`No handler for ${path}`)
    const options = { ...this.getEventContextOptions(), parent }
    return createMyEventContext(options, { data }, async () => {
      const [handler] = this.wooks.applyRoute('MY_EVENT', match) // sets the route params
      return handler() // return it: tracing ends the span with this promise
    })
  }
}
```

- Pass an existing `Wooks` or adapter to the constructor to share its router; omit it to use the global singleton (`getGlobalWooks` creates on first call, `clearGlobalWooks` resets it — both exported from `wooks`).
- Sharing the router does not connect the events. For a handler of yours to read what a request knows (`useCookies()`), pass `parent: current()`; without it: `Key "http.req" is not set`.
- `lookupHandlers(method, path)` is `matchRoute` + `applyRoute` in one call, inside the context. See [router.md](router.md#programmatic-api-wooks-package) for the full `Wooks` API.

---

## ContextInjector

Hook point for observability. One per process, none by default. Apps on Moost use `@moostjs/otel` instead.

| Method | Called | Arguments |
|---|---|---|
| `with(name, attributes, cb)` | around each event created with a kind | `'Event:start'`, `{ eventType }`. Must call `cb()` and return its result. `attributes` may be missing in calls of your own code |
| `hook(method, name, route?)` | after the route lookup | `'Handler:routed'` or `'Handler:not_found'`. Not for `matchRoute()`, so requests handed to `getServerCb(onNoMatch)` and unmatched `fetch()` calls produce no event and no hook |

`cb()` returns a promise for async handlers: end a span when it settles, not after the call.

```ts
class Tracing extends ContextInjector<string> {
  override with<T>(name: string, attributes: Attributes | (() => T), callback?: () => T): T {
    const run = typeof attributes === 'function' ? attributes : callback!
    return tracer.startActiveSpan(name, (span) => {
      if (typeof attributes !== 'function') span.setAttributes(attributes)
      try {
        const result = run()
        if (result instanceof Promise) result.then(() => span.end(), () => span.end())
        else span.end()
        return result
      } catch (error) {
        span.end()
        throw error
      }
    })
  }
  override hook(method: string, _name: string, route?: string) {
    if (method !== 'WF_STEP') trace.getActiveSpan()?.updateName(`${method} ${route ?? '(no route)'}`)
  }
}

replaceContextInjector(new Tracing()) // getContextInjector() -> it or null, resetContextInjector() removes it
```

- Both methods run inside the event, composables work there.
- An error of an HTTP handler is not thrown out of `cb()`: read `useResponse()?.status`. A failed command gives its error as the result. Other kinds throw.
- Recording status and errors: https://wooks.moost.org/wooks/observability

---

## Key Imports

```ts
import {
  key, cached, cachedBy, slot, defineEventKind, defineWook,
  EventContext, run, current, tryGetCurrent, createEventContext,
  useRouteParams, useEventId, useLogger, useLocale,
  routeParamsKey, eventTypeKey,
  ContextInjector, getContextInjector, replaceContextInjector, resetContextInjector,
} from '@wooksjs/event-core'

import type {
  Logger, Key, Cached, Accessor, SlotMarker,
  EventKind, EventKindSeeds, EventContextOptions, WookComposable,
} from '@wooksjs/event-core'
```

Type purposes:

- `Logger` — `info`/`warn`/`error`/`debug` + optional `createTopic(name)`; compatible with `@prostojs/logger`.
- `Key<T>` / `Cached<T>` — slot descriptors returned by `key()` / `cached()`; `Accessor<T>` is either.
- `SlotMarker<T>` — phantom marker returned by `slot<T>()` for `defineEventKind` schemas.
- `EventKind<S>` — kind descriptor (`name`, `keys`); `EventKindSeeds<K>` — seed object accepted by `ctx.seed()` / `createEventContext()`.
- `EventContextOptions` — `{ logger, parent? }` for the constructor and `createEventContext`.
- `WookComposable<T>` — returned by `defineWook`.

### Standard Keys

```ts
import { routeParamsKey, eventTypeKey } from '@wooksjs/event-core'

routeParamsKey  // route params (set by router)
eventTypeKey    // name of the event kind: 'http', 'CLI', 'WF', 'ws:connection', 'ws:message', or your own
```

---

## Rules & Gotchas

| #  | Invariant                                                                                                                                                       |
| -- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1  | Define `key`/`cached`/`cachedBy` at **module level** — they are descriptors, not values.                                                                           |
| 2  | Pick the right primitive: `defineWook` → object with multiple properties/methods; plain function → single-value access (no cache overhead); `cached` → expensive per-event computation (single compute, error-cached, circular-detected); `cachedBy` → computation varies by parameter. |
| 3  | `cached` / `defineWook` factories receive `ctx` — use it, don't call `current()` inside.                                                                           |
| 4  | Factory runs once per event, a child event reuses the parent's result — put per-call logic in thunks, not in the factory body.                                                                             |
| 5  | Pass `ctx` explicitly when calling multiple composables in one handler — saves ALS lookups.                                                                        |
| 6  | `ctx.get(key)` before `set()` throws `Key "name" is not set` — use `ctx.has(k)` first.                                                                             |
| 7  | Outside `run()` scope, `current()` throws `[Wooks] No active event context` — use `tryGetCurrent()` in library code.                                               |
| 8  | `cached` errors are cached too — a failing computation never retries in the same context.                                                                          |
| 9  | `get`/`set`/`has` traverse the parent chain; `getOwn`/`setOwn`/`hasOwn` are local-only.                                                                            |
| 10 | `set()` writes to the first context in the chain that has the key — use `setOwn()` to shadow a parent value.                                                       |
| 11 | `get()` on a `Cached<T>` cached in a parent reuses the parent's value — use `getOwn()` to force local recompute.                                                   |
| 12 | Prefer parent-linked child contexts over seeding multiple kinds into one context. Traversal is O(depth) — keep chains shallow.                                     |
| 13 | The context follows `await`, timers and promise chains, but not listeners on shared emitters — see [pattern 6](#6-callbacks-of-shared-emitters).                  |
| 14 | Never keep event data in a module variable (`let user` at the top of a file): parallel events would see each other's data.                                          |
| 15 | One copy of `@wooksjs/event-core` per process — see [One copy per process](#one-copy-per-process).                                                                  |
| 16 | Install what you import: `@wooksjs/event-core` (for `defineWook`, `key`, `cached`) and `wooks` (for `Wooks`, `clearGlobalWooks`) are not re-exported by the adapters, and pnpm does not expose them as transitive dependencies. |

---

## See also

- [router.md](router.md) — route syntax/priority and the `wooks` programmatic API that populates `routeParamsKey`
- [event-http.md](event-http.md), [event-cli.md](event-cli.md), [event-ws.md](event-ws.md), [event-wf.md](event-wf.md) — adapters built on these primitives
