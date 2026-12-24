# Core API

What `@wooksjs/event-core` and `wooks` export. The adapters have their own references: [HTTP](/webapp/api), [WebSocket](/wsapp/api), [CLI](/cliapp/api), [workflows](/wf/api).

## `@wooksjs/event-core`

### Composables

| Function | |
|---|---|
| [`useRouteParams<T>(ctx?)`](/wooks/generic-wooks#userouteparams) | `{ params, get(name) }` |
| [`useLogger(topic?, ctx?)`](/wooks/generic-wooks#uselogger) | the `Logger` of the event. `useLogger(ctx)` works too |
| [`useEventId(ctx?)`](/wooks/generic-wooks#useeventid) | `{ getId() }` |
| [`useLocale(ctx?)`](/wooks/generic-wooks#uselocale) | `{ get(), set(locale) }`. `locale` is a string, `undefined`, or a function that returns one of them |

### Your own composables

| Function | |
|---|---|
| [`defineWook(fn)`](/wooks/custom-composables#the-first-one) | a composable that runs `fn(ctx)` once per event |
| [`cached(fn)`](/wooks/custom-composables#load-something-only-when-it-is-needed) | a slot that `fn(ctx)` fills once per event |
| [`cachedBy(fn)`](/wooks/custom-composables#one-result-per-argument) | a function that runs `fn(argument, ctx)` once per argument and event |
| [`key<T>(name)`](/wooks/custom-composables#keep-a-value-that-changes) | a slot that you set |

### Events

| Export | |
|---|---|
| [`current()`, `tryGetCurrent()`](/wooks/advanced/wooks-context#get-the-context) | the context of the current event |
| [`EventContext`](/wooks/advanced/wooks-context#eventcontext) | the class of the context |
| [`createEventContext(options, kind, values, fn)`](/wooks/advanced/wooks-context#create-an-event) | runs `fn` in a new event |
| [`run(ctx, fn)`](/wooks/advanced/wooks-context#create-an-event) | runs `fn` in an event that exists |
| [`defineEventKind(name, slots)`, `slot<T>()`](/wooks/advanced/wooks-context#event-kinds) | describes a kind of event |
| [`eventTypeKey`, `routeParamsKey`](/wooks/advanced/wooks-context#standard-keys) | the standard keys |
| `setLocaleResolver(ctx, fn)` | for adapters: sets the function that finds the language of an event |

### Tracing

| Export | |
|---|---|
| [`ContextInjector`](/wooks/observability) | the class to extend, with `with()` and `hook()` |
| `replaceContextInjector(injector)`, `getContextInjector()`, `resetContextInjector()` | set, read and remove the injector |

### Types

| Type | |
|---|---|
| `Logger` | `info`, `warn`, `error`, `debug`, and optionally `createTopic(name)` |
| `EventContextOptions` | `{ logger, parent? }` |
| `Key<T>`, `Cached<T>`, `Accessor<T>` | the slots: from `key()`, from `cached()`, and either of them |
| `EventKind<S>`, `EventKindSeeds<K>`, `SlotMarker<T>` | an event kind, the type of its start values, and what `slot<T>()` returns |
| `WookComposable<T>` | what `defineWook()` returns |
| `TLocaleInput` | the argument of `useLocale().set()` |
| `TContextInjectorHooks` | the names that Wooks passes to `with()` |

## `wooks`

The package also exports the four composables above and the types `Logger` and `EventContextOptions`.

### `Wooks`

The [router](/wooks/shared-router) with its logger.

```ts
import { Wooks } from 'wooks'

const wooks = new Wooks({ router: { ignoreTrailingSlash: true } })
```

| Option | Default | |
|---|---|---|
| `logger` | console, level 4 | the [logger](/wooks/advanced/logging#more-than-one-app) |
| `router` | | the [router options](/webapp/routing#router-options) |

| Method | |
|---|---|
| `on(method, path, handler)` | adds a route. Returns its [path builder](/webapp/routing#build-a-path) |
| `matchRoute(method, path)` | the route for a path with its parameters, or `null`. Needs no event and changes nothing |
| `applyRoute(method, match, ctx?)` | stores the parameters of the match in the event, calls the `hook()` of [tracing](/wooks/observability), and returns the handlers. For `null` it returns `null` |
| `lookupHandlers(method, path, ctx?)` | both in one call |
| `lookup(method, path, ctx?)` | the same, but returns `{ handlers, path, segments, firstStatic }`, all `null` if nothing matched |
| `getLogger(topic)` | a logger with this topic |
| `getLoggerOptions()` | the options of the logger, if it is a `ProstoLogger`, else `{}` |
| `getRouter()` | the router inside, from [`@prostojs/router`](https://github.com/prostojs/router) |

`ctx` is the current event if you leave it out.

### `WooksAdapterBase`

The class that every [adapter](/wooks/advanced/wooks-adapter) extends: `new WooksAdapterBase(wooks?, logger?, routerOptions?)`. The first argument is a `Wooks` or another adapter. Without it, the shared router is used, and the other two arguments count only if this creates it.

| Method | |
|---|---|
| `on(method, path, handler)` | adds a route. The method `'*'` stands for all HTTP methods |
| `getWooks()` | the `Wooks` of the adapter |
| `getLogger(topic)` | a logger with this topic |
| `getEventContextOptions()` | for your class only: the options for `createEventContext()`, with the logger |

### Functions and types

| Export | |
|---|---|
| `getGlobalWooks(logger?, routerOptions?)` | the [shared router](/wooks/shared-router). The arguments count only for the call that creates it |
| `clearGlobalWooks()` | the next app without a router of its own [starts a new shared one](/wooks/shared-router#start-fresh-in-tests) |
| `TWooksHandler<T>` | a handler: `() => T \| Promise<T>` |
| `TWooksOptions` | the options of `new Wooks()` |
| `TWooksRouteMatch` | what `matchRoute()` returns |
| `WooksUpgradeHandler` | what a WebSocket adapter of your own must have, to be connected to an HTTP app with `http.ws(adapter)` |
| `TProstoRouterOptions`, `TProstoRouterPathHandle` | types of the router |
