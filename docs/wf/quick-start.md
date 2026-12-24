# Workflows Quick Start

You build a checkout that reserves the goods, waits for an address, and then charges the customer. The wait is a real one: the program ends, and another program goes on with the order. It takes about five minutes.

You need Node.js 24 or newer, or 22.18 or newer. These versions run TypeScript files directly, so there is nothing to build.

## 1. Create a project

```bash
mkdir my-shop
cd my-shop
npm init -y
npm pkg set type=module
npm install @wooksjs/event-wf
```

## 2. Write the workflow

```ts
// checkout.ts
import { createWfApp } from '@wooksjs/event-wf'

export interface Order {
  id: string
  total: number
  reserved?: boolean
  address?: string
  paid?: boolean
}

export const wf = createWfApp<Order>()

wf.step('reserve', {
  handler: (order) => {
    console.log('Reserving the goods')
    order.reserved = true
  },
})

wf.step('address', {
  handler: (order, input?: { address?: string }) => {
    if (!input?.address) return { inputRequired: { fields: ['address'] } } // wait here
    order.address = input.address
  },
})

wf.step('charge', {
  handler: (order) => {
    console.log(`Charging ${order.total}`)
    order.paid = true
  },
})

wf.flow('checkout', ['reserve', 'address', 'charge'])
```

- `wf.step()` gives a function a name, and `wf.flow()` lists the steps in their order.
- The **context** is the order. Each step changes it, and the next step sees the change.
- `address` runs twice. The first time there is no input, so it asks for one and the run waits. The second time it gets the answer.

## 3. Start a run

```ts
// start.ts
import { writeFileSync } from 'node:fs'
import { wf } from './checkout.ts'

const result = await wf.start('checkout', { id: 'A-1', total: 30 })

console.log('Finished:', result.finished)
console.log('Needs:', result.inputRequired)

writeFileSync('order.json', JSON.stringify(result.state)) // a database in a real app
```

```bash
node start.ts
```

```
Reserving the goods
Finished: false
Needs: { fields: [ 'address' ] }
```

The run waits. Everything that is needed to go on is in `order.json`:

```json
{"schemaId":"checkout","context":{"id":"A-1","total":30,"reserved":true},"indexes":[1]}
```

`indexes` is the place in the flow: item 1, the step `address`.

## 4. Go on with the answer

```ts
// answer.ts
import { readFileSync, rmSync } from 'node:fs'
import { wf } from './checkout.ts'

const state = JSON.parse(readFileSync('order.json', 'utf8'))
rmSync('order.json') // a state is used once

const result = await wf.resume(state, { input: { address: process.argv[2] } })

console.log('Finished:', result.finished)
console.log(result.state.context)
```

```bash
node answer.ts "1 Main St"
```

```
Charging 30
Finished: true
{
  id: 'A-1',
  total: 30,
  reserved: true,
  address: '1 Main St',
  paid: true
}
```

The run went on where it had stopped: `address` took the input and `charge` ran. `reserve` did not run again.

## Next steps

- [Flows](./flows): conditions and loops.
- [Input and resume](./input-and-resume): the rules for waiting and for storing the state.
- [Forms over HTTP](./outlets): one route for a process with many forms. It stores and resumes for you.
