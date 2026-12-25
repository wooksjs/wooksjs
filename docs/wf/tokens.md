# Token Rules

Every rule about the token of a waiting run, for the moment when you have to know exactly. How to choose between a stored and an encrypted state is in [Store paused state](./state).

## What a token is

A token is `<strategy>.<handle>`, for example `default.840d9400-…`. `default` is the name if the trigger has only one [strategy](./state#use-several-strategies).

Whoever has the token can go on with the run. It belongs to one **run**, not to one step, like a session id:

- Send it over HTTPS only, and keep it out of logs. A token in an address ends up in the history of the browser and in the logs of servers.
- It does not say who sends it. To tie a run to a user, check the user in [`beforeResume`](./access#refuse-a-single-run).
- The client stores the token of the latest answer and sends it back. It must not depend on what a token looks like.

## Use a token again

| | Stored state | Encrypted token |
|---|---|---|
| The answer to a form is accepted | the same token now stands at the next step | the answer has a new token |
| The old request is sent again | its input goes to the step where the run is **now** | the old step runs again, with the old state |
| Two requests at the same moment | one wins, the others get 410 | both run |
| After the end of the run | 410 | works until it expires, and the steps run again |
| `consume(handle)` | ends the token | has no effect |
| The client changes the token | 410 | 410: every change is noticed |

So a stored state never goes back to an earlier step. But a form that is sent twice can reach the next step. If that matters, send the name of the form with the input, and let the step compare it.

If the winner of two requests waits again, the next request with the token works. This needs a store with an [atomic `getAndDelete()`](./state#write-a-store). With a store that reads first and deletes later, both requests run the step.

An encrypted token gives no protection against a second use. If a step must not run twice, keep a mark in your own data, outside the context.

## When the token changes

With a stored state the token stays the same for the whole run, so the customer can reload the page, or go on from a second device. There is a new token in three cases:

- the run waits for an answer that goes [to somebody else](#links-sent-to-somebody-else), by email for example;
- a step has called [`renewStateToken()`](#give-out-a-new-token);
- a step has called [`swapStrategy()`](./state#use-several-strategies) with another name.

With an encrypted token, every answer has a new token.

## Links sent to somebody else

When a step sends an email, or uses another outlet with [`tokenDelivery: 'out-of-band'`](./email-links#another-channel), the client that made the request gets no token. The recipient gets a new one.

Take an administrator who fills in an invitation. The next step sends the email:

| | Stored state | Encrypted token |
|---|---|---|
| The answer to the administrator | has no token | has no token |
| The token that the administrator used | 410 | still works, but only for the state **before** the email: it can send more emails, and never reaches the run of the invited person |
| Its [cookie](#the-token-in-a-cookie) | is deleted | is deleted |

If the invited person makes the run send the email again, a new link goes out and the one just used is dead. Only the latest link of a run works. Links of other runs are not touched, also if they went to the same address.

## Give out a new token

Call `renewStateToken()` in a step that gives the holder more rights, like a new session id after a login. After an invited person has set a password, the link in the mailbox should no longer open the run:

```ts
import { outletHttp, renewStateToken } from '@wooksjs/event-wf'

wf.step('set-password', {
  handler: async (run, input?: { password?: string }) => {
    if (!input?.password) return outletHttp({ form: 'password', fields: ['password'] })
    await users.setPassword(run.userId, input.password)
    renewStateToken() // [!code focus]
  },
})
```

The next form comes with a new token, whichever step of this request asks for it. The old token answers 410.

| Situation | What happens |
|---|---|
| Later requests | use the new token, which then stays the same as usual |
| The run finishes in this request | no effect, the token is dead anyway |
| The run was only just started | no effect, the first token is new anyway |
| The request fails | the new token is discarded. The old one is dead, or works again with [`restoreOnError`](./failures#keep-the-token) |
| Encrypted token | no effect: each answer has a new token, and the old ones work until they expire |

`renewStateToken()` throws outside a step. A run that is started inside a step has its own token: neither renewing nor `swapStrategy()` goes from one to the other.

## Expiry

Each pause has its own lifetime, counted from that pause. So a run with many forms does not expire in the middle.

- A step sets the end with `expires`, a time in milliseconds: `return { ...outletHttp(form), expires: Date.now() + 60_000 }`.
- Otherwise the `defaultTtl` of the strategy counts. Without it, or if it is not a positive number, the state never expires.

A **link** is different: it keeps the end it was issued with. This holds for every token that was sent to somebody else, or made with [`mintWfToken()`](./email-links#send-a-link-from-the-server), with both strategies:

- Forms behind the link do not make it longer, also when they are shown again after a wrong input. `defaultTtl` does not count there.
- A step behind the link can only shorten it, with an earlier `expires`.
- A new email, `renewStateToken()` and a change of the strategy give a new token with its own lifetime.
- A link that was issued without an end sets no limit for the forms behind it.

A state that is [put back after a failure](./failures#keep-the-token) keeps its end.

### Show the end to a person

Ask the strategy, before or without storing anything:

```ts
state.expiresAtFor() // now + defaultTtl
state.expiresAtFor({ ttl: 600_000 }) // now + 10 minutes
state.expiresAtFor({ ttl: 0 }) // 0: never
```

The result is a time in milliseconds. `0` means never. `undefined` means that the strategy does not know, as in a class of your own that replaces `persist()`: then show nothing, and do not read it as "never".

## Where the token is read

The trigger looks into the body, then into the query, then into the cookies, and takes the first token it finds. `token.read` changes this:

```ts
token: { read: ['query'] }
```

Only listed places are read. The id of the workflow, `wfid`, is not concerned: it is always read from the body, then from the query. A token wins over a `wfid` in the same request, apart from the [cookie](#which-request-continues-the-run).

## The token in a cookie

```ts
token: { write: 'cookie', name: 'checkout' }
```

The answers now have no token in the body. The browser gets a cookie with the attributes `HttpOnly; SameSite=Strict; Path=/`, and the client only sends its input.

::: warning Before you use a cookie
- Over HTTPS the cookie is `Secure`. Behind a proxy that ends HTTPS, the app knows this only with [`trustProxy`](/webapp/proxy-trust); otherwise set `token: { write: 'cookie', secure: true }`. The path cannot be changed.
- A browser has only one cookie of this name. With two tabs open, the form of one tab goes to the run that was opened last: with `approve/7` in one tab and `approve/9` in the other, sending the first form approves 9. If pages can be open side by side, keep the token in the body.
- Give each trigger with its own `state` its own `name`. Otherwise they overwrite each other's cookie.
:::

### When the cookie is set and deleted

- It is set only after the whole request has succeeded, never with an error.
- It is deleted when its run finishes, or goes on by email, and the request has succeeded.
- If a run is continued with a token in the body, the cookie may belong to another run. It stays when the first run finishes. When that run waits again, its token replaces the cookie.

### Which request continues the run

The browser sends the cookie with every request, also with one that has nothing to do with the run. So a token that came **only** from the cookie does not always count:

| The request has | The token in the cookie is | What happens |
|---|---|---|
| no `wfid` | valid | the run goes on |
| no `wfid` | dead or broken | 410, the cookie stays. A form that is sent twice thus does not lose the token of the first request |
| the `wfid` the run was started with | valid | the step where the run waits is shown again. An `input` in the request is not taken as the answer: it was meant for a start. Only a start whose data has not been used yet, because the step that got it failed, takes it again |
| another `wfid` | valid | a new run starts. `approve/9` does not continue `approve/7` |
| any `wfid` | dead or broken | a new run starts |
| any or no `wfid` | of a workflow that this trigger [refuses](./access) | ignored: a new run starts, or without a `wfid` 400 `WF_MISSING` |

- When the cookie is ignored, the request runs as if it had none: a start has to pass the lists of the trigger. The run behind the cookie is not touched and stays valid until it expires, but this browser loses its token as soon as the cookie is replaced.
- Leading slashes of a `wfid` do not matter. An id that only [`onNotFound`](./api) knows continues its run too, even if it leads to another workflow by then. If the id was longer than 256 characters, the workflow it leads to is compared instead.
- A token in the body or the query is never ignored.

::: warning Send `wfid` only to start
The answer to a step is sent without `wfid`. A request with `wfid` starts a new run when the token is gone. So a client that resumes with `wfid`, for example after a reload, can start a second run while another request of the first one is still on its way. Wait for the answer first.
:::

## Next

- [Restrict a trigger](./access): which tokens a route accepts.
- [Failed requests](./failures): what happens to the token when something breaks.
