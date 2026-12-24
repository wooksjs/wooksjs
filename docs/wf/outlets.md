# Forms over HTTP

A process with several forms, such as a checkout or a sign-up, needs only one route. It starts the workflow, sends each form to the client, and resumes the run with the answer. Wooks keeps the state of the waiting run and gives the client a token for it.

## The workflow

A step asks a question by returning `outletHttp(form)`. The form is your own description of what the client should show. It must be an object, because the token is added to it. Behind a route, always ask in this way: a plain `inputRequired`, or a step that declares its `input`, answers 500.

```bash
npm install @wooksjs/event-wf @wooksjs/event-http @wooksjs/http-body
```

```ts
// shop.ts
import { randomUUID } from 'node:crypto'
import { createWfApp, outletHttp, useWfFinished } from '@wooksjs/event-wf'

interface Checkout {
  address?: string
}

const wf = createWfApp<Checkout>()

wf.step('address', {
  handler: (order, input?: { address?: string }) => {
    const form = { form: 'address', fields: ['address'] }
    if (!input) return outletHttp(form) // first visit
    if (!input.address) return outletHttp(form, { error: 'Enter an address' }) // ask again
    order.address = input.address
  },
})

wf.step('confirm', {
  handler: (order, input?: { confirmed?: boolean }) => {
    if (!input?.confirmed) return outletHttp({ form: 'confirm', address: order.address })
  },
})

wf.step('place', {
  handler: () => useWfFinished().set({ type: 'data', value: { orderId: randomUUID() } }),
})

wf.flow('checkout', ['address', 'confirm', 'place'])
```

A step gets the input only if the run starts or resumes at it, so save in the context what later steps need. The exact rule is in [Input and resume](./input-and-resume).

## The route

```ts
// shop.ts, continued
import { createHttpApp } from '@wooksjs/event-http'
import {
  createHttpOutlet,
  createOutletHandler,
  HandleStateStrategy,
  WfStateStoreMemory,
} from '@wooksjs/event-wf'

const state = new HandleStateStrategy({
  store: new WfStateStoreMemory(), // development only: lost on a restart
  defaultTtl: 30 * 60_000, // a waiting run can go on for 30 minutes
})

const http = createHttpApp()
const handle = createOutletHandler(wf)

http.post('/checkout', () =>
  handle({
    allow: ['checkout'], // the only workflow this route runs
    state, // where waiting runs are kept
    outlets: [createHttpOutlet()], // how questions reach the client
  }),
)

http.listen(3000)
```

A route like this is called a **trigger**. An **outlet** is a way to deliver a question: as the answer to the request, or [by email](./email-links).

::: danger Three things to get right
- **Set `allow`.** Without it, a client can start and resume every workflow of the app through this route. See [Restrict a trigger](./access).
- **Set `defaultTtl`.** Without it, a waiting run never expires.
- **Create the store once, outside the handler.** A store created in the handler is empty at each request, so every answer gets a 410.
:::

Steps run inside the request: composables such as `useHeaders()` work in them.

## What the client does

It sends a JSON body with the header `content-type: application/json`. The body has one of two things:

- `{ "wfid": "checkout" }` to start, with the id of the workflow;
- `{ "wfs": "<token>", "input": { … } }` to go on, with the token of the last answer.

```
POST /checkout   {"wfid":"checkout"}
201  {"form":"address","fields":["address"],"wfs":"default.840d9400-…"}

POST /checkout   {"wfs":"default.840d9400-…","input":{"address":""}}
201  {"form":"address","fields":["address"],"error":"Enter an address","wfs":"default.840d9400-…"}

POST /checkout   {"wfs":"default.840d9400-…","input":{"address":"1 Main St"}}
201  {"form":"confirm","address":"1 Main St","wfs":"default.840d9400-…"}

POST /checkout   {"wfs":"default.840d9400-…","input":{"confirmed":true}}
201  {"orderId":"914d4b5a-d2d0-46a9-b1e3-87d89e28e8ff"}
```

- Always use the token of the latest answer. Here it stays the same for the whole run, but it changes in [some cases](./tokens#when-the-token-changes).
- An answer without `wfs` means that the run is finished, or that it goes on by email.
- After the end the token is dead: the same request again answers 410. At a 410 the client starts again.
- `wfid` and `wfs` can be in the query too. So on a GET route, opening `?wfid=checkout` starts a run. `input` is read from the body only.
- A start can bring `input` as well. It goes to the first step, so that step must check it like any other input.

Whoever has the token can go on with the run. Treat it like a session id: keep it out of logs, and send it over HTTPS only.

## Ask again when the input is wrong

Return the form once more, with a second argument. Its fields are added to the answer:

```ts
return outletHttp(form, { error: 'Enter an address' })
```

The run waits at the same step, and the token stays valid.

::: warning Do not throw for a wrong input
An error that a step throws ends the run. The client gets the error, and every later request with its token answers 410. One typing mistake would send the customer back to the start.
:::

`input` is whatever the client has sent: its type in the handler is a wish, not a check. If a service fails, not the input, see [Failed requests](./failures).

## Finish

Without anything else, the last answer is `{ "finished": true }`. The context is never sent. To answer with something else, call `useWfFinished().set(…)` in a step:

```ts
useWfFinished().set({
  type: 'redirect',
  value: '/orders',
  cookies: {
    sid: {
      value: sessionId,
      options: { path: '/', httpOnly: true, secure: true, sameSite: 'Lax' },
    },
  },
})
```

| Field | Meaning |
|---|---|
| `type` | `'data'`: `value` is the body. `'redirect'`: `value` is the address |
| `value` | the body or the address |
| `status` | the HTTP status. Default: 302 for a redirect, otherwise the usual one of the request (201 for a POST) |
| `cookies` | cookies to set: `{ name: { value, options } }`. `maxAge` is in seconds |

Give a cookie the `path`. Without it, the browser sends the cookie only to addresses next to this route.

A page that calls the route with `fetch()` follows a redirect without changing the address of the page. Send such a client the address as data.

You can also decide it in the trigger, for all its workflows. `onFinished` returns the body, and what a step has set with `useWfFinished()` is then ignored, with its status and cookies:

```ts
onFinished: ({ context, schemaId }) => ({
  done: schemaId, // the registered id of the workflow
  address: (context as Checkout).address, // pick fields: the context may hold secrets
}),
```

## Fill the context at the start

The context starts empty. `initialContext` in the trigger returns the first one:

```ts
initialContext: (body, wfid, flowId) => ({
  userId: currentUserId(), // from the session, not from the body
  coupon: typeof body?.coupon === 'string' ? body.coupon : undefined,
}),
```

- It can be `async`, for example to load the user.
- `body` comes from the client. Take single fields out of it and check them.
- `wfid` is the id as the client has written it, `flowId` the registered id of the workflow that runs: `export/csv` and `export/:format`. Decide by `flowId`.

## Translate the answers

`renderEnvelope` can change every answer of the trigger: a form before the token is added, and the last answer. Keep codes in the workflow, not texts, and translate them here. A run that is resumed in another language then goes on in that language.

```ts
import { useLocale } from '@wooksjs/event-wf'

http.post('/checkout', () =>
  handle({
    allow: ['checkout'],
    state,
    outlets: [createHttpOutlet()],
    renderEnvelope: (body) => {
      const answer = body as { error?: string }
      if (!answer.error) return answer
      return { ...answer, error: translate(useLocale().get(), answer.error) }
    },
  }),
)
```

- Return a copy. The form may be one object that all requests share.
- It can be `async`. The second argument tells what is answered: `{ phase: 'paused' | 'finished', schemaId, context, outlet? }`.
- It is not called for redirects, for errors, and for the answer to a [`StepRetriableError`](./failures#let-the-client-try-again) without a form. Translate the errors of a trigger [by their code](./access#the-errors-of-a-trigger).

The language comes from the [locale of the request](/webapp/locale).

## Next

- [Email links](./email-links): send the next step to a mailbox.
- [Store paused state](./state): a real store, before you go live.
- [Restrict a trigger](./access): `allow` and its relatives, and all error codes.
- [Outlets API](./outlets-api): all options.

## Where the rules are

- <a id="state-strategies"></a><a id="swapping-strategies"></a><a id="finding-the-record-behind-a-link"></a>Where the state is kept, several strategies, the record behind a link: [Store paused state](./state)
- <a id="renewing-the-token"></a><a id="expiry"></a><a id="security-note-—-token-replay-and-session-stability"></a><a id="resume-semantics"></a>Use a token again, renew it, let it expire: [Token rules](./tokens)
- <a id="token-configuration"></a>Send the token in a cookie: [The token in a cookie](./tokens#the-token-in-a-cookie)
- <a id="tokendelivery"></a>Tokens that go to somebody else: [Another channel](./email-links#another-channel) and [Links sent to somebody else](./tokens#links-sent-to-somebody-else)
- <a id="what-the-waiting-page-cannot-do"></a>The page that says "check your inbox": [The page that waits](./email-links#the-page-that-waits)
- <a id="minting-a-token-without-a-request"></a>Start a run on the server: [Send a link from the server](./email-links#send-a-link-from-the-server)
- <a id="access-control"></a>`allow`, `block`, `resumeOnly`, `startOnly`: [Restrict a trigger](./access)
- <a id="refusals-error-codes"></a>Error codes: [The errors of a trigger](./access#the-errors-of-a-trigger)
- <a id="retrying-a-failed-resume-restoreonerror"></a>`restoreOnError`: [Keep the token](./failures#keep-the-token)
- <a id="retriable-errors"></a>`StepRetriableError` in a trigger: [Let the client try again](./failures#let-the-client-try-again)
- <a id="transactions-and-envelopes"></a>`around`, `beforeResume`, `beforePersist`, `renderEnvelope`: [One transaction](./failures#one-transaction), [Refuse a single run](./access#refuse-a-single-run), [Check a state before it is stored](./failures#check-a-state-before-it-is-stored), [Translate the answers](#translate-the-answers)
