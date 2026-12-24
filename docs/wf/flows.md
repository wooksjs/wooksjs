# Flows

A flow lists [steps](./steps) and says when each one runs. This one has a condition, an early end and a loop:

```ts
import { createWfApp } from '@wooksjs/event-wf'

interface Order {
  total: number
  attempts: number
  approved?: boolean
  paid?: boolean
}

const wf = createWfApp<Order>()

for (const id of ['reserve', 'approve', 'release', 'tell-support']) {
  wf.step(id, { handler: () => console.log(id) }) // your steps
}
wf.step('charge', {
  handler: (order) => {
    order.attempts++
  },
})

wf.flow('checkout', [
  'reserve',
  { condition: (order) => order.total > 1000, id: 'approve' },
  { break: (order) => order.approved === false }, // refused: end here
  { while: (order) => !order.paid && order.attempts < 3, steps: ['charge'] },
  { condition: (order) => !order.paid, steps: ['release', 'tell-support'] },
])

await wf.start('checkout', { total: 30, attempts: 0 })
```

Register the steps before the flow. An id that no step has throws at once: `Step "/chrage" not found.` The second registration of a flow id in one app throws as well: `Workflow schema with id "checkout" already registered.`

The parts are explained one by one below.

## Run a step under a condition

```ts
{ condition: (order) => order.total > 1000, id: 'approve' }
```

The function gets the context. If the condition does not hold, the step is skipped and the run goes on with the next item. A condition may be `async`.

## Group steps

Put steps in `steps` to give them one condition:

```ts
{ condition: (order) => !order.paid, steps: ['release', 'tell-support'] }
```

The condition is checked once, before the group. Groups can hold groups.

## Loops

```ts
{ while: (order) => !order.paid && order.attempts < 3, steps: ['charge'] }
```

The condition is checked before each round. The steps must change something that ends the loop.

A loop may run 10,000 rounds without a pause. One more fails the run, so that a loop that never ends cannot hang the server. Change the limit with `maxRounds` next to `while`. After a pause the count starts again.

### Leave a loop, a group or the flow

`break` and `continue` are items of their own, with a condition:

```ts
wf.flow('pack', [
  {
    while: (box) => box.items.length > 0,
    steps: [
      'pack-item',
      { break: (box) => box.full }, // leave the loop
      { continue: (box) => box.plain }, // no label: go to the next round
      'print-label',
    ],
  },
  'close-box',
])
```

Both act on the `steps` list they stand in:

- In a loop, `break` ends the loop and `continue` starts the next round.
- In a group inside a loop, both end only that group. The round goes on after it.
- At the top level, `break` ends the flow. The run counts as finished.

## Give a step its input

A flow can pass an input to a step, for example to use one step in two ways:

```ts
wf.step('discount', {
  handler: (order, input?: { percent: number }) => {
    order.total -= (order.total * (input?.percent ?? 0)) / 100
  },
})

wf.flow('member-price', ['load-prices', { id: 'discount', input: { percent: 5 } }])
```

::: warning The caller can replace it
If the step also gets an input from `start()` or `resume()`, that one wins. Two objects are merged, field by field. So the input in the flow is not safe for the first step of a run, nor for a step that waits: behind a [trigger](./outlets), a client could send `{ "percent": 100 }`. Keep prices and permissions out of it. Let the step read them from your own data.
:::

This input arrives only as the second argument of the handler. `useWfState().input()` does not have it.

## Conditions as text

Every condition can also be a text with an expression. The fields of the context are its variables:

```ts
{ condition: 'total > 1000', id: 'approve' }
```

With text only, a flow is plain JSON and can be stored in a database. Two things to know:

- A field that the context does not have is an error, not `false`: `total is not defined`, and the run fails. Give every field you name a value when you start the run.
- The text runs as JavaScript, with [the same danger](./steps#string-handlers) as a handler. Never build it from user input.

## Shorter step ids

The third argument is put before the ids:

```ts
wf.flow('return', ['check', 'refund', '/notify/email'], 'returns')
```

This runs `returns/check` and `returns/refund`. An id that begins with `/` stays as it is.

## Flows with parameters

A flow id may hold parameters, like that of a step. The steps read them with `flowParams()`:

```ts
import { useWfState } from '@wooksjs/event-wf'

wf.step('write', {
  handler: () => {
    const { format } = useWfState().flowParams<{ format: string }>()
    console.log(`Writing ${format}`)
  },
})

wf.flow('export/:format', ['write'])

await wf.start('export/csv', { total: 0, attempts: 0 })
```

They are stored with the state, so they are still there after a pause. The id of such a run is the registered one: `result.state.schemaId` is `export/:format`. To ask which flow an id would start, without running anything, call `await wf.resolveSchemaId('export/csv')`.

## Run code before the steps

The fourth argument is a function that runs before the steps, at every `start()` **and** at every `resume()`:

```ts
wf.flow('report', ['collect', 'send'], '', async () => {
  const { ctx, resume } = useWfState()
  if (resume) return // the context has it already
  ctx<Report>().number = await nextReportNumber()
})
```

Composables work in it, and it may be `async`. If it throws, no step runs and the run fails. Without the check of `resume`, each answer would give the report another number.

## What a resume checks again

When a waiting run goes on, the conditions around the waiting step are not checked again. See [Input and resume](./input-and-resume#what-happens-at-a-resume).

## Next

- [Input and resume](./input-and-resume): wait for an answer inside a flow.
- [Spies and cleanup](./observe): see which conditions held.
- [All forms of an item](./api#tworkflowschema-t).
