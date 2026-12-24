# Write Your Own Composables

A composable of your own finds out something about the current event, once, for everybody who asks: the user, the tenant, a database transaction. Handlers and services then call it and need no arguments.

```bash
npm install @wooksjs/event-core @wooksjs/event-http
```

The composables come from `event-core`. The examples are for HTTP, so they need `event-http` too.

## The first one

```ts
// tenant.ts
import { defineWook } from '@wooksjs/event-core'
import { HttpError, useHeaders } from '@wooksjs/event-http'

export const useTenant = defineWook((ctx) => {
  const id = useHeaders(ctx)['x-tenant']
  if (typeof id !== 'string') throw new HttpError(400, 'Header x-tenant is missing')
  return { id, isTest: id.startsWith('test-') }
})
```

```ts
// app.ts
import { createHttpApp } from '@wooksjs/event-http'
import { useTenant } from './tenant.ts'

const priceFactor = () => (useTenant().isTest ? 0 : 1)

const app = createHttpApp()
app.get('/price', () => ({ tenant: useTenant().id, price: 100 * priceFactor() }))
app.listen(3000)
```

- Your function runs when `useTenant()` is called for the first time in an event. All later calls in this event get the same object.
- If nobody calls it, it does not run.
- If it throws, that is remembered too: each later call in this event throws the same error.
- `ctx` is the [event context](/wooks/advanced/wooks-context). Pass it on to the composables you use inside. Without it they find the current event themselves, which gives the same result here and is needed only [in other places](#callbacks-of-other-events).

## Load something only when it is needed

`cached()` holds one value per event. Combined with a composable, callers decide what they pay for: here `sessionId` is cheap, and `load()` asks the database.

```ts
// user.ts
import { cached, defineWook } from '@wooksjs/event-core'
import { useCookies } from '@wooksjs/event-http'

async function findUserBySession(sessionId: string) {
  return { name: 'Ada', sessionId } // your database query
}

const user = cached(async (ctx) => {
  const sessionId = useCookies(ctx).getCookie('sid')
  return sessionId ? findUserBySession(sessionId) : undefined
})

export const useUser = defineWook((ctx) => ({
  sessionId: useCookies(ctx).getCookie('sid'),
  load: () => ctx.get(user),
}))
```

`await useUser().load()` runs the query once per event, also when several functions call it at the same moment: they all get the same promise. A promise that fails is kept as well, so a failed query is not repeated in the same event.

## One result per argument

`cachedBy()` does the same for a function with an argument. If a page needs product 5 in three places, it is loaded once:

```ts
// product.ts
import { cachedBy } from '@wooksjs/event-core'

export const loadProduct = cachedBy(async (id: number) => {
  return { id, name: `Product ${id}` } // your database query
})
```

Call it as a normal function: `await loadProduct(5)`. The context is the second argument of your function, if you need it: `cachedBy(async (id: number, ctx) => …)`.

Arguments are compared like the keys of a `Map`: use strings or numbers, because two objects with the same content are different keys. If your function throws directly, nothing is kept and the next call tries again. A promise that fails is kept.

## Keep a value that changes

Variables inside your function belong to one event, so they can hold what you collect during it:

```ts
// audit.ts
import { defineWook } from '@wooksjs/event-core'

export const useAudit = defineWook(() => {
  const notes: string[] = []
  return { notes, add: (note: string) => notes.push(note) }
})
```

If the value comes from somewhere else, for example from a handler that opens a transaction, declare a `key()` and set it:

```ts
// transaction.ts
import { current, defineWook, key } from '@wooksjs/event-core'

interface Transaction {
  query(sql: string, values: unknown[]): Promise<unknown>
}

const transaction = key<Transaction>('db.transaction')

export function setTransaction(value: Transaction) {
  current().set(transaction, value)
}

export const useTransaction = defineWook((ctx) => ({
  get: () => ctx.get(transaction),
  isOpen: () => ctx.has(transaction),
}))
```

`current()` gives you the context of the current event. Reading a key that was never set throws `Key "db.transaction" is not set`, so ask `ctx.has()` first if it is optional.

::: warning Never in a variable of the module
A `let user` at the top of a file is shared by all events that run at the same time: one request would see the user of another. Keep everything about an event in a composable or a key.
:::

## Which one to use

| | Gives | Use it for |
|---|---|---|
| `defineWook(fn)` | a composable | nearly everything |
| `cached(fn)` | a slot, read with `ctx.get(slot)` | a value inside a composable that not every caller needs |
| `cachedBy(fn)` | a function with one argument | loading by id |
| `key<T>(name)` | a slot, read and written with `ctx.get()` and `ctx.set()` | a value that others set |

## What goes wrong

**`[Wooks] No active event context`**: the composable was called outside an event, for example at the top of a module or in the constructor of an object that lives as long as the app. Call it in the handler or in a function the handler calls. Where code runs both inside and outside of events, `tryGetCurrent()` gives the context or `undefined`.

**`Circular dependency detected for "cached:12"`**: two of your functions need each other's result.

### Callbacks of other events

After an `await`, in a timer or in a promise you are still in the same event. A listener on an object that several events share, such as an event emitter, runs in the event that calls `emit()`. Take the context before, and pass it:

```ts
import { EventEmitter } from 'node:events'
import { current } from '@wooksjs/event-core'
import { useTenant } from './tenant.ts'

const stock = new EventEmitter()

export function watchStock() {
  const ctx = current()
  stock.once('empty', () => console.log(`Tell ${useTenant(ctx).id}`))
}
```

## Test it

`createEventContext()` runs a function inside an event of its own:

```ts
import { createEventContext } from '@wooksjs/event-core'
import { expect, it } from 'vitest'
import { useAudit } from './audit.ts'

it('collects notes', () => {
  createEventContext({ logger: console }, () => {
    useAudit().add('price changed')
    expect(useAudit().notes).toEqual(['price changed'])
  })
})
```

A composable that reads the request needs an HTTP event: see [Testing](/webapp/testing).

## Next

- [HTTP composables of your own](/webapp/more-hooks): more examples
- [Child events](/wooks/child-events): what a composable gives in a WebSocket message or a workflow
- [Type safety](/wooks/type-safety)
