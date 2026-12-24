# Composables

In a step you can call [composables](/wooks/), and so can every function that the step calls. So a helper finds the current run without getting it as an argument:

```ts
import { createWfApp, useLogger, useWfState } from '@wooksjs/event-wf'

interface Order {
  id: string
  customerId: string
  total: number
}

const wf = createWfApp<Order>()

function note(text: string) {
  const { ctx, stepId } = useWfState() // the run that calls
  useLogger().info(`${ctx<Order>().id} ${stepId()}: ${text}`)
}

wf.step('charge', { handler: () => note('charging') })

wf.flow('checkout', ['charge'])

await wf.start('checkout', { id: 'A-1', customerId: 'C-7', total: 30 })
// logs "A-1 /charge: charging"
```

## What there is

| Composable | Gives |
|---|---|
| [`useWfState()`](./api#usewfstate) | the context, the input, the ids and parameters of the run |
| `useRouteParams()` | the [parameters of the step](./steps#steps-with-parameters) |
| `useLogger()` | the [logger](/wooks/advanced/logging) |
| `useLocale()` | the [language](/wooks/generic-wooks#uselocale) |
| `useEventId()` from `@wooksjs/event-core` | an id for this `start()` or `resume()`. After a pause it is another one |
| [`useWfFinished()`](./outlets#finish) | sets the last answer of a run behind a trigger |
| [`useWfStrategy()`](./outlets-api#usewfstrategy) | changes where the state is stored, or renews the token |
| [`useWfOutlet()`](./outlets-api#usewfoutlet) | the outlets of the trigger |

Outside of any event they throw `[Wooks] No active event context`. In an HTTP handler, which is an event but not a run, `useWfState()` throws `Key "WF.schemaId" is not set`.

Composables for HTTP, such as `useHeaders()`, work if the run [knows its request](./http-integration#read-the-request-in-a-step).

## What is lost at a pause

A composable [of your own](/wooks/custom-composables) keeps its data for one event, and one event is one `start()` or one `resume()`. When the run waits, this data is gone. Only the context is stored.

| Keep it in | Lives | Use it for |
|---|---|---|
| the context | until the run ends | everything a later step needs: answers, errors to show, an audit trail, emails still to be sent |
| a composable | until the run waits or ends | what can be loaded again: a customer record, a price list, a database connection |

So a composable that loads something is safe. It is loaded once before the pause, and once more after it if it is needed:

```ts
import { cachedBy } from '@wooksjs/event-core'

const loadCustomer = cachedBy(async (id: string) => customers.findById(id))

wf.step('charge-customer', {
  handler: async (order) => {
    const customer = await loadCustomer(order.customerId) // one query for all steps
    await payments.charge(customer.card, order.total)
  },
})
```

`customers` and `payments` stand for your own services.

::: warning A list that you collect belongs in the context
If one step collects errors in a composable and the next step asks the customer to correct them, the list is empty after the answer, and the wrong data passes. Check the input in the step that asks for it, or write the errors into the context.
:::

## A run inside a run

A step can start another run. Each run has its own context, input and answer: `useWfState()` always gives the run that the calling step belongs to.

If you pass `eventContext: current()` to the inner run, it can read the composables that the outer run has already used. So do not keep facts about **one run** in a composable of your own: read them from `useWfState()` each time.

## Next

- [Start from HTTP](./http-integration): read the request in a step.
- [Write your own composables](/wooks/custom-composables)
- [Input and resume](./input-and-resume): what is stored while a run waits.
