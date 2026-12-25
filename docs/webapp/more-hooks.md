# HTTP Composables of Your Own

Three examples to start from. How `defineWook()` and `cached()` work is explained in [Write your own composables](/wooks/custom-composables).

## The user who is logged in

`requireUser()` gives the user or refuses the request. The session is looked up once per request, however many functions ask.

```ts
// user.ts
import { cached, current } from '@wooksjs/event-core'
import { HttpError, useCookies } from '@wooksjs/event-http'

interface User {
  name: string
  role: 'customer' | 'admin'
}

// in a real app: your database
const sessions = new Map<string, User>([['session-of-ada', { name: 'Ada', role: 'admin' }]])

const userSlot = cached(async (ctx) => {
  const id = useCookies(ctx).getCookie('session')
  return id ? sessions.get(id) : undefined
})

export async function requireUser(role?: User['role'], ctx = current()) {
  const user = await ctx.get(userSlot)
  if (!user) throw new HttpError(401, 'Log in first')
  if (role && user.role !== role) throw new HttpError(403, 'You may not do this')
  return user
}
```

```ts
// app.ts
import { createHttpApp } from '@wooksjs/event-http'
import { requireUser } from './user.ts'

const app = createHttpApp()

app.get('/account', async () => {
  const { name } = await requireUser()
  return { name }
})

app.delete('/orders/:id', async () => {
  await requireUser('admin')
  // …
})
```

::: warning
- Call it at the beginning of each handler that needs it. A handler that forgets it is open to everybody.
- Do not take a name from the request without a proof. `useAuthorization().basicCredentials()` only reads what the client has written: compare the password too.
:::

You do not have to write the sign-in yourself. Aooth stores passwords and keeps sessions, also [without a framework](https://aooth.moost.org/auth/plain-node).

## Pages of a list

This composable reads `?page=2&size=50` and refuses what makes no sense:

```ts
import { defineWook } from '@wooksjs/event-core'
import { createHttpApp, HttpError, useUrlParams } from '@wooksjs/event-http'

export const usePaging = defineWook((ctx) => {
  const query = useUrlParams(ctx).params()
  const read = (name: string, fallback: number, max: number) => {
    const value = Number(query.get(name) ?? fallback)
    if (Number.isInteger(value) && value >= 1 && value <= max) return value
    throw new HttpError(400, `${name} must be a number from 1 to ${max}`)
  }
  const page = read('page', 1, 10_000)
  const size = read('size', 20, 100)
  return { page, size, offset: (page - 1) * size }
})

const app = createHttpApp()

app.get('/orders', () => {
  const { size, offset } = usePaging()
  return { sql: `SELECT * FROM orders LIMIT ${size} OFFSET ${offset}` } // your query
})
```

## A header that many functions add to

Browsers show the header `Server-Timing` in their developer tools. Every function can measure its own part:

```ts
import { defineWook } from '@wooksjs/event-core'
import { createHttpApp, useResponse } from '@wooksjs/event-http'
import { listOrders } from './orders.ts'

export const useTiming = defineWook((ctx) => {
  const response = useResponse(ctx)
  const parts: string[] = []
  return {
    async measure<T>(name: string, work: () => Promise<T>) {
      const start = performance.now()
      try {
        return await work()
      } finally {
        parts.push(`${name};dur=${(performance.now() - start).toFixed(1)}`)
        response.setHeader('server-timing', parts.join(', '))
      }
    },
  }
})

const app = createHttpApp()

app.get('/orders', () => useTiming().measure('db', () => listOrders(1)))
// server-timing: db;dur=12.4
```

## The request itself {#http-context-access}

The composables of `@wooksjs/event-http` cover what is in a request. If you need its [event context](/wooks/advanced/wooks-context), `current()` gives it, and so does `useHttpContext()`. The values that every HTTP event starts with are in `httpKind.keys`:

| Key | |
|---|---|
| `httpKind.keys.req` | the `IncomingMessage` of Node.js, the same as `useRequest().raw` |
| `httpKind.keys.response` | the [response](./composables/response). `undefined` for the request that opens a WebSocket |
| `httpKind.keys.requestLimits` | the [body limits](./body-limits) of the app |

To find out whether your code runs in an HTTP event, ask `ctx.has(httpKind.keys.req)`. In a [child event](/wooks/child-events) of a request it is `true` too, because it sees its parent: in a WebSocket message, or in a workflow to which you have passed the request.

## Next

- [Testing](./testing#one-composable)
- [Child events](/wooks/child-events)
