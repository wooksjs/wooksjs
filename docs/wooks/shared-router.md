# Several Apps in One Process

Apps that you create without a further argument share one router. For an HTTP server and a command-line app in one program that is fine. Two HTTP apps, as they often appear in tests, get in each other's way: a route that both have is answered by the app that registered it first.

## Give each app its own router

```bash
npm install wooks @wooksjs/event-http
```

```ts
import { createHttpApp } from '@wooksjs/event-http'
import { Wooks } from 'wooks'

const shop = createHttpApp({}, new Wooks())
const admin = createHttpApp({}, new Wooks())

shop.get('/', () => 'Shop')
admin.get('/', () => 'Admin')

shop.listen(3000)
admin.listen(3001)
```

The second argument is the router, an instance of `Wooks`. The functions for commands and workflows, `createCliApp()` and `createWfApp()`, take it in the same place, and `createWsApp()` as its first argument.

`new Wooks()` has its own options: `logger`, see [Logging](/wooks/advanced/logging#more-than-one-app), and `router`, see [Router options](/webapp/routing#router-options). Options for the router or the logger that you give to an app do not change a `Wooks` that already exists.

## Share one router on purpose

Pass the same `Wooks`, or simply the other app:

```ts
import { createHttpApp } from '@wooksjs/event-http'
import { createWfApp } from '@wooksjs/event-wf'

const http = createHttpApp()
const workflows = createWfApp({}, http)
```

Requests, messages, commands and workflow steps do not collide: the request `GET /start` and the command `start` are different routes.

## The warning

```text
Route "GET /users/:id" is already registered by another app on the shared router: the first registration serves it, and this app's handler only runs after it. …
```

An app without a router of its own logs this, once, when it registers a route that another app has already. "Runs after it" means for HTTP: only when the first handler throws.

- `/users/:id` and `/users/:uid` are the same route. `/users/:id(\\d+)` is a different one, even if both match an address.
- An app that registers a route twice itself gets no warning. That builds a [chain of handlers](/webapp/errors#multiple-handlers-on-one-route).
- Workflows have a warning of their own for [ids used twice](/wf/steps).

## Start fresh in tests

Create each app with `new Wooks()`, or forget the shared router before each test:

```ts
import { createHttpApp } from '@wooksjs/event-http'
import { beforeEach } from 'vitest'
import { clearGlobalWooks } from 'wooks'

let app: ReturnType<typeof createHttpApp>

beforeEach(() => {
  clearGlobalWooks()
  app = createHttpApp()
})
```

Apps that exist already keep the old router. `getGlobalWooks()` gives you the shared one.
