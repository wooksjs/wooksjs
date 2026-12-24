# @wooksjs/event-wf -- Workflow Core

For outlets (HTTP/email delivery), see [wf-outlets.md](wf-outlets.md). For parent context, spies, error handling, testing, see [wf-advanced.md](wf-advanced.md).

## Contents

- [Mental Model](#mental-model)
- [App Setup](#app-setup) — `createWfApp<T>`, `TWooksWfOptions`
- [Starting and Resuming](#starting-and-resuming) — `start`, `resume`, `TFlowOutput`
- [Defining Steps](#defining-steps) — `app.step`, function & string handlers
- [String Handlers](#string-handlers) — what they can use, no untrusted text
- [Parametric Steps](#parametric-steps) — named params, regex, wildcards, parametric flow IDs
- [Defining Flows](#defining-flows) — `app.flow`, init function
- [Schema Syntax](#schema-syntax) — items, conditions, loops, subflows
- [useWfState](#usewfstate-composable) — `ctx<T>()`, `input<I>()`, `schemaId`, `stepId`, `indexes`, `resume`
- [User Input and Pause/Resume](#user-input-and-pauseresume) — who gets the input
- [Store the State](#store-the-state) — rules for `output.state`
- [Patterns](#patterns) — calculator, interactive wizard
- [Rules & Gotchas](#rules--gotchas)

## Mental Model

`@wooksjs/event-wf` wraps the `@prostojs/wf` workflow engine, adding composable context
management via `AsyncLocalStorage`. Each workflow execution gets its own isolated context store.

Key principles:

- **Steps are route handlers** -- registered with IDs resolved via the Wooks router, supporting
  parametric IDs (`:param`), wildcards, and regex constraints.
- **Flows are schemas** -- arrays that define execution order with conditions, loops, and branching.
- **Pause and resume** -- workflows can pause for user input and resume from serialized state.
- **String-based handlers** -- step handlers can be JavaScript strings (`'ctx.result += input'`),
  storable in a database, but [never from user input](#string-handlers).
- **Outlets** -- delivery channels (HTTP responses, emails) for pause/resume interactions with
  external systems.

---

## App Setup

### `createWfApp<T>(opts?, wooks?)`

Create a workflow app. Generic `T` is the workflow context type.

```ts
import { createWfApp } from '@wooksjs/event-wf'

const app = createWfApp<{ result: number }>()
```

Pass a second argument to share a Wooks router with another adapter:

```ts
import { createHttpApp } from '@wooksjs/event-http'
const httpApp = createHttpApp()
const wfApp = createWfApp<{ result: number }>({}, httpApp)
```

Or share between two WF apps:

```ts
import { Wooks } from 'wooks'
const wooks = new Wooks()
const app1 = createWfApp({}, wooks)
const app2 = createWfApp({}, wooks)
```

### TWooksWfOptions

- `onNotFound` — handler invoked when `start()` finds no flow for the id (never on `resume()`). Must return `{ id, init? }` and be pure — `resolveSchemaId()` also calls it (see [wf-outlets.md](wf-outlets.md#access-control-allow--resumeonly--startonly--block) rule 5).
- `logger` — `TConsoleBase` for the app's own messages (duplicate-step warnings, etc.); for `useLogger()` in steps see [event-core.md](event-core.md#useloggertopic-ctx).
- `eventOptions` — options of every run's event context, e.g. `{ parent }`.
- `router` — only for the first app on the shared router ([router.md](router.md#configuration)).
- `strictStepIds` — throw on duplicate `WF_STEP` id instead of warn (default `false`).

Step errors reject `start()`/`resume()` — see [wf-advanced.md](wf-advanced.md#error-handling).

Duplicate step ids are not fatal by default — the **first** registration wins, later ones are ignored with a `logger.warn`. Set `strictStepIds: true` to throw instead (see [Rules & Gotchas](#rules--gotchas)).

---

## Starting and Resuming

### `app.start(schemaId, inputContext, opts?)`

Start a new workflow execution.

```ts
const output = await app.start('my-flow', { result: 0 })

const output = await app.start('my-flow', { result: 0 }, {
  input: 5,
  eventContext: current(),
})
```

Parameters:
- `schemaId` -- flow ID registered with `app.flow()`
- `inputContext` -- initial context object (`T`); not copied, the run changes it
- `opts` -- optional `TWfRunOptions`:
  - `input` -- input for the first step that runs, see [who gets the input](#who-gets-the-input)
  - `spy` -- spy function for observing step execution
  - `cleanup` -- cleanup function called when execution ends (finished, paused, failed). For teardown after every run use `app.attachCleanup(fn)` — see [wf-advanced.md](wf-advanced.md#app-wide-cleanup)
  - `eventContext` -- parent `EventContext` to link to (pass `current()` from an active scope)
  - `strategy` -- `{ name: string }`, initial state strategy name for this run (named-registry outlets). The adapter carries only the name; on pause the post-swap name is reflected on `output.inputRequired.stateStrategy`. See [wf-outlets.md](wf-outlets.md).

### `app.resume(state, opts?)`

Resume a previously paused workflow from saved state.

```ts
const resumed = await app.resume(output.state, { input: userInput })
```

`opts` accepts the same `TWfRunOptions` as `start()`. `start()` also takes `expectSchemaId`: the registered flow id the caller judged — if `schemaId` resolves to another flow, `start()` throws before `init` or any step.

`resume()` dispatches ONLY to the flow registered under exactly `state.schemaId` (a `flow()` registration on the same router — first registration wins, like the router — or a custom WF_FLOW handler whose own id equals it), else to the `flow()` registration equal up to leading slashes (`'x'` ↔ `'/x'`). Never via routing look-alikes (`'ADMIN'` under `ignoreCase`, `'/admin'`, an instance id) and never via `onNotFound` — otherwise it rejects with `Unknown schemaId: <id>`, as `start()` does. Flow route params come from `state.flowParams` (persisted at start), not from the stored pattern.

### `app.resolveSchemaId(id)`

`await app.resolveSchemaId('process/json', { eventContext? })` → `'process/:type'`: the registered flow id (as passed to `flow()`) that `start(id)` would run — same rule as `start()`: first matching route handler (router decoding, `ignoreCase`, params, wildcards), else `onNotFound`; `undefined` if neither. Runs no step and no `init`; a `flow()` handler is not called, a custom `WF_FLOW` handler / `onNotFound` IS called (keep them pure) — in a throwaway WF context with the requested `schemaId` and route params, parented to `eventContext` (pass the parent you pass to `start()`). A paused run stores this registered id as `state.schemaId`, not the id it was started with. The outlet trigger uses it to check `allow`/`block` — see [wf-outlets.md](wf-outlets.md#access-control-allow--resumeonly--startonly--block).

### `TFlowOutput<T, I, IR>`

Return type of both `start()` and `resume()` — discriminated by `output.finished`:

- **Finished** — `finished: true`; final context at `output.state.context`.
- **Paused** (waiting for input) — `finished: false` with `inputRequired` (the step's input descriptor or outlet signal), `resume(input)`, optional `expires` / `errorList`.
- **Failed (retriable)** — `finished: false` with `error` (the original `Error`) and `retry(input?)`; produced when a step throws/returns `StepRetriableError` — see [wf-advanced.md](wf-advanced.md#error-handling).
- All variants carry `state` (`{ schemaId, context, indexes, meta? }` — plain JSON, see [Store the State](#store-the-state)) and `stepId`.

Distinguish paused from failed by checking `output.error`.

### Checking completion

```ts
const output = await app.start('my-flow', { result: 0 })

if (output.finished) {
  console.log('Final result:', output.state.context)
} else if (output.inputRequired) {
  console.log('Workflow paused, needs:', output.inputRequired)
  // Save output.state for later resume
}
```

### Convenience `resume()` on output

```ts
const output = await app.start('login-flow', {})
if (!output.finished && output.resume) {
  const final = await output.resume(userCredentials)
}
```

`output.resume()` re-passes only `spy`/`cleanup` — it does NOT carry forward `eventContext` or `strategy`. If you used those, call `app.resume(output.state, { input, eventContext, strategy })` instead.

---

## Defining Steps

### `app.step(id, opts)`

Register a reusable step.

```ts
app.step('double', {
  handler: (ctx) => { ctx.result *= 2 },
})

app.step('add', {
  input: 'number',
  handler: 'ctx.result += input',
})
```

Parameters:
- `id` -- step identifier. Supports router syntax: `'add/:n'`, `'process/*'`.
- `opts.handler` -- `(ctx: T, input?: I) => void | { inputRequired: IR; expires?: number; errorList?: unknown }` (or return a `StepRetriableError`) -- returning `{ inputRequired }` pauses the workflow; `void` continues. Or a JavaScript string. Any other returned value is ignored, a plain `Error` too: throw it.
- `opts.input` -- optional description of the input (any value; it becomes `inputRequired`). When present, the
  handler runs only when there is an input, else the workflow pauses. Only `undefined` counts as missing.
  TypeScript gives the answer the type of the description: if they differ, write `app.step<any>(…)`.
- The `input` parameter is typed, not checked: validate what comes from a client.
- A falsy `inputRequired` (`false`, `0`, `''`, `null`) does not pause.

### Function handlers

Receive workflow context and optional input. Can use composables:

```ts
app.step('process-item', {
  handler: (ctx, input) => {
    ctx.items.push(input)
  },
})

app.step('add/:n', {
  handler: () => {
    const { ctx } = useWfState()
    const context = ctx<{ result: number }>()
    context.result += Number(useRouteParams().get('n'))
  },
})
```

---

## String Handlers

JavaScript expressions with access to `ctx` (context) and `input`:

```ts
app.step('add', { input: 'number', handler: 'ctx.result += input' })
app.step('set-name', { input: 'string', handler: 'ctx.name = input' })
app.step('multiply', { handler: 'ctx.result *= 2' })
```

Useful when workflow definitions are stored in a database -- serializable and loadable dynamically.

**Not a security sandbox:** the text runs as JavaScript in your process and can escape its scope. Never build
handlers, conditions or schemas from user input. By name the scope offers `ctx`, `input`, `StepRetriableError` and JavaScript's
own globals (`Math`, `JSON`); `console`, `process`, `fetch` are `null`. The text is ONE expression: no `if`, `throw`, `return`.
To fail retriably: `'ctx.total < 0 ? new StepRetriableError(new Error("Negative total")) : undefined'`.
Use function handlers for anything needing Node.js APIs, imports, async operations, or composables.

---

## Parametric Steps

Step IDs support the same router syntax as HTTP routes. A step with a plain id wins over a pattern that also fits.

### Named parameters

```ts
app.step('add/:n', {
  handler: () => {
    const { ctx } = useWfState()
    ctx<{ result: number }>().result += Number(useRouteParams().get('n'))
  },
})

app.flow('calculate', ['add/5', 'add/10', 'add/3'])
```

### Regex-constrained parameters

```ts
app.step('multiply/:factor(\\d+)', {
  handler: () => {
    const { ctx } = useWfState()
    ctx<{ result: number }>().result *= Number(useRouteParams().get('factor'))
  },
})
```

### Wildcard steps

```ts
app.step('log/*', {
  handler: () => {
    const message = useRouteParams().get('*')
    console.log(message)
  },
})

app.flow('verbose', ['log/starting', 'process', 'log/done'])
```

### Parametric flow IDs

```ts
app.flow('process/:type', ['validate', 'transform', 'save'])

await app.start('process/csv', { data: rawData })
await app.start('process/json', { data: rawData })
```

Reading the flow's params (`type` = `'csv'`):

| Where | How |
| --- | --- |
| flow `init`, any step | `useWfState().flowParams<{ type: string }>().type` |
| flow `init` only | `useRouteParams().get('type')` |

- Inside a step, `useRouteParams()` returns the STEP's own route params (parametric step ids like `'greet/:who'`), never the flow's — use `flowParams()`.
- The paused state stores `schemaId: 'process/:type'` plus `flowParams: { type: 'csv' }`; resume restores them (any strategy — they travel inside the persisted state).

---

## Defining Flows

### `app.flow(id, schema, prefix?, init?)`

Register a flow -- an ordered sequence of steps.

```ts
app.flow('calculate', [
  { id: 'add', input: 5 },
  { id: 'add', input: 2 },
  { id: 'double' },
])
```

Parameters:
- `id` -- flow identifier. Supports router syntax (e.g. `'process/:type'`).
- `schema` -- array of step references, conditions, and loops (see Schema Syntax).
- `prefix` -- optional prefix put before the step IDs, with a `/`; an id that begins with `/` stays as it is.
- `init` -- optional async function; runs before EVERY start AND resume of the flow.

### Flow init function

Runs in the workflow context before EVERY start and resume -- use it for lazy setup, not
unconditional context initialization (on resume it re-runs against the restored context).
Guard context writes with `useWfState().resume`:

```ts
app.flow('my-flow', ['step1', 'step2'], '', () => {
  const { ctx, resume } = useWfState()
  if (!resume) ctx<{ result: number }>().result = 0 // don't clobber restored context on resume
})
```

---

## Schema Syntax

Flow schemas are arrays of step references and control structures.

### Schema item forms

A schema (`TWorkflowSchema<T>`) is an array; each item is one of:

- `'step-id'` -- string shorthand for a step reference.
- `{ id, input?, condition? }` -- step reference with static input and/or condition. The input of `start()`/`resume()`
  **replaces** the static one (two objects are merged, the caller wins): never put a price or a permission there for the
  first step or a step that pauses.
- `{ steps, condition?, while?, maxRounds? }` -- subflow: nested schema, optionally conditional or looped.
- `{ break: cond }` / `{ continue: cond }` -- loop controls (mutually exclusive).

Conditions are either string expressions (evaluated against the context, see below) or
`(ctx: T) => boolean | Promise<boolean>` functions.

### Step references -- three forms

```ts
// 1. String shorthand
app.flow('f1', ['step1', 'add/5', 'add/10'])

// 2. Object with ID and optional input
app.flow('f2', [
  { id: 'add', input: 5 },
  { id: 'process', input: { key: 'value' } },
])

// 3. Mixed
app.flow('f3', ['step1', { id: 'add', input: 5 }, 'step2'])
```

### Conditional execution

Skip steps or groups based on runtime conditions:

```ts
app.flow('order', [
  'check-inventory',
  { id: 'apply-discount', condition: 'order.total > 100' },
  {
    condition: 'order.type !== "digital"',
    steps: ['pack-item', 'ship-item'],
  },
  'send-confirmation',
])
```

Conditions are JavaScript expressions evaluated against the workflow context. Context properties
are the evaluation scope directly (not via `ctx.` prefix):

```ts
// If context is { result: 5, items: [] }:
// condition: 'result > 3'       -> true
// condition: 'items.length > 0' -> false
// condition: 'missing > 3'      -> throws `missing is not defined`, the run fails
```

Give every field that a string condition names a value at the start (`undefined` is enough), or use a function.

### Loops (`while`)

Repeat a group of steps while a condition is true:

```ts
app.flow('retry-flow', [
  {
    while: 'attempts < 5 && !success',
    steps: [
      { id: 'attempt' },
      { break: 'success' },
    ],
  },
])
```

Loop constructs:
- `while` -- condition (string or function) evaluated before each iteration (not again when a paused iteration resumes)
- `maxRounds` -- rounds one run may take without a pause (default 10,000); one more throws, so an endless loop fails instead of hanging the process. A resume counts from zero
- `break` -- condition; if truthy, exits the loop (at the top level it ends the flow: finished)
- `continue` -- condition; if truthy, skips to next iteration

`break` / `continue` act on the `steps` list they stand in: in a group nested in the loop body they end only that group. A resume re-enters exactly the paused step without re-checking its `condition` or those around it.

### Nested subflows

Group steps for conditional execution or organizational clarity:

```ts
app.flow('deploy', [
  'build',
  {
    condition: 'env === "production"',
    steps: [
      'run-tests',
      'run-security-scan',
      {
        condition: 'securityPassed',
        steps: ['deploy-to-prod', 'notify-team'],
      },
    ],
  },
  {
    condition: 'env === "staging"',
    steps: ['deploy-to-staging'],
  },
])
```

---

## useWfState Composable

Primary composable for accessing workflow execution state from within step handlers.

```ts
import { useWfState } from '@wooksjs/event-wf'

app.step('my-step', {
  handler: () => {
    const { ctx, input, schemaId, stepId, indexes, resume, flowParams } = useWfState()

    ctx<MyContext>()    // mutable workflow context (type T)
    input<MyInput>()   // input of start()/resume() for the first step that runs, else undefined
    schemaId           // flow ID being executed (registered id, e.g. 'user/:id')
    flowParams<{ id: string }>() // flow route params ('user/:id' started as 'user/42' → { id: '42' }) — see Parametric flow IDs
    stepId()           // normalized '/<id>' of the current step ('/add/5'), null before the first step
    indexes()          // position in the schema: [2], or [1, 0] in a subflow
    resume             // boolean: true if this is a resumed execution
  },
})
```

### `ctx<T>()`

Returns the mutable workflow context shared across all steps:

```ts
app.step('transform', {
  handler: () => {
    const { ctx } = useWfState()
    const context = ctx<{ items: string[]; processed: boolean }>()
    context.items = context.items.map(s => s.toUpperCase())
    context.processed = true
  },
})
```

### `input<I>()`

Returns the input of this `start()` / `resume()` call, for the first step that runs. **The static `input` of the schema is NOT in it**: that one arrives only as the second argument of the handler.

---

## User Input and Pause/Resume

When a step declares an `input` type but no input is provided in the schema, the workflow pauses:

```ts
app.step('get-email', {
  input: 'string',
  handler: 'ctx.email = input',
})

app.step('send-welcome', {
  handler: (ctx) => sendEmail(ctx.email, 'Welcome!'),
})

app.flow('onboarding', [
  { id: 'get-email' },    // no input -> workflow pauses
  { id: 'send-welcome' },
])

const output = await app.start('onboarding', {})
// output.finished === false
// output.inputRequired === 'string'  (the step's input descriptor)

const final = await app.resume(output.state, { input: 'user@example.com' })
// final.finished === true
```

### Ask from the handler

```ts
const app = createWfApp<{ id: string; address?: string }>()

app.step('address', {
  handler: (order, input?: { address?: string }) => {
    if (!input?.address) return { inputRequired: { fields: ['address'] } } // may add `expires` (ms timestamp)
    order.address = input.address
  },
})
```

Under an [outlet trigger](wf-outlets.md) neither form works (500 `WF_UNKNOWN_OUTLET`): return `outletHttp(form)` there.

### Who gets the input

- ONE step gets it: the first one that runs. Save in the context what later steps need.
- At a start, a step or group skipped by its `condition` leaves it for the next; a group that was entered and a `break` / `continue` item use it up, even when no step ran in them.
- At a resume the waiting step runs again from its first line, now with the input: do nothing before `if (!input)` that must not happen twice. Steps before it do not run again.

### Composables do not survive a pause

Your own `defineWook` / `cached` data lives for one `start()` or one `resume()`. A list of errors collected there is empty after the answer, and wrong input passes. Keep everything later steps need in the context (plain JSON data: a `Date` comes back as a string, a `Map` empty).

---

## Store the State

```ts
const output = await app.start('delivery', { id: 'A-1' })
if (!output.finished) await db.paused.insert({ id, userId, state: JSON.stringify(output.state) })

// later, in another request
const row = await db.paused.takeById(id) // read AND delete in one operation
const next = await app.resume(JSON.parse(row.state), { input: { address: '1 Main St' } })
```

| # | Rule |
| - | ---- |
| 1 | **Never take the state from the client** (it decides flow, step and data) and never send it there. Send an id, or use the [outlet trigger](wf-outlets.md). |
| 2 | Use a state once: with a separate read and delete two requests both resume, and the customer pays twice. |
| 3 | Store the text, not the object: a run changes the state object it gets. Resuming it a second time goes on elsewhere, a finished one starts from the beginning. After a rejected `resume()` the stored text can be resumed again. |
| 4 | Compare the stored owner with the user who resumes. Store the new state when the run pauses again. |
| 5 | The state holds a position, not a step id: changing the order of a flow breaks waiting runs. Register the changed flow under a new id until the old runs are over. |
| 6 | `output.expires` is not enforced by `resume()`: store and compare it yourself. |

---

## Patterns

### Calculator workflow

```ts
const app = createWfApp<{ result: number }>()

app.step('add', { input: 'number', handler: 'ctx.result += input' })
app.step('multiply', { input: 'number', handler: 'ctx.result *= input' })
app.step('add/:n', {
  handler: () => {
    const { ctx } = useWfState()
    ctx<{ result: number }>().result += Number(useRouteParams().get('n'))
  },
})

app.flow('calculate', [{ id: 'add', input: 10 }, { id: 'multiply', input: 2 }, 'add/5'])

const output = await app.start('calculate', { result: 0 })
// result: (0 + 10) * 2 + 5 = 25
```

### Interactive wizard

```ts
const app = createWfApp<{ name?: string; email?: string; plan?: string }>()

app.step('get-name', { input: 'string', handler: 'ctx.name = input' })
app.step('get-email', { input: 'string', handler: 'ctx.email = input' })
app.step('get-plan', { input: 'string', handler: 'ctx.plan = input' })

app.flow('signup', ['get-name', 'get-email', 'get-plan'])

// Each step pauses for user input
let output = await app.start('signup', {})
output = await app.resume(output.state, { input: 'Alice' })
output = await app.resume(output.state, { input: 'a@b.com' })
output = await app.resume(output.state, { input: 'pro' })
// output.finished === true
```

---

## Rules & Gotchas

| #   | Invariant |
| --- | --------- |
| 1   | Provide `<T>` to `createWfApp<T>()` and `ctx<T>()` for type safety. |
| 2   | `start()` / `resume()` return Promises — `await` them. |
| 3   | Composables must be called inside a step handler (or flow `init`, which runs in context). |
| 4   | String handlers and conditions are no sandbox: never from user input. Use function handlers for anything non-trivial. |
| 5   | Step IDs are router paths: `'process/items'` is two segments. Use `'process-items'` for flat IDs. |
| 6   | Step IDs must be unique: re-registering an id is **first-win** (later handler ignored) + a `logger.warn`. Set `strictStepIds: true` to throw instead. A plain id next to a pattern that also matches it (`notify/email`, `notify/:channel`) is a step of its own and is preferred. |
| 7   | Flow ids throw on duplicate within the same app instance; across apps sharing a router they are first-win like step ids. |
| 8   | Register steps before the flows that reference them — `flow()` validates step ids against the router at registration and throws `Step "/<id>" not found.` otherwise. |
| 9   | The router is a process-global singleton unless you pass an explicit `Wooks`/adapter to `createWfApp`, so step ids collide **across apps too**. In tests: `createWfApp({}, new Wooks())` — see [wf-advanced.md](wf-advanced.md#testing). |
| 10  | Conditions access context properties directly: `'result > 10'` checks `context.result` (no `ctx.` prefix). |
| 11  | Input goes to one step only, and the caller's input replaces the static one — see [who gets the input](#who-gets-the-input). |
| 12  | Flow `init` runs before EVERY start and resume — guard context initialization with `useWfState().resume`. |
| 13  | Prefer parametric steps over duplication (`add/:n` vs `add-5`/`add-10`); keep branching in schema conditions, not handler code. |
| 14  | Do not modify `output.state`; use each stored state once — see [Store the State](#store-the-state). |
| 15  | Step errors propagate from `start()`/`resume()` — see [wf-advanced.md](wf-advanced.md#error-handling). |
