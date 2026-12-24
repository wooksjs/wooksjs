# @wooksjs/event-wf -- Advanced

For workflow core (steps, flows, schema), see [event-wf.md](event-wf.md). For outlets (HTTP/email delivery), see [wf-outlets.md](wf-outlets.md).

## Contents

- [Parent Context Sharing](#parent-context-sharing) — inherit HTTP context into workflow steps
- [Spies](#spies) — `attachSpy`/`detachSpy`, per-execution spy
- [App-wide Cleanup](#app-wide-cleanup) — `attachCleanup`, runs after every run
- [Error Handling](#error-handling) — step errors, `StepRetriableError`
- [Testing](#testing) — unit tests, resume tests, outlet tests
- [Low-level Context API](#low-level-context-api) — `wfKind`, `resumeKey`, `createWfContext`/`resumeWfContext`, `wfShortcuts`

## Parent Context Sharing

By default, `start()` and `resume()` create an isolated event context. Pass `eventContext` to
create a child context with a parent link instead:

```ts
const output = await wf.start('my-flow', initialCtx, {
  eventContext: current(),
})
```

Then HTTP composables work in the steps; without it they throw `Key "http.req" is not set`. A step can also set status
and headers of the answer with `useResponse()`. After a pause it is another request, perhaps of another person: what a step
needs from the first one belongs in the context. An outlet trigger passes the request on by itself.

| # | Run isolation |
|---|---|
| 1 | Every run's per-run state lives on its OWN context: seeds, resume flag, flow/step route params, strategy name (`useWfStrategy().current()` throws in a run started without `strategy` — never the enclosing run's name), renewal request, and the objects of `useWfState()` / `useWfFinished()` / `useWfOutlet()` / `useWfStrategy()` (each resolves the innermost run around the caller per call and caches on it). |
| 2 | A run started inside a step (`eventContext: current()`, `mintWfToken(…, { eventContext: current() })`) is isolated both ways: its steps never see or change the enclosing run's state — whether or not the enclosing step called a composable first — and a nested run that finishes never sets the trigger's `useWfFinished()` response. |
| 3 | Request-level state still reads through: HTTP composables, your own `defineWook` composables cached by the request, the trigger's outlet registry. A run never overwrites the request's route params: after a run, `useRouteParams()` in the HTTP handler still returns the request's own params. |
| 4 | Your OWN `defineWook` composables that hold per-run data are still cached by whichever context computed them first (the request, or an enclosing run) — derive per-run data from `useWfState()` inside them instead of caching it. |

### HTTP -> WF integration example

```ts
import { current } from '@wooksjs/event-core'
import { createHttpApp, HttpError, useAuthorization } from '@wooksjs/event-http'
import { createWfApp } from '@wooksjs/event-wf'

const wf = createWfApp<{ userId: string; result?: string }>()

wf.step('check-permissions', {
  handler: async (run) => {
    const { is, credentials } = useAuthorization()
    const user = is('bearer') ? await verifyToken(credentials()!) : undefined
    if (!user) throw new HttpError(401, 'Log in first') // rejects start(): the answer is a 401
    run.userId = user.id
  },
})
wf.step('do-work', { handler: (run) => { run.result = `done for ${run.userId}` } })

wf.flow('secure-action', ['check-permissions', 'do-work'])

const http = createHttpApp()

http.post('/actions/run', async () => {
  const { state } = await wf.start('secure-action', { userId: '' }, { eventContext: current() })
  return { result: state.context.result }
})
```

In a route of your own: choose the flow in code (never a name from the request), build the first context from single checked fields (a body passed on as a whole can set `paid: true`), answer with single fields, not the context. For runs that pause use the [outlet trigger](wf-outlets.md).

### When to inherit vs isolate

- **Inherit** (`eventContext: current()`) -- workflow runs entirely within a single HTTP request
  and steps need parent composables (auth, headers, cached user data).
- **Isolate** (default) -- workflow may pause and resume across different requests, or should be
  testable without a parent context.

---

## Spies

Observe step execution without modifying behavior.

### Global spy (all workflows)

```ts
const detach = app.attachSpy((event, output, run, ms) => {
  if (event === 'step') console.log(`${run.stepId} took ${ms} ms`)
})
detach() // or: app.detachSpy(fn)
```

### Per-execution spy

```ts
const output = await app.start('my-flow', { result: 0 }, {
  spy: (event, ...args) => {
    if (event === 'step') {
      console.log('Step executed:', args)
    }
  },
})
```

### Spy function signature

`spy(event, eventOutput, flowOutput, ms)` — `event` is one of:

- `'step'` — a step returned (also to ask for input); `eventOutput` is the step id, `ms` is duration. A step that throws gives no `step` event.
- `'error'` — a non-retriable error; `eventOutput` is the message. Comes once per level: a step in a group reports it twice.
- A condition event — `'eval-condition-fn' | 'eval-while-cond' | 'eval-break-fn' | 'eval-continue-fn'`; `eventOutput` is `{ fn, result }`.
- `'<phase>-start'` / `'<phase>-interrupt'` / `'<phase>-end'` where phase is `workflow | resume | subflow`. A resumed run has only `resume-*`; a thrown `StepRetriableError` gives only the `-interrupt`, with `flowOutput.error`. An unknown flow id gives no event.

`flowOutput` carries the current flow state. `flowOutput.state.context` is the live context: do not change it or log personal data. Spy exceptions are caught and logged, never break the run; an async spy is not awaited and must catch its own errors.

Use spies for logging and metrics instead of adding instrumentation inside every step.

---

## App-wide Cleanup

```ts
const detach = app.attachCleanup(() => runResources.release(useWfState().schemaId))
```

| # | Rule |
|---|------|
| 1 | Runs once per `start()` / `resume()` call when it ends: finished, paused, failed, unknown flow id, or flow resolution throwing. |
| 2 | Covers every entry point — `output.resume()`, outlet triggers (`createOutletHandler`), `mintWfToken()` — even `start`/`resume` bound before it was attached. Never monkey-patch `start`/`resume` for teardown. |
| 3 | Runs inside the workflow event context, AFTER the call's own `cleanup` option (also when that one throws). |
| 4 | A throwing/rejecting cleanup is logged; the run's result/error is unchanged; other cleanups still run. Not awaited. |
| 5 | Same function attached twice = once. Returns a detach function. |

Per-call teardown stays the `cleanup` run option — see [event-wf.md](event-wf.md).

---

## Error Handling

### Step handler errors

Step-handler errors (other than `StepRetriableError`) propagate from `app.start()` / `app.resume()` — wrap calls in `try/catch`:

```ts
try {
  const output = await app.start('my-flow', { result: 0 })
} catch (error) {
  console.error('Workflow failed:', (error as Error).message)
}
```

The run is over. After a failed `resume()`, the stored text of the last pause can be resumed again.

### StepRetriableError

Signals a recoverable failure. The engine catches it and returns a **failed output** (it does NOT propagate as an exception): `output.finished === false` with `output.error` set to the original error. Recover via the output, not `try/catch`:

```ts
import { StepRetriableError } from '@wooksjs/event-wf'

app.step('fetch-data', {
  handler: async (ctx) => {
    try {
      ctx.data = await fetchFromApi()
    } catch {
      throw new StepRetriableError(new Error('API temporarily unavailable'))
    }
  },
})

const output = await app.start('my-flow', {})
if (!output.finished && output.error) {
  // store output.state; a timer or a job resumes it. Wooks never retries by itself
  const next = await app.resume(output.state)
}
```

Constructor: `originalError: Error`, then optional `errorList` (details for the caller), `inputRequired`, `expires` (when the run is thrown away, not when to retry).

- Context changes made before the throw stay: write the context after the call that can fail. No limit of tries: count them yourself.
- Under an outlet trigger leave `inputRequired` out or pass `outletHttp(form)`; any other value is a 500. For a wrong input show the form again instead ([wf-outlets.md](wf-outlets.md#outlet-signal-helpers)).

- `output.retry(input?)` on the failed output keeps `spy`/`cleanup`, not `strategy`/`eventContext`; re-pass them via `app.resume(output.state, opts)` when needed.
- Function handlers may throw it or return it; string handlers return it as the value of their expression (see [event-wf.md](event-wf.md#string-handlers)).

---

## Testing

> **Give each app its own router.** Apps created without a second argument share one, and the first step with an id wins: a second test that registers the same step id silently runs the **first** test's handler — a green suite hiding a mismatch. Use `createWfApp({}, new Wooks())` (from `wooks`), or `beforeEach(() => clearGlobalWooks())` when you cannot change how the app is created. See [event-wf.md](event-wf.md#rules--gotchas).

Test workflows by calling `app.start()` directly with explicit contexts:

```ts
import { createWfApp } from '@wooksjs/event-wf'

const app = createWfApp<{ count: number }>()

app.step('increment', {
  handler: (ctx) => { ctx.count++ },
})

app.flow('test-flow', [{ id: 'increment' }, { id: 'increment' }])

const output = await app.start('test-flow', { count: 0 })
expect(output.state.context.count).toBe(2)
expect(output.finished).toBe(true)
```

### Testing resume

```ts
app.step('needs-input', {
  input: 'number',
  handler: 'ctx.count += input',
})

app.flow('resume-flow', [{ id: 'needs-input' }])

const output = await app.start('resume-flow', { count: 0 })
expect(output.finished).toBe(false)

const saved = JSON.parse(JSON.stringify(output.state)) // as your store would keep it: shows lost Dates and Maps
const final = await app.resume(saved, { input: 42 })
expect(final.state.context.count).toBe(42)
expect(final.finished).toBe(true)
```

### Testing outlets

Send requests through the HTTP app without a port (`http.listen()` stays in another file):

```ts
async function post(body: object) {
  const res = await http.request('/checkout', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: res!.status, body: (await res!.json()) as { wfs?: string; finished?: boolean } }
}

const { body } = await post({ wfid: 'checkout' })
const done = await post({ wfs: body.wfs, input: { address: '1 Main St' } })
expect(done.body.finished).toBe(true)
expect((await post({ wfs: body.wfs })).status).toBe(410) // the token is used up
```

Worth a test for every emailed link: it works, it works once, and the browser that asked for it cannot go on. A store of your own: `expect(await checkWfStateStoreContract(() => new MyStore())).toEqual([])` from `@prostojs/wf/testing`.

---

## Low-level Context API

All imported from `@wooksjs/event-wf`. Normal step code uses `useWfState()` — use these only to seed/inspect WF contexts manually (custom drivers, tests):

- `wfKind` — the `'WF'` event kind; slots `schemaId`, `stepId`, `inputContext`, `indexes`, `input` read via `current().get(wfKind.keys.<slot>)`.
- `resumeKey` — boolean slot: `false` on start, `true` on resume; surfaced as `useWfState().resume`.
- `createWfContext(options, seeds, fn)` / `resumeWfContext(options, seeds, fn)` — run `fn` inside a fresh WF event context; `seeds` follows `TWFEventInput` (`{ schemaId, stepId, inputContext, indexes?, input? }`).
- `wfShortcuts` — `{ flow: 'WF_FLOW', step: 'WF_STEP' }`, the router pseudo-methods under which flows and steps are registered and looked up.
