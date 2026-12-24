# Errors and Retries

A step that throws fails the run. A step that throws `StepRetriableError` stops it at this step, and the step can run again later.

## Fail the run

Any ordinary error makes `start()` or `resume()` reject with that error:

```ts
wf.step('charge', {
  handler: (order) => {
    if (!order.customerId) throw new Error('The order has no customer')
  },
})
```

```ts
try {
  await wf.start('checkout', { total: 30 })
} catch (error) {
  // the run is over
}
```

You get no state back, so this run cannot go on. If it was a `resume()`, you can go back to the last pause: resume the text that you had loaded from your store. Use an ordinary error for what a second try would not change: a missing setting, wrong data, a bug.

## Stop, and try again later

Use `StepRetriableError` when a second try can work: a service does not answer, a card was declined.

```ts
import { createWfApp, StepRetriableError } from '@wooksjs/event-wf'
import { CardDeclined, payments } from './payments.ts'

interface Order {
  total: number
  customerId?: string
  paid?: boolean
}

const wf = createWfApp<Order>()

wf.step('charge', {
  handler: async (order, input?: { card?: string }) => {
    try {
      await payments.charge(order.total, input?.card)
    } catch (error) {
      if (!(error instanceof CardDeclined)) throw error // fails the run
      throw new StepRetriableError( // [!code focus]
        error, // what went wrong [!code focus]
        [{ code: 'CARD_DECLINED' }], // details for the caller [!code focus]
        { fields: ['card'] }, // what the next try needs [!code focus]
      ) // [!code focus]
    }
    order.paid = true
  },
})

wf.flow('checkout', ['charge'])
```

Only the first argument is needed. A fourth one, `expires`, is a [deadline](./input-and-resume#set-a-deadline) in milliseconds. A step may also return the error instead of throwing it.

Now `start()` does not reject. The result is not finished and has an `error`:

```ts
{
  finished: false,
  error: CardDeclined('Card declined'),
  errorList: [{ code: 'CARD_DECLINED' }],
  inputRequired: { fields: ['card'] },
  stepId: 'charge',
  state: { schemaId: 'checkout', context: { total: 30 }, indexes: [0] },
  retry: [Function],
}
```

Go on as after a [pause](./input-and-resume): store the state and resume it with a new input. The failed step runs again, and the steps before it do not.

```ts
const result = await wf.start('checkout', { total: 30 })

if (!result.finished && result.error) {
  const next = await wf.resume(result.state, { input: { card: '4111 …' } })
}
```

`result.retry(input)` does the same while you still have the result object. A result with an `error` has `retry` and no `resume`. You can try as often as you like, so count the tries yourself if there must be a limit.

What the step had changed in the context before it failed stays changed. Write the context after the call that can fail, as above.

Wooks does not try again by itself. To wait between tries, run `resume()` from a timer or a job queue. Do not use `expires` for that: it says when the run is thrown away, not when to try again.

## In a run started by a form

Behind a [trigger](./outlets), the retriable error becomes an answer to the client, and the same token runs the failed step again. An ordinary error ends the run. See [Failed requests](./failures).

Leave out the third argument there, or pass `outletHttp(form)`: any other value answers 500.

## Which one to use

| What happened | What to do |
|---|---|
| A bug, a missing setting, broken data | throw an ordinary error |
| Another service does not answer | `StepRetriableError` |
| Too many requests to a service | `StepRetriableError`, and resume later from a job |
| A card was declined, an input is wrong | `StepRetriableError` with `inputRequired`; behind a trigger, [show the form again](./outlets#ask-again-when-the-input-is-wrong) |

## Next

- [Spies and cleanup](./observe): log every step that fails.
- [Failed requests and transactions](./failures): the token of a run after an error.
