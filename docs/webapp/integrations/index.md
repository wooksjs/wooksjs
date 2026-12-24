# Inside Express, Fastify or h3

If you already have an app, you can add routes of Wooks to it, one at a time. An adapter puts Wooks in front of the routes that you have:

```ts
import { HttpError, useRouteParams } from '@wooksjs/event-http'
import { WooksExpress } from '@wooksjs/express-adapter'
import express from 'express'

const app = express()
const wooks = new WooksExpress(app)

wooks.get('/orders/:id', () => {
  const { id } = useRouteParams<{ id: string }>().params
  if (id !== '7') throw new HttpError(404, `Order ${id} not found`)
  return { id }
})

app.get('/legacy', (req, res) => res.send('answered by Express'))

await wooks.listen(3000)
```

The examples use `import` and a top-level `await`: set `"type": "module"` in your `package.json`.

A request with a Wooks route is answered by Wooks. Any other goes on to your app, as if Wooks were not there.

| Your app | Package | Class |
|---|---|---|
| [Express](../express) 4 or 5 | `@wooksjs/express-adapter` | `WooksExpress` |
| [Fastify](../fastify) 4 or 5 | `@wooksjs/fastify-adapter` | `WooksFastify` |
| [h3](../h3) 2 on Node.js | `@wooksjs/h3-adapter` | `WooksH3` |

This page is about what they have in common. The page of each one says what is special there.

## Everything of an HTTP app

The adapter is an [HTTP app](../): it has the same route methods, all composables work, and it takes [all options of `createHttpApp()`](../api#options), and one more:

| Option | Default | Meaning |
|---|---|---|
| `raise404` | `false` | Wooks answers `404` itself when it has no route, instead of passing the request on. The pages of the adapters say what that means for your own routes |

If you set `onNotFound`, the same happens, and your handler makes the answer.

::: warning Settings of your framework do not apply to Wooks routes
Set these on the adapter too, for example `new WooksExpress(app, { trustProxy: 1 })`: the [proxies to trust](../proxy-trust), the [body limits](../body-limits), [compression](../compression), and [how errors look](../errors). Error handlers of your framework do not see errors of Wooks routes.
:::

Plugins and middleware that run before Wooks, for example for CORS or security headers, do apply: their headers are part of the answers of Wooks. If Wooks sets a header with the same name, its value replaces theirs. Only `Set-Cookie` and `Vary` of both are kept.

Wooks does not answer `HEAD` for a `GET` route, so such a request goes on to your app. See [Routing](../routing).

## Several apps in one process

The third argument is the router. Without it, all adapters and Wooks apps in the process share one. Pass one of your own if there are several, for example in tests:

```ts
import { WooksExpress } from '@wooksjs/express-adapter'
import express from 'express'
import { Wooks } from 'wooks'

const wooks = new WooksExpress(express(), {}, new Wooks())
```

More: [Several apps in one process](/wooks/shared-router).

## WebSockets

Install `@wooksjs/event-ws`, create the WebSocket app before the server starts, and `listen()` connects it:

```ts
import { createWsApp } from '@wooksjs/event-ws'
import { WooksExpress } from '@wooksjs/express-adapter'
import express from 'express'

const wooks = new WooksExpress(express())
const ws = createWsApp(wooks)

wooks.upgrade('/ws', () => ws.upgrade())
ws.onMessage('ask', '/time', () => new Date().toISOString())

await wooks.listen(3000)
```

## Start and stop

`await wooks.listen(…)` starts the server of your framework and takes its arguments. The promise rejects if the server cannot start, for example because the port is in use. `await wooks.close()` stops it.

You can also start the app as before. The pages of the adapters say what you have to do yourself then.

## Tests

`wooks.request('/orders/7')` calls a Wooks route [in process](../fetch). It does not go through your framework: its middleware does not run, and for a route of the framework the result is `null`.

## Next

- [Express](../express), [Fastify](../fastify), [h3](../h3)
- [Comparison](../comparison): what is different about Wooks
