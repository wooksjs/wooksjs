# Email Links

A step can send an email with a link and wait until somebody opens it. Use it to recover a password, confirm an address, invite a person or ask for an approval.

It builds on [Forms over HTTP](./outlets): the same trigger, with one more outlet.

## Password recovery, from start to end

The customer types an email address, opens the link in the mailbox, and chooses a new password. First the steps:

```ts
// recovery.ts
import { createWfApp, outletEmail, outletHttp } from '@wooksjs/event-wf'
import { users } from './users.ts'

interface Recovery {
  email: string
  userId?: string
  linkSent?: boolean
}

const wf = createWfApp<Recovery>()

wf.step('ask-email', {
  handler: async (run, input?: { email?: string }) => {
    if (typeof input?.email !== 'string') return outletHttp({ form: 'email', fields: ['email'] })
    run.email = input.email
    run.userId = (await users.findByEmail(input.email))?.id
  },
})

wf.step('send-link', {
  handler: (run) => {
    if (run.linkSent) return // the link was opened: go on // [!code focus]
    run.linkSent = true // [!code focus]
    const mail = outletEmail(run.email, run.userId ? 'recovery' : 'no-account')
    return { ...mail, expires: Date.now() + 30 * 60_000 } // the link works for 30 minutes
  },
})
```

```ts
// recovery.ts, continued
wf.step('new-password', {
  handler: async (run, input?: { password?: string }) => {
    const form = { form: 'new-password', fields: ['password'] }
    if (!input) return outletHttp(form)
    if (typeof input.password !== 'string' || input.password.length < 12) {
      return outletHttp(form, { error: 'Use at least 12 characters' })
    }
    await users.setPassword(run.userId!, input.password) // and end the user's sessions
  },
})

wf.flow('recovery', ['ask-email', 'send-link', 'new-password'])
```

::: warning A step that sends needs a flag
Opening the link resumes the run, and a resume runs the waiting step **again**. Without `linkSent`, each click would send another email and the customer would never see the password form. A link brings no input, so do not wait for one.
:::

Then the trigger. `createEmailOutlet()` gets your function that sends the email. The `token` in it belongs into the link:

```ts
// recovery.ts, continued
import { createHttpApp } from '@wooksjs/event-http'
import { createEmailOutlet, createHttpOutlet, createOutletHandler } from '@wooksjs/event-wf'
import { mailer } from './mailer.ts'
import { state } from './state.ts' // created once, with a defaultTtl

const emailOutlet = createEmailOutlet(async ({ target, template, token }) => {
  await mailer.send(
    target,
    template === 'recovery'
      ? `Choose a new password: https://shop.example/recover?wfs=${token}`
      : 'Somebody asked for a new password. There is no account for this address.',
  )
})

const http = createHttpApp()
const handle = createOutletHandler(wf)

http.post('/recovery', () =>
  handle({ allow: ['recovery'], state, outlets: [createHttpOutlet(), emailOutlet] }),
)

http.listen(3000)
```

`users` and `mailer` are your own services. To try the page, let `mailer.send()` write to the console. `state.ts` exports a strategy like the one in [Forms over HTTP](./outlets#the-route), with a [real store](./state) before you go live.

If you use Moost, you do not have to write this one: Aooth has the [password recovery](https://aooth.moost.org/moost/recovery) ready, and the [invitations](https://aooth.moost.org/moost/invites) too.

### What happens

```
POST /recovery   {"wfid":"recovery"}
201  {"form":"email","fields":["email"],"wfs":"default.da4e67a9-…"}

POST /recovery   {"wfs":"default.da4e67a9-…","input":{"email":"ann@example.com"}}
201  {"sent":true,"outlet":"email"}

     email to ann@example.com:
     Choose a new password: https://shop.example/recover?wfs=default.644a09aa-…
```

The link opens a page of your front end. This page sends the token to the trigger and shows the form that comes back:

```
POST /recovery   {"wfs":"default.644a09aa-…"}
201  {"form":"new-password","fields":["password"],"wfs":"default.644a09aa-…"}

POST /recovery   {"wfs":"default.644a09aa-…","input":{"password":"correct horse battery"}}
201  {"finished":true}

POST /recovery   {"wfs":"default.644a09aa-…"}
410  {"message":"Invalid or expired workflow state","code":"WF_EXPIRED",…}
```

### Why it is safe

- **Only the mailbox can go on.** The email carries a new token. The answer in the browser has none, and the old token of the browser answers 410.
- **The link works once.** It can be opened again until the password is set. Then the run is over and the token is dead.
- **Nobody learns who has an account.** An unknown address gets the same answer, and an email without a link.
- **Opening the link changes nothing.** Mail programs and virus scanners open links to check them. The password changes only when the form is sent.

Limit how often one address and one client can ask for an email, or your server can be used to flood a mailbox. The [`RateLimiter`](https://aooth.moost.org/auth/rate-limit) of Aooth counts this for you, also without Moost.

::: warning Always put a form behind a link
A step after the link that acts at once, without a form, is carried out by the first mail scanner that opens the link.
:::

### Let the link open the trigger itself

Without a front end, add a GET route. The token is then read from the address:

```ts
http.get('/recovery', () =>
  handle({
    allow: [],
    resumeOnly: ['recovery'], // a link can go on, but not start a run
    token: { read: ['query'] },
    state,
    outlets: [createHttpOutlet(), emailOutlet],
  }),
)
```

A token in an address also ends up in the history of the browser and in the logs of servers.

## The page that waits

The page that says "check your inbox" has no working token. Whatever it tries with the same run answers 410. So:

- **Send the email again:** start a new run. The older link stays valid until it expires or you [revoke](./state#revoke-a-token) it.
- **Find out whether the link was used:** ask your own data, for example a record that the last step writes.
- **Take a code from the email:** see the next section.

## Send a code instead of a link

If the customer types a code into the same page, the browser must keep its token. So do not use an outlet for the email. Send the code from an ordinary step, and ask for it with a form. In the recovery above, these two steps take the place of `send-link`:

```ts
import { randomInt } from 'node:crypto'
import { HttpError } from '@wooksjs/event-http'

wf.step('send-code', {
  handler: async (run) => {
    run.code = String(randomInt(1_000_000)).padStart(6, '0')
    run.codeExpires = Date.now() + 10 * 60_000
    run.attempts = 0
    await mailer.send(run.email, `Your code: ${run.code}`)
  },
})

wf.step('check-code', {
  handler: (run, input?: { code?: string }) => {
    if (input?.code === run.code) return
    if (input && ++run.attempts >= 5) throw new HttpError(429, 'Too many attempts, start again')
    const form = outletHttp({ form: 'code', fields: ['code'] }, input && { error: 'Wrong code' })
    return { ...form, expires: run.codeExpires }
  },
})
```

- The context `Recovery` gets three more fields: `code?: string`, `codeExpires?: number` and `attempts: number`.
- If there is no account for the address, send a text without the code. The answer stays the same, and nobody can go on.
- Use `randomInt` from `node:crypto`. `Math.random()` can be predicted. Do not use a part of the token as the code either.
- The fifth wrong try throws, which ends the run. The count is safe in the context because the context is stored on the server. It would not be safe in an [encrypted token](./state#keep-the-state-in-the-token), nor with [`restoreOnError`](./failures#keep-the-token).
- `expires` ends the code after ten minutes, however often the form is shown again.
- Limit how many codes one address can ask for. Otherwise a new run gives five new tries.

## Send a link from the server

An approval or an invitation starts on the server, without a request of the person who gets the link. `mintWfToken()` starts the workflow, stores it at its first question, and returns the token. The first step is an ordinary form. Its context has the fields `orderId` and `approved`:

```ts
wf.step('decide', {
  handler: (run, input?: { approved?: boolean }) => {
    if (typeof input?.approved !== 'boolean') {
      return outletHttp({ form: 'approve', orderId: run.orderId })
    }
    run.approved = input.approved
  },
})
wf.flow('approval', ['decide', 'save-decision'])
```

```ts
import { mintWfToken } from '@wooksjs/event-wf'

const { token } = await mintWfToken(wf, {
  wfid: 'approval',
  context: { orderId },
  state, // the same as in the trigger that takes the link
  ttl: 7 * 24 * 60 * 60_000, // 7 days
})
if (token) {
  await mailer.send(manager, `Order ${orderId}: https://shop.example/approve?wfs=${token}`)
}
```

- No outlet is called: you send the token yourself.
- `token` is `undefined` if the workflow finished without a question.
- The [lists of a trigger](./access) are not checked here, because the server chooses the workflow. They are checked when the link is used. Let that trigger accept the workflow with [`resumeOnly`](./access#start-in-one-place-resume-in-another), so that nobody can start it there.

## How long a link works

The `expires` of the step that sends sets the end, a time in milliseconds. For `mintWfToken()`, `ttl` does. Without them, the `defaultTtl` of the strategy counts. Forms behind the link do not make it longer, however often they are shown. All rules are in [Expiry](./tokens#expiry).

To make the emailed link useless once it was used, or to give the person more time from then on, [give out a new token](./tokens#give-out-a-new-token).

## Another channel

For SMS, a chat or a webhook, write your own outlet:

```ts
import { outlet, type WfOutlet } from '@wooksjs/event-wf'

const smsOutlet: WfOutlet = {
  name: 'sms',
  tokenDelivery: 'out-of-band', // the client must not see the token // [!code focus]
  async deliver({ target }, token) {
    await sms.send(target!, `Track your order: https://shop.example/track?wfs=${token}`)
    return { response: { sent: true } }
  },
}
```

Add it to `outlets` of the trigger, and return `outlet('sms', { target: run.phone })` from a step. `deliver()` can also set the [status, headers and cookies](./outlets-api#wfoutlet) of the answer.

::: danger Set `tokenDelivery`
The default is `'caller'`: the token goes into the answer of the request. If the message is meant for somebody else, the caller could then act in that person's place. Use `'out-of-band'` for every channel that delivers the token itself.
:::

## Next

- [Store paused state](./state): links that are open for days need a real store.
- [Restrict a trigger](./access): separate the start from the link.
- [Testing](./testing): check such a flow in a test.
