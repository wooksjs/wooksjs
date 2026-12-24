# Start from HTTP

A workflow does nothing until your code starts it: in a route, a command, a job or a test. This page shows a route that starts a run and answers with its result.

If the run waits for forms or email links, use [Forms over HTTP](./outlets). One route there starts, stores and resumes for you.

## Pass data to the run

```bash
npm install @wooksjs/event-http @wooksjs/http-body @wooksjs/event-wf @wooksjs/event-core
```

```ts
import { randomUUID } from 'node:crypto'
import { createHttpApp, HttpError, useRequest } from '@wooksjs/event-http'
import { createWfApp } from '@wooksjs/event-wf'
import { useBody } from '@wooksjs/http-body'

interface Order {
  id: string
  items: string[]
  total: number
  clientIp?: string
  source?: string
}

const wf = createWfApp<Order>()
wf.step('sum', {
  handler: (order) => {
    order.total = order.items.length * 10
  },
})
wf.flow('order', ['sum'])

const http = createHttpApp()

http.post('/orders', async () => {
  const { items } = await useBody().parseBody<{ items: string[] }>()
  if (!Array.isArray(items)) throw new HttpError(400, 'items is missing')
  const clientIp = useRequest().getIp()
  const { state } = await wf.start('order', { id: randomUUID(), items, total: 0, clientIp })
  return { id: state.context.id, total: state.context.total }
})

http.listen(3000)
```

- **Choose the flow in your code**, not by a name from the request. Otherwise a client can start every flow of the app.
- **Build the first context yourself.** Do not pass the body on as a whole: a client could set `paid: true`.
- **Answer with single fields**, not with the whole context. It may hold what the client must not see.
- **An error of a step** is the answer: an `HttpError` with its status, any other error as a 500.
- **An unknown flow id** makes `start()` reject with `Unknown schemaId: …`.

The steps know nothing about HTTP. So the same flow runs from a command or a job, and in a [test](./testing) without a server.

## Read the request in a step

A run does not know the request that started it. If a step calls something like `useRequest()`, it fails with `Key "http.req" is not set`. Pass the event on with `current()`:

```ts
import { current } from '@wooksjs/event-core'
import { useHeaders } from '@wooksjs/event-http'

wf.step('source', {
  handler: (order) => {
    order.source = useHeaders()['user-agent']
  },
})

wf.flow('quick-order', ['source'])

http.post('/quick-orders', async () => {
  const order = { id: randomUUID(), items: ['Keyboard'], total: 0 }
  const { state } = await wf.start('quick-order', order, { eventContext: current() }) // [!code focus]
  return { id: state.context.id }
})
```

The run is now a [child](/wooks/child-events) of the request. What the request has loaded already, such as the user of a composable of your own, is not loaded again.

- A step can also change the answer: a status or a header that it sets with `useResponse()` is sent to the client.
- The route keeps its own parameters: `useRouteParams()` in it gives the same as before.
- `result.resume()` and `result.retry()` do not keep `eventContext`. Call `wf.resume(result.state, { input, eventContext: current() })`.
- A [trigger](./outlets) passes the request on by itself.

::: warning After a pause it is another request
Perhaps it even comes from another person. What a step needs from the first request belongs in the context.
:::

## Which way to choose

| | Pass data | Pass the event |
|---|---|---|
| The run waits and goes on in another request | yes | only for facts about the current request |
| The flow also runs from a command or a job | yes | no |
| Many steps need the user or the headers | | yes |
| Tests | need only a context | need a request |

You can combine both.

## If the run waits

`result.finished` is then `false`, and you have two ways:

- [Forms over HTTP](./outlets): the ready route, with tokens, expiry and a store. Use this one unless you have a reason not to.
- Routes of your own: [store the state](./input-and-resume#store-the-state-and-resume-later) under an id and resume it in a second route. Follow the rules there. Above all, never send the state to the client, and take it out of your store in one atomic operation, or two requests at the same moment run the step twice.

## Next

- [Forms over HTTP](./outlets)
- [Composables](./composables): what else a step can call.
- [Errors and retries](./errors)
