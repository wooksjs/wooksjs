# Input and Resume

A step can stop the run and wait for an answer: from a person, another service, or a job that runs at night. You store the state, and when the answer is there, you resume the run where it stopped.

For a process that is filled in through web forms or email links, use [Forms over HTTP](./outlets) instead. It does the storing and resuming of this page for you.

## Wait for input

Return an object with `inputRequired`:

```ts
import { createWfApp } from '@wooksjs/event-wf'

interface Order {
  id: string
  address?: string
  giftText?: string
}

const wf = createWfApp<Order>()

wf.step('address', {
  handler: (order, input?: { address?: string }) => {
    if (!input?.address) return { inputRequired: { fields: ['address'] } } // [!code focus]
    order.address = input.address
  },
})

wf.step('ship', {
  handler: (order) => console.log(`Shipping to ${order.address}`),
})

wf.flow('delivery', ['address', 'ship'])
```

Put anything into `inputRequired` that tells the caller what you need: `true`, a list of fields, a description of a form. Wooks passes it on as it is. It must not be `false`, `0`, `null` or an empty string: with those the run does not wait.

If a step always needs an input, declare it instead. The handler then runs only when there is one:

```ts
wf.step('gift-text', {
  input: 'text', // the inputRequired of this step
  handler: (order, input) => {
    order.giftText = input
  },
})
```

Only a missing input makes such a step wait. `false`, `0` or an empty string count as an answer, and nothing checks the content. TypeScript gives the answer the type of the description, here a string. If the two differ, write `wf.step<any>(…)` and declare the type in the handler.

::: warning Not behind a trigger
In a run started by [Forms over HTTP](./outlets), ask with `outletHttp()`. Both forms of this section answer 500 there.
:::

## Read the result

`start()` gives you a result that is not finished:

```ts
const result = await wf.start('delivery', { id: 'A-1' })
```

```ts
{
  finished: false,
  inputRequired: { fields: ['address'] },
  stepId: 'address',
  state: { schemaId: 'delivery', context: { id: 'A-1' }, indexes: [0] },
  resume: [Function],
}
```

If you still have this object, for example in a script, go on with `result.resume(input)`:

```ts
if (result.resume) {
  const done = await result.resume({ address: '1 Main St' })
  console.log(done.finished) // true
}
```

## Store the state and resume later

The answer often comes in another request, on another day or in another process. Then store `result.state`. It is plain data: write it as JSON, whole and unchanged, under an id of your own.

```ts
if (!result.finished) {
  await db.pausedOrders.insert({ id: orderId, userId, state: JSON.stringify(result.state) })
}
```

When the answer is there, load the state and resume:

```ts
const row = await db.pausedOrders.takeById(orderId) // read and delete in one operation
const next = await wf.resume(JSON.parse(row.state), { input: { address: '1 Main St' } })
```

Here `db` stands for your own database.

- **Use a state once.** If two requests read the same state, both runs go on, and the customer pays twice. Read and delete in one operation, such as `DELETE … RETURNING`.
- **Store text, not the object.** A run changes the object that it gets. Resumed a second time, the same object goes on somewhere else, and after the end of the run it starts from the beginning.
- **Check who resumes.** Compare the stored `userId` with the user of the request.
- **Store the new state** if the run waits again, for example because the next step also has a question.
- **Do not reorder a flow while runs wait.** The state holds the position in the flow, not the name of the step. If you put a step before the waiting one, stored runs go on at the wrong step. Register the changed flow under a new id, and keep the old one until its runs are over.

::: danger Never take the state from the client
The state decides which flow goes on, at which step and with which data. A client that can send a state can skip the payment or change the amount. Send the client an id, and keep the state on the server. Where you do not want to store anything, let [Forms over HTTP](./outlets) send it as an [encrypted token](./state#keep-the-state-in-the-token).
:::

## Ask several questions

Give each question its own step. The run waits at each of them in turn:

```ts
wf.flow('gift', ['address', 'gift-text', 'ship'])

const first = await wf.start('gift', { id: 'A-1' })
const second = await wf.resume(first.state, { input: { address: '1 Main St' } })
const last = await wf.resume(second.state, { input: 'Happy birthday' })
console.log(last.finished) // true
```

## What happens at a resume

- The waiting step runs again, from its first line, now with the input. Do nothing before `if (!input)` that must not happen twice.
- The steps before it do not run again.
- The conditions around the waiting step are not checked again: neither its own, nor the `condition` or `while` of its group. The steps after it check theirs as usual.
- `resume()` without an input runs the step again too, and it asks again.

## Who gets the input

The input of a `start()` or a `resume()` goes to **one** step, the first one that runs. For all steps after it, `input` is `undefined`.

At a resume this is the waiting step. At a start, look at the first items of the flow:

- A step or a group that is skipped by its `condition` leaves the input for the next one.
- A group that was entered uses it up, even if no step in it ran. So does a `break` or `continue` item.

If the flow has [an input for this step](./flows#give-a-step-its-input) too, objects are merged and the input of the caller wins.

## Set a deadline

A step can say how long its answer is worth waiting for. `expires` is a point in time in milliseconds, not a duration:

```ts
return {
  inputRequired: { fields: ['card'] },
  expires: Date.now() + 15 * 60_000, // 15 minutes
}
```

You find the value in `result.expires`. The workflow engine does not check it: `wf.resume()` accepts an old state. Store the value next to the state and compare it before you resume. With [Forms over HTTP](./outlets) this is done for you.

## Next

- [Errors and retries](./errors): stop at a step that failed.
- [Forms over HTTP](./outlets): several forms on one route.
- [Store the state with a ready strategy](./outlets-api#store-the-state-without-a-trigger), without a route.
