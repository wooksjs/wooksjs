# Testing

A workflow runs without a server: start it and look at the result. The examples use Vitest: `npm install -D vitest`.

## Test a workflow

This tests the checkout of the [Quick Start](./quick-start):

```ts
// checkout.spec.ts
import { expect, it } from 'vitest'
import { wf } from './checkout.ts'

it('waits for an address, then charges', async () => {
  const paused = await wf.start('checkout', { id: 'A-1', total: 30 })
  expect(paused.inputRequired).toEqual({ fields: ['address'] })

  const saved = JSON.parse(JSON.stringify(paused.state)) // as your store would keep it
  const done = await wf.resume(saved, { input: { address: '1 Main St' } })
  expect(done.finished).toBe(true)
  expect(done.state.context).toMatchObject({ address: '1 Main St', paid: true })
})
```

Send the state through JSON as above. Otherwise you do not notice that a `Date` or a `Map` in the context would be lost.

To test a step on its own, resume at that step: take the state of a paused run and change its context. To see which steps have run, pass a [spy](./observe):

```ts
it('asks before it charges', async () => {
  const steps: unknown[] = []
  await wf.start('checkout', { id: 'A-1', total: 30 }, {
    spy: (event, output) => {
      if (event === 'step') steps.push(output)
    },
  })
  expect(steps).toEqual(['reserve', 'address'])
})
```

## One app per test

Apps that you create without a further argument share one router, and the first step with an id wins. So if two tests register a step `charge`, the second test runs the step of the first one, with only a warning in the log. Give each app a router of its own:

```ts
import { createWfApp } from '@wooksjs/event-wf'
import { Wooks } from 'wooks'

const newApp = () => createWfApp<{ total: number }>({}, new Wooks())
```

It needs `npm install wooks`. If you cannot change how the app is created, call `clearGlobalWooks()` before each test. See [Start fresh in tests](/wooks/shared-router#start-fresh-in-tests).

## Test a flow over HTTP

`http.request()` sends a request through the whole app without opening a port. This test covers the [password recovery](./email-links). Export `http` from `recovery.ts`. The test replaces the mailer, and `users` must know the address `ann@example.com`:

```ts
// recovery.spec.ts
import { expect, it, vi } from 'vitest'
import { http } from './recovery.ts'

const mails = vi.hoisted(() => [] as string[])
vi.mock('./mailer.ts', () => ({
  mailer: { send: async (_to: string, text: string) => mails.push(text) },
}))

async function post(body: object) {
  const res = await http.request('/recovery', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const answer = (await res!.json()) as { wfs?: string; form?: string; code?: string }
  return { status: res!.status, body: answer }
}

it('lets only the mailed link go on, and only once', async () => {
  const { body } = await post({ wfid: 'recovery' })
  await post({ wfs: body.wfs, input: { email: 'ann@example.com' } })
  const link = mails.at(-1)!.split('wfs=')[1]

  expect((await post({ wfs: body.wfs })).status).toBe(410)
  expect((await post({ wfs: link })).body.form).toBe('new-password')
  await post({ wfs: link, input: { password: 'correct horse battery' } })
  expect((await post({ wfs: link })).body.code).toBe('WF_EXPIRED')
})
```

Worth a test in every flow with a link: the link works, it works once, and the browser that asked for it cannot go on.

Call `http.listen()` in another file, so that the test does not open a port.

## Test your state store

`checkWfStateStoreContract()` checks a store of your own against all rules. See [Write a store](./state#write-a-store).

## Next

- [Testing HTTP apps](/webapp/testing)
- [Spies and cleanup](./observe)
