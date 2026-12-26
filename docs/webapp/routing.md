# Routing

You register a handler for a method and a path. Paths can have parameters and wildcards.

```ts
import { createHttpApp, useRouteParams } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/orders/:id', () => {
  const { get } = useRouteParams<{ id: string }>()
  return `Order ${get('id')}`
})

app.listen(3000)
```

```bash
curl http://localhost:3000/orders/7
# Order 7
```

The slash at the start is optional: `orders/:id` is the same route. The path is compared without the query, which you read with [`useUrlParams()`](./composables/request#query-parameters).

## Methods

`app.get()`, `post()`, `put()`, `patch()`, `delete()`, `head()` and `options()` register a route for one method, `app.all()` for all of them. `app.on('GET', path, handler)` takes the method as a string.

::: warning `HEAD` and `OPTIONS` are not answered by a `GET` route
Without a route of their own they get a `404`. Some monitoring tools and link checkers send `HEAD`, and browsers send `OPTIONS` before some calls from other origins: see [CORS](./headers#cors).
:::

Register the same handler to answer `HEAD`:

```ts
import { createHttpApp, useRouteParams } from '@wooksjs/event-http'

const app = createHttpApp()
const getOrder = () => ({ id: useRouteParams().get('id') })

app.get('/orders/:id', getOrder)
app.head('/orders/:id', getOrder)
```

A `HEAD` answer has the status and headers that `GET` would send, `Content-Length` included, and no body. If the handler can tell the length without making the body, it can set `Content-Length` itself and return nothing.

## Patterns

| Path | Matches | Parameters |
|---|---|---|
| `/orders/:id` | `/orders/7` | `id: '7'` |
| `/orders/:id/items/:item` | `/orders/7/items/2` | `id: '7'`, `item: '2'` |
| `/range/:from-:to` | `/range/1-9` | `from: '1'`, `to: '9'` |
| `/tags/:tag/:tag` | `/tags/a/b` | `tag: ['a', 'b']` |
| `/static/*` | `/static/css/app.css` | `*: 'css/app.css'` |
| `/static/*.js` | `/static/lib/app.js` | `*: 'lib/app'` |
| `/a/*/b/*` | `/a/x/y/b/z` | `*: ['x/y', 'z']` |

A name that occurs several times gives an array, and so do several wildcards.

- A parameter ends at the next `/` or `-`. A dot belongs to the name: `/files/:name.json` has a parameter called `name.json`. Write `/files/:name([^.]+).json` instead.
- `*` needs at least one character: `/static/*` does not match `/static/`, and `/*` does not match `/`.
- Use at most two wildcards per path. With three or more, such as `/a/*/b/*/c/*.js`, one long address sent by an attacker can block the server for seconds.
- A colon that is part of the path needs a backslash: `'/colon\\:text'`.

Values arrive decoded: for `/orders/a%2Fb`, `id` is `a/b`. An escape that is not valid, such as `%zz`, is passed on as it is.

### Regular expressions

Put an expression in parentheses after a parameter or a wildcard. In a string, write each backslash twice.

```ts
import { createHttpApp, useRouteParams } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/orders/:id(\\d+)', () => 'only digits')
app.get('/time/:hours(\\d{2})h:minutes(\\d{2})m', () => useRouteParams().params) // /time/14h30m
app.get('/build/*(\\d+)', () => 'the whole rest is digits') // not /build/12/x
```

### Optional parameters

A `?` makes a parameter or wildcard optional:

```ts
import { createHttpApp, useRouteParams } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/reports/:year/:month?', () => useRouteParams().params) // /reports/2030 and /reports/2030/5
app.get('/files/*?', () => useRouteParams().params) // /files, /files/ and /files/a/b
```

A part that is missing in the request is missing in the parameters. After an optional parameter only other optional ones may follow, separated by `/` or `-`; anything else throws when you register the route. Looking up such a route is slower than one without optional parts.

## Which route wins

The order in which you register routes matters only between two that fit equally well.

1. A path without parameters: `/orders/latest`.
2. A path with parameters: `/orders/:id`.
3. A path with an optional part, then one with a wildcard.

Within 2 and 3, the path with more fixed text wins: `/static/assets/*` before `/static/*`. If that is equal too, the one registered first wins. So register `/orders/:id(\\d+)` before `/orders/:slug`. An exception is an expression that may match a slash, such as `(.+)`: it is tried after the plain parameters.

If you register the same path twice, both handlers form a chain: the second one runs only if the first one throws. See [Multiple handlers on one route](./errors#multiple-handlers-on-one-route).

## Nothing matches

The client gets a `404`. To answer something else, pass `onNotFound`. It is a handler like any other, so set the status yourself, or the answer is a `200`:

```ts
import { createHttpApp, HttpError, useRequest } from '@wooksjs/event-http'

const app = createHttpApp({
  onNotFound: () => {
    throw new HttpError(404, `There is no ${useRequest().method} route at this address`)
  },
})
```

## Router options

```ts
import { createHttpApp } from '@wooksjs/event-http'
import { Wooks } from 'wooks'

const app = createHttpApp({}, new Wooks({ router: { ignoreTrailingSlash: true } }))
```

| Option | Default | Meaning |
|---|---|---|
| `ignoreTrailingSlash` | `false` | `/path` and `/path/` are the same |
| `ignoreCase` | `false` | `/Users` and `/users` are the same |
| `cacheLimit` | `0` | Remember the result for so many paths per method, which makes repeated lookups faster. `0`: off |
| `disableDuplicatePath` | `false` | Registering a path twice throws. The names of parameters do not count: `/users/:id` and `/users/:uid` are the same path |
| `silent` | `true` | `false`: the router writes to the console when it starts, and warns about paths registered twice and about regular expressions |

::: warning Where to put the options
The options belong to the router. An app without a `Wooks` of its own uses the router that all such apps in the process [share](/wooks/shared-router), and only there `createHttpApp({ router: … })` works, for the first app that is created. An app that gets a `Wooks`, as above, ignores its own `router` option without a message.
:::

## Build a path

Registering a route returns a handle. `getPath()` puts values into the pattern:

```ts
import { createHttpApp } from '@wooksjs/event-http'

const app = createHttpApp()

const orderPage = app.get<string, { id: string }>('/orders/:id', () => 'ok')
orderPage.getPath({ id: '7' }) // '/orders/7'

const files = app.get('/static/*', () => 'ok')
files.getPath({ '*': 'index.html' }) // '/static/index.html'

const assets = app.get('/assets/:type/:type/:id', () => 'ok')
assets.getPath({ type: ['js', 'lib'], id: '12' }) // '/assets/js/lib/12'
```

It does not encode: pass `encodeURIComponent(value)` if a value can contain a slash, a space or `?`. An optional value that is missing ends the path: for `/reports/:year/:month?`, `getPath({ year: '2030' })` is `/reports/2030`.

## Next

- [Read the request](./composables/request)
- [Send a response](./composables/response)
- [Router benchmark](/benchmarks/router)
