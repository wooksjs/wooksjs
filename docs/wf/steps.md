# Steps

A step is one piece of work: a function with an id. A [flow](./flows) says when it runs.

```ts
import { createWfApp } from '@wooksjs/event-wf'

interface Order {
  id: string
  total: number
  address?: string
  reserved?: boolean
}

const wf = createWfApp<Order>()

wf.step('reserve', {
  handler: async (order) => {
    await reserveGoods(order.id)
    order.reserved = true
  },
})

wf.flow('checkout', ['reserve'])
```

`reserveGoods()` stands for your own code. The type `Order` is the type of the context, so `order` is typed in every handler. Any number of flows can use the same step.

## What a step gets

```ts
wf.step('address', {
  handler: (order, input?: { address?: string }) => {
    if (!input?.address) return { inputRequired: { fields: ['address'] } }
    order.address = input.address
  },
})
```

1. The **context** is the object that belongs to the run. All steps share it: what one step changes, the next one sees. You pass the first version to `wf.start()`, and find the last one in `result.state.context`.
2. The **input** is the answer the run was started or resumed with. It goes [to one step only](./input-and-resume#who-gets-the-input), so copy into the context what later steps need.

The type of the input is a wish, not a check. If it comes from a client, check it.

A function that a step calls can read both with [`useWfState()`](./composables), without arguments.

::: tip Keep the context plain
While a run waits, its state is stored as JSON. A `Date` comes back as a string, and a `Map` or an instance of a class loses its content. Store strings, numbers, booleans, arrays and plain objects.
:::

## What a step returns

| A step | The run |
|---|---|
| returns nothing | goes on with the next step |
| returns `{ inputRequired: … }` | [waits for input](./input-and-resume) |
| returns `outletHttp(…)` or `outletEmail(…)` | waits for the answer to a [form](./outlets) or an [email](./email-links) |
| throws or returns a `StepRetriableError` | [stops at this step](./errors#stop-and-try-again-later), which can run again |
| throws any other error | [fails](./errors#fail-the-run): `start()` or `resume()` rejects |

Any other value is ignored, also a plain `Error` that is returned and not thrown. To pass data on, write it into the context.

## Steps with parameters

An id may hold parameters, written as in a [route](/webapp/routing#patterns). Read them with `useRouteParams()`:

```ts
import { useRouteParams } from '@wooksjs/event-wf'

wf.step('notify/:channel(email|sms)', {
  handler: (order) => {
    const channel = useRouteParams().get('channel')
    console.log(`Order ${order.id}: sending an ${channel}`)
  },
})

wf.flow('ship', ['notify/email', 'notify/sms'])
```

In the flow you write the real value. A value that does not fit, such as `notify/fax`, is refused when the flow is registered: `Step "/notify/fax" not found.`

A step with a plain id wins over a pattern that also fits: with a step `notify/email` of its own, only `notify/sms` runs the step above.

The flow can have [parameters too](./flows#flows-with-parameters). `useRouteParams()` in a step gives only those of the step.

## Each id only once

If two steps have the same id, the first one wins and the log has a warning:

```
WF step "reserve" registered more than once — the first registration wins. …
```

This also happens between two apps, because apps that you create without a further argument [share one router](/wooks/shared-router). It is most likely in [tests](./testing#one-app-per-test).

### Fail loudly with `strictStepIds`

This turns the warning into an error, which is a good setting for CI:

```ts
const wf = createWfApp<Order>({ strictStepIds: true })
```

```
WF step "reserve" already registered. Step ids must be unique (strictStepIds enabled).
```

## String handlers

A handler can also be a text with a JavaScript expression. Then a step can be stored in a database, next to the flows that use it:

```ts
wf.step('add-shipping', { handler: 'ctx.total += 5' })

wf.step('check-total', {
  handler: 'ctx.total < 0 ? new StepRetriableError(new Error("Negative total")) : undefined',
})
```

By name, the text can use `ctx` (the context), `input`, `StepRetriableError` and what JavaScript itself has, such as `Math` and `JSON`. It has no imports and no composables, and names such as `console`, `process` and `fetch` are `null` in it. It is one expression, without `if` or `throw`, so it returns the `StepRetriableError` instead of throwing it.

::: danger Never build a handler from user input
The text runs as JavaScript in your process, and it can reach everything your process can. There is no sandbox. The same is true for [conditions written as text](./flows#conditions-as-text). Take them only from people who may also change your code.
:::

## Next

- [Flows](./flows): conditions and loops.
- [Input and resume](./input-and-resume): wait for an answer.
- [Errors and retries](./errors): what happens when a step fails.
