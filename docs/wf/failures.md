# Failed Requests and Transactions

What happens to a waiting run when a request of a [trigger](./outlets) fails, and how the client can try again.

## Without any option

A resume uses the token up before the first step runs. If a step then throws, the run is over: the client gets the error, and every later request with the token answers 410. This is the safe default, because no token stays behind that could be tried again and again. An [encrypted token](./state#keep-the-state-in-the-token) is never used up: it still works where the table says "dead".

| What failed | The token afterwards |
|---|---|
| A [list or `beforeResume`](./access) refused the request | valid, nothing has happened |
| A step, `beforePersist`, the store, or `onFinished` threw | dead |
| The step asked for an outlet or a strategy that the trigger does not have | dead |
| An email could not be sent | dead, and the new one is discarded |
| The form was stored, then its delivery or `renderEnvelope` threw | stands at the new form |
| The email was sent, then `renderEnvelope` threw | dead, and the link in the email works |
| A start failed | there is none, and no state stays behind |

For a **wrong input**, do not throw: [show the form again](./outlets#ask-again-when-the-input-is-wrong). For a failure on your side, choose one of the ways below.

| You want | Use |
|---|---|
| One step can fail, for example because a bank does not answer | [`StepRetriableError`](#let-the-client-try-again) |
| Any technical failure should leave the token valid | [`restoreOnError`](#keep-the-token) |
| The state and your data are in one database | [`around`](#one-transaction) |

## Let the client try again

Throw a `StepRetriableError` with the error that happened. The run stops at this step and does not end:

```ts
import { StepRetriableError } from '@wooksjs/event-wf'

wf.step('charge', {
  handler: async (order) => {
    try {
      order.paymentId = await bank.charge(order.total)
    } catch {
      throw new StepRetriableError(new Error('The bank does not answer'), [{ code: 'BANK_DOWN' }])
    }
  },
})
```

```json
{
  "error": "The bank does not answer",
  "errorList": [{ "code": "BANK_DOWN" }],
  "resendInput": false,
  "wfs": "default.79352050-…"
}
```

- A request with this token runs the failed step again. The steps before it do not run again.
- `resendInput` is `true` when the failed step is the one that got the `input` of the request: send it again with the token. With `false` send only the token. An earlier step has used the `input`, and the failed one would take it as its own.
- The status is the usual one, 201 for a POST, so the client has to look at `error`.
- The text of the error you pass goes to the client. Do not put internals into it.
- Leave out the third argument, `inputRequired`. With `outletHttp(form)` there, the client gets this form and **not** the error text and the details. Any other value is a 500.

More about this class is in [Errors and retries](./errors).

## Keep the token

With `restoreOnError` the state from before the request comes back if the request fails, for example because an email could not be sent. The client can then send the request again with the same token. Say which errors are harmless:

```ts
handle({
  allow: ['checkout'],
  state,
  outlets: [createHttpOutlet()],
  restoreOnError: (error) => error instanceof DatabaseUnavailable,
  maxRestores: 3, // the default
})
```

`true` stands for every error, also for an `HttpError` that a step throws. The function must not be `async`: a promise counts as yes.

::: danger The context is put back too, with all counters
A step that counts wrong passwords in the context and throws never gets past the first count. With `true`, only `maxRestores` limits the guesses. Keep such counters in your own data, by user, and name only technical errors.
:::

::: warning All steps of the request run again
Not only the step that failed. If sending the next form fails after a step has charged a card, the next try charges it again. Make such steps safe to repeat, or do not restore for errors that come after them.
:::

- After `maxRestores` restores the token is dead: with 3, the client has four tries. `0` turns it off. The count belongs to the token and ends when the client gets a new one.
- The state keeps its [end](./tokens#expiry). It is not put back if it has expired in the meantime.
- The answer is the error of the step, as without the option. If putting back fails, that goes to the log.
- After an email was sent, nothing is put back: the link in the email is the one that works.
- A new token that the failed request had made is discarded, so there is always only one way on.
- With an [encrypted token](./state#keep-the-state-in-the-token) the option changes nothing: the old token works anyway.

It needs a store with an [atomic `getAndDelete()`](./state#write-a-store). A strategy of your own must have [`consumeEntry()` and `persistEntry()`](./outlets-api#wfstatestrategy). Otherwise the end of the state is unknown, it is not put back, and the log has a warning.

## One transaction

If the state store and your data are in the same database, `around` puts a whole request into one transaction:

```ts
handle({
  allow: ['checkout'],
  state, // its store uses the transaction that is open
  outlets: [createHttpOutlet()],
  around: (run) => db.transaction(() => run()),
})
```

`run()` checks the lists, takes the token, runs the steps, stores the next state and delivers it. If anything fails, the data and the token are as before. Return what `run()` returns, and pass its errors on. It may be called again after a failure, for example after a deadlock: each call begins anew with the same request.

::: warning Keep the store inside the transaction
If the store is somewhere else and the commit fails, the token is used up while your data is rolled back. The run is then lost.
:::

- An email that was sent is not taken back by a rollback.
- **A try that must count must not fail the request.** A counter of wrong passwords is rolled back too, in the context and in the database, and so is the count of `maxRestores`. Show the form again instead of throwing: then the transaction is committed with the new count.
- Against a client that makes requests fail again and again, count outside the transaction, for example with a rate limit.

## Check a state before it is stored

`beforePersist` is called before a waiting state is stored. Throw to stop: nothing is stored and nothing is sent.

```ts
beforePersist: (state) => {
  if (JSON.stringify(state.context).length > 100_000) throw new HttpError(413, 'Too much data')
},
```

The second argument is the question of the step: `{ outlet, payload?, target?, template?, context? }`. Only read it, because all requests may share one form object. After a `StepRetriableError`, `outlet` is `'error'`.

## Next

- [Token rules](./tokens): which token works at what time.
- [Errors and retries](./errors): `StepRetriableError` without a trigger.
- [Outlets API](./outlets-api): all options.
