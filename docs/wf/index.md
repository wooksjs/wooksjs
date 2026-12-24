# Workflows

A workflow is a process made of small steps. It can stop in the middle, wait for a person or another system, and go on later: a checkout, a sign-up, an approval, a password recovery.

You write each step as a function and list the steps in the order they run. Wooks runs them, skips or repeats steps by the conditions you give, and hands you the state of a run that waits.

```ts
import { createWfApp } from '@wooksjs/event-wf'

interface Order {
  total: number
  approved?: boolean
}

const wf = createWfApp<Order>()

wf.step('approve', {
  handler: (order, input?: { approved: boolean }) => {
    if (!input) return { inputRequired: 'Is this order approved?' } // wait for an answer
    order.approved = input.approved
  },
})

wf.step('charge', {
  handler: (order) => console.log(`Charging ${order.total}`),
})

wf.flow('checkout', [
  { id: 'approve', condition: (order) => order.total > 1000 },
  { break: (order) => order.approved === false }, // refused: end here
  'charge',
])

const result = await wf.start('checkout', { total: 30 })
console.log(result.finished) // true
```

A small order is charged at once. A large one waits in `approve` until somebody answers, which may be a week later. If the answer is no, the run ends and nothing is charged.

## The words

| Word | Meaning |
|---|---|
| **Step** | one piece of work: a function with an id |
| **Flow** | the list of steps with their conditions and loops. "Flow" and "workflow" mean the same in these pages |
| **Run** | one execution of a flow, from its start to its end, with all the pauses in between |
| **Context** | one object with the data of a run. Every step can read and change it |
| **Input** | the answer that a waiting step gets when the run goes on |
| **State** | what you store while a run waits: the context and the place in the flow |

## Pages

Start here:

- [Quick Start](./quick-start): an order that waits for an address, from an empty folder.
- [Why workflows](./why): what they solve, and when not to use one.

Build a workflow:

- [Steps](./steps): what a step gets and returns, steps with parameters.
- [Flows](./flows): conditions, loops, groups, an early end.
- [Input and resume](./input-and-resume): wait for an answer, store the state, go on.
- [Errors and retries](./errors): fail a run, or let a failed step run again.

Run it:

- [Composables](./composables): what you can call in a step, and what is lost at a pause.
- [Start from HTTP](./http-integration): call a workflow from a route.
- [Spies and cleanup](./observe): log and time each step, free resources.
- [Testing](./testing): test a workflow with and without HTTP.

Forms and links:

- [Forms over HTTP](./outlets): a process of several forms on one route.
- [Email links](./email-links): password recovery, invitations, approvals, codes.
- [Store paused state](./state): Redis or a database, expiry, revoking a link.
- [Restrict a trigger](./access): which workflows a route may start or resume.
- [Failed requests and transactions](./failures): what happens to a run when a request fails.

Look it up: [API](./api), [Outlets API](./outlets-api), [Token rules](./tokens).

If you prefer classes and decorators for steps, use [workflows in Moost](https://moost.org/wf/).
