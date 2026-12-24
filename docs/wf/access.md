# Restrict a Trigger

A [trigger](./outlets) starts and resumes workflows for anybody who can call the route. Four lists say which workflows it accepts, and `beforeResume` can refuse a single run.

```ts
http.post('/checkout', () =>
  handle({
    allow: ['checkout'], // start and resume this one, and nothing else
    state,
    outlets: [createHttpOutlet()],
  }),
)
```

## The lists

| Option | Start | Resume |
|---|---|---|
| `allow` | yes | yes |
| `resumeOnly` | no | yes |
| `startOnly` | yes | no |
| `block` | no | no |

- Without `allow` the route accepts **every** workflow that is in none of the other lists. `allow: []` accepts none.
- A workflow in `resumeOnly` or `startOnly` does not have to be in `allow` too. If it is, the stricter list wins. In both of them, it can neither start nor resume.
- `block` wins over all others.
- Write the id as you gave it to `flow()`. For a workflow with a parameter, that is the pattern: `export/:format`, not `export/csv`.

A token of a workflow that is not accepted answers 403. It is not used up and stays valid for the trigger it belongs to. So a token from a public login cannot be used on an internal route.

The lists do not know the user. Check who is calling in the handler, before `handle()`, or tie the run to a user with [`beforeResume`](#refuse-a-single-run). They also cannot tell `orders/1` from `orders/2`: check that in a step.

## Start in one place, resume in another

An invitation is started by an administrator and accepted by somebody else. Use two routes:

```ts
http.post('/admin/invites', () => {
  requireAdmin() // your own check, throws an HttpError
  return handle({
    allow: [],
    startOnly: ['invite'], // starts invitations, accepts none
    initialContext: (body) => ({ email: String(body?.email) }),
    state,
    outlets: [emailOutlet],
  })
})

http.post('/invites/accept', () =>
  handle({
    allow: [],
    resumeOnly: ['invite'], // accepts invitations, starts none
    state, // the same as above
    outlets: [createHttpOutlet()],
  }),
)
```

With `startOnly`, all the data must come with the start: a form on the first route could not be answered there.

If the server starts the run without a request, use [`mintWfToken()`](./email-links#send-a-link-from-the-server).

## Refuse a single run

`beforeResume` sees the waiting state before anything runs. Throw to refuse:

```ts
import { HttpError } from '@wooksjs/event-http'

http.post('/checkout', () =>
  handle({
    allow: ['checkout'],
    state,
    outlets: [createHttpOutlet()],
    beforeResume: (state, { strategy }) => {
      const { userId } = state.context as { userId: string }
      if (userId !== currentUserId()) throw new HttpError(403, 'This is not your order')
    },
  }),
)
```

The error goes to the client, no step runs, and the token stays valid. Use it to tie a run to a user, so that a stolen token alone is not enough.

- Only read `state`. With a store in memory it is the stored state itself, so a change would be resumed.
- It is not called at a start, after a refusal by a list, or for a token that is already dead.
- It sees the state as it was a moment before. If another request with the same token comes in between, it is not called again. A check that must be exact, such as "still one seat free", belongs into the step.
- `strategy` is the name of the [strategy](./state#use-several-strategies) that holds the state, `'default'` if there is only one. So a route can accept stored states only.

## The errors of a trigger

A trigger refuses with an `HttpError`. The body has a `code` that a client can check:

```json
{
  "message": "Workflow 'recovery' is not allowed",
  "code": "WF_FORBIDDEN",
  "params": { "wfid": "recovery", "reason": "not-allowed" },
  "statusCode": 403,
  "error": "Forbidden"
}
```

| `code` | Status | Meaning | `params` |
|---|---|---|---|
| `WF_MISSING` | 400 | the request has neither a token nor a workflow id, or its body has no `content-type`. A token in a cookie [does not always count](./tokens#which-request-continues-the-run) | |
| `WF_INVALID` | 400 | the workflow id is not a string | |
| `WF_FORBIDDEN` | 403 | a list refuses the workflow | `reason`: `not-allowed` or `blocked`; `wfid` at a start only |
| `WF_NOT_FOUND` | 404 | no workflow has this id (only if a list is set) | `wfid` |
| `WF_INVALID_TOKEN` | 410 | the token is broken, or names a strategy that this trigger does not have | |
| `WF_EXPIRED` | 410 | the token has expired or was used, the run is finished, or it never existed | |
| `WF_UNKNOWN_OUTLET` | 500 | a step used an outlet that the trigger does not have, or asked without [`outletHttp()`](./outlets#the-workflow) or another outlet | `outlet` |

At a 410 the client starts again. If no list is set, an unknown id is a 500, and the log says `Unknown schemaId: …`. A refused resume never tells the client which workflow the token belongs to.

The errors go through the error handling of the HTTP app, so you can [translate them by their code](/webapp/errors). `WF_TRIGGER_ERRORS` has the status and the English message of each code.

## The exact rules

The lists judge the **workflow that would run**, not the text that the client has sent.

### Which workflow a request is about

- **Start:** the workflow that the router finds for `wfid`, or the one that [`onNotFound`](./api) chooses. If a list is set, the trigger starts this workflow or none, even if `onNotFound` answers differently the second time.
- **Resume:** the workflow in the stored state. Only the one that is registered under exactly this id goes on, apart from leading slashes. `onNotFound` is not asked.

### How an entry is compared

Leading slashes never matter.

| List | An entry means |
|---|---|
| `block`; `resumeOnly` at a start; `startOnly` at a resume | the workflow that a start with this id would run, **and** the one registered under exactly this id |
| `allow`; `resumeOnly` at a resume; `startOnly` at a start | only the workflow registered under exactly this id |

So a refusal reaches further than a permission:

| Entry | in `block` | in `allow` |
|---|---|---|
| `export/:format`, the registered id | refuses all formats | accepts all formats |
| `export/csv` | refuses all formats | accepts nothing |
| `adm%69n` | refuses `admin` | accepts nothing |
| `Admin`, if the router [ignores the case](/webapp/routing#router-options) | refuses `admin` | accepts nothing |
| a typing mistake | refuses nothing, unless a route such as `:name` or `onNotFound` catches it | accepts nothing, even if something catches it |

An entry that is not a registered id is written to the log once as a warning, so look there after a change. In `block`, that is an entry that leads to no workflow at all.

To compare a stored id with your own in the same way, use `normalizeWfId()`:

```ts
import { normalizeWfId } from '@wooksjs/event-wf'

normalizeWfId('/login') === normalizeWfId('login') // true
```

### Keep `onNotFound` free of side effects

To judge a request, the trigger may call `onNotFound`, or a `WF_FLOW` handler of your own, several times: for the id of the request and for entries that the router does not know. The start then calls it once more. So let it only return `{ id, init }`, and put everything that has an effect into `init`, which runs once per start. If it throws for an entry, this entry counts as unknown.

### A trigger with functions of your own

`createOutletHandler(wf)` connects everything the lists need. If you call [`handleWfOutletRequest(config, deps)`](./outlets-api#handlewfoutletrequest-config-deps) with your own object instead of the app, give it `resolveSchemaId` next to `start` and `resume`.

Without it the trigger cannot know which workflow an id leads to. It writes a warning to the log and compares texts:

- A `wfid` with `%` or `?` is refused with 400 `WF_INVALID`.
- `block` refuses too much rather than too little: it ignores the case and a slash at the end, and reads an entry as a route pattern.
- `allow` compares the id that the client has sent. So `export/csv` or a typing mistake in the list can start whatever the router makes of it.
- What `onNotFound` does is not seen.

## Next

- [Store paused state](./state): revoke a token, choose where it is stored.
- [Email links](./email-links): invitations and approvals.
- [Token rules](./tokens): every other rule about tokens.
