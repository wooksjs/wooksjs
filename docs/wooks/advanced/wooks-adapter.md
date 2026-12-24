# Custom Adapter

An adapter brings events of a new kind to Wooks: jobs from a queue, messages from a broker, a timetable. Its handlers then work like those for HTTP, with routes and composables. This page builds one for jobs.

```bash
npm install wooks @wooksjs/event-core
```

The files are ES modules: `package.json` needs `"type": "module"`, as in the [Quick Start](/wooks/quick-start).

If you want controllers for such events, write an [adapter for Moost](https://moost.org/moost/custom-adapters) instead.

## 1. The event kind

```ts
// jobs.ts
import { createEventContext, current, defineEventKind, slot } from '@wooksjs/event-core'
import type { EventContext } from '@wooksjs/event-core'
import { WooksAdapterBase } from 'wooks'
import type { TWooksHandler, Wooks } from 'wooks'

const jobKind = defineEventKind('JOB', {
  id: slot<string>(),
  payload: slot<unknown>(),
})

export function useJob<T = unknown>(ctx = current()) {
  return { id: ctx.get(jobKind.keys.id), payload: ctx.get(jobKind.keys.payload) as T }
}
```

- An event kind has a name and the values that each event starts with. `slot<T>()` gives such a value its type.
- `useJob()` is the composable for the handlers. It reads the values with `jobKind.keys`.
- `useJob()` is a normal function on purpose. The result of `defineWook()` is [shared with child events](/wooks/child-events), so in a job that was started by another job you would get the outer one.

## 2. The adapter

```ts
// jobs.ts, continued
export class JobsApp extends WooksAdapterBase {
  constructor(wooks?: Wooks | WooksAdapterBase) {
    super(wooks)
  }

  /** Registers a handler. */
  job(path: string, handler: TWooksHandler) {
    return this.on('JOB', path, handler)
  }

  /** Runs the handler for one job. */
  async run(path: string, id: string, payload: unknown, parent?: EventContext) {
    const match = this.wooks.matchRoute('JOB', path)
    if (!match) throw new Error(`No handler for the job ${path}`)

    const options = { ...this.getEventContextOptions(), parent }
    return createEventContext(options, jobKind, { id, payload }, async () => {
      const [handler] = this.wooks.applyRoute('JOB', match)
      return handler()
    })
  }
}
```

- `this.on('JOB', …)` adds a route. The first argument is the method: choose a name that no other adapter uses, and the routes never mix with those of HTTP.
- `matchRoute()` finds the route and changes nothing. So you can refuse an event, or pass it on, before it has a context.
- `createEventContext()` creates the context, puts the start values in it, and runs your function inside. The compiler checks that no value is missing.
- `applyRoute()` stores the parameters for `useRouteParams()` and returns the handlers.
- Return the result of the handler from the function, so that [tracing](/wooks/observability) sees when the event ends.

## 3. Use it

```ts
// main.ts
import { useRouteParams } from '@wooksjs/event-core'
import { JobsApp, useJob } from './jobs.ts'

const jobs = new JobsApp()

jobs.job('/mail/:to', () => {
  const { id, payload } = useJob<{ subject: string }>()
  return `Job ${id}: "${payload.subject}" to ${useRouteParams().get('to')}`
})

console.log(await jobs.run('/mail/ann', '7', { subject: 'Hello' }))
// Job 7: "Hello" to ann
```

The path that you pass to `run()` begins with `/`. The patterns are the same as for HTTP: see [Routing](/webapp/routing).

An error that a handler throws comes out of `run()`. Catch it there and tell your queue that the job failed.

## Start a job from a request

Pass the current event as `parent`. Then a job can read what the request knows, for example with `useCookies()`:

```ts
// server.ts, needs @wooksjs/event-http too
import { current } from '@wooksjs/event-core'
import { createHttpApp, useCookies } from '@wooksjs/event-http'
import { JobsApp, useJob } from './jobs.ts'

const http = createHttpApp()
const jobs = new JobsApp(http)

jobs.job('/mail/:to', () => `Job ${useJob().id} for session ${useCookies().getCookie('sid')}`)
http.post('/orders', () => jobs.run('/mail/ann', '8', { subject: 'Hello' }, current()))

http.listen(3000)
```

`new JobsApp(http)` is about something else: both use [one router](/wooks/shared-router). It does not connect the events. Without `parent`, `useCookies()` in the job throws `Key "http.req" is not set`.

## Observability (`ContextInjector`)

An event that you start with `createEventContext()` and an event kind is seen by tracing without any further work. See [Trace events](/wooks/observability).

## Next

- [Core API](/wooks/api): `WooksAdapterBase`, `Wooks` and the functions used here
- [Event context](/wooks/advanced/wooks-context): the reference of the context
- [Child events](/wooks/child-events): what a job sees of the request
