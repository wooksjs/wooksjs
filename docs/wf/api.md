# Workflows API

Everything that `@wooksjs/event-wf` exports for writing, starting and watching workflows. The exports for forms, email links and stored state are in the [Outlets API](./outlets-api).

`useRouteParams`, `useLogger`, `useLocale`, `EventContext` and `EventContextOptions` come from `@wooksjs/event-core` and are exported here too. See the [Core API](/wooks/api).

## `createWfApp<T>(options?, wooks?)`

Creates the app, an instance of `WooksWf`. `T` is the type of the context.

```ts
import { createWfApp } from '@wooksjs/event-wf'

const wf = createWfApp<{ total: number }>({ strictStepIds: true })
```

| Option (`TWooksWfOptions`) | Default | Meaning |
|---|---|---|
| `strictStepIds` | `false` | `true`: two steps with the same id are an error. `false`: a warning, and the first one wins |
| `onNotFound` | | a function called when `start()` gets an id that fits no flow. It returns `{ id, init? }`: the id of the flow to run instead, and a function to run before its steps. It must have no other effect, because it may be [called several times](./access#keep-onnotfound-free-of-side-effects). A resume never calls it |
| `logger` | the logger of Wooks | for the messages of the app itself, such as a step registered twice. Whether it is also the one of `useLogger()` depends on [who creates the router](/wooks/advanced/logging#more-than-one-app) |
| `eventOptions` | | options for the [event context](/wooks/advanced/wooks-context) of each run. `eventOptions.logger` is always the one of `useLogger()` in a step |
| `router` | | [router options](/webapp/routing#router-options), if the app creates the shared router |

`wooks` is a router of its own, `new Wooks()`, or another app to [share one with](/wooks/shared-router).

## Steps and flows

### `wf.step(id, { handler, input? })`

Registers a [step](./steps). `id` may have [parameters](./steps#steps-with-parameters).

- `handler`: `(context, input) => result`, may be `async`, or a [text](./steps#string-handlers). Type: `TStepHandler<T, I, IR>`. See [what a step returns](./steps#what-a-step-returns).
- `input`: if it is set, the step [waits for an input](./input-and-resume#wait-for-input) before its handler runs, and this value is the `inputRequired`.

A step can return `{ inputRequired, expires?, errorList? }`. `expires` is a time in milliseconds, `errorList` holds details for the caller. Both appear in the result.

### `wf.flow(id, schema, prefix?, init?)`

Registers a [flow](./flows). The steps must be registered before.

| Argument | Meaning |
|---|---|
| `id` | the id, may have [parameters](./flows#flows-with-parameters) |
| `schema` | the items, see [`TWorkflowSchema`](#tworkflowschema-t) |
| `prefix` | put before each step id that has no leading `/`, with a `/` in between |
| `init` | `() => void \| Promise<void>`: [runs before the steps](./flows#run-code-before-the-steps) at every start and every resume |

It throws if a step is unknown or if this app already has a flow with this id. If another app on the same router has it, the first one wins and the log has a warning.

## Run

### `wf.start(id, context, options?)`

Starts a run. Resolves to a [result](#tflowoutput-t-i-ir) when the run has finished, waits, or stopped with a `StepRetriableError`. Rejects when a step throws another error or no flow has this id. `context` is not copied: the run changes the object that you pass.

| Option (`TWfRunOptions`) | Meaning |
|---|---|
| `input` | the input for the [first step](./input-and-resume#who-gets-the-input) |
| `eventContext` | the event the run belongs to, usually `current()`. Steps can then [read the request](./http-integration#read-the-request-in-a-step) |
| `spy` | a [spy](./observe) for this run only |
| `cleanup` | a [function called](./observe#clean-up-after-a-run) when the run ends or waits |
| `strategy` | `{ name }` of the state strategy, for code that [stores the state by itself](./outlets-api#store-the-state-without-a-trigger) |
| `expectSchemaId` | the registered id of the flow you expect. If `id` leads to another flow, `start()` rejects before anything runs |

### `wf.resume(state, options?)`

Continues a run from `state`, the `state` of an earlier result. Same options, except `expectSchemaId`, and same result. It runs the flow with exactly the id in the state, apart from leading slashes, or rejects with `Unknown schemaId: …`. [Use a state once](./input-and-resume#store-the-state-and-resume-later).

### `wf.resolveSchemaId(id, { eventContext }?)`

Resolves to the registered id of the flow that `start(id)` would run, or to `undefined`.

```ts
await wf.resolveSchemaId('export/csv') // 'export/:format'
await wf.resolveSchemaId('nothing') // undefined
```

It runs no step and no `init`, but asks `onNotFound`. Pass the same `eventContext` as to `start()`. To compare ids that may differ in leading slashes, use [`normalizeWfId()`](./outlets-api#normalizewfid-id).

### `wf.attachSpy(fn)`, `wf.detachSpy(fn)`

Add and remove a [spy](./observe). `attachSpy()` returns a function that removes it.

```ts
type TWorkflowSpy<T, I, IR> = (
  event: string,
  output: string | undefined | { fn: string | Function; result: boolean },
  run: { state; finished: boolean; stepId: string; inputRequired?; error?; errorList?; expires?; interrupt? },
  ms?: number,
) => void
```

### `wf.attachCleanup(fn)`

Runs `fn` after [every run](./observe#clean-up-after-a-run). Returns a function that removes it.

## Results

### `TFlowOutput<T, I, IR>`

The result of `start()` and `resume()`. `T` is the type of the context, `I` of the input, `IR` of `inputRequired`. It has one of three forms:

| Field | Finished | Waits | Stopped with an error |
|---|---|---|---|
| `finished` | `true` | `false` | `false` |
| `state` | yes | yes | yes |
| `stepId` | yes | yes | yes |
| `inputRequired` | | yes | if the step gave one |
| `error` | | | the original error |
| `errorList` | | if the step gave one | if the step gave one |
| `expires` | | if set | if set |
| `resume(input)` | | yes | |
| `retry(input?)` | | | yes |

- `state` is `{ schemaId, context, indexes }`, and `flowParams` if the flow has parameters. `indexes` is empty at the end. Store it whole.
- `stepId` is the last step that was called, with its prefix, as in the flow.
- `resume()` and `retry()` do the same as `wf.resume(result.state, { input })`. They keep `spy` and `cleanup`, but not `eventContext` and `strategy`. They are not part of `state`.

To find out in code which one you have, check `finished`, then `error`. To call `resume()`, check `if (result.resume)`.

### `StepRetriableError`

Throw or return it in a step to [stop the run and try again later](./errors#stop-and-try-again-later).

```ts
new StepRetriableError(
  originalError: Error,
  errorList?: unknown, // details for the caller
  inputRequired?: IR, // what the next try needs
  expires?: number, // a time in milliseconds
)
```

## Schema

### `TWorkflowSchema<T>`

An array of these items. A condition is a function `(context: T) => boolean | Promise<boolean>` or a [text](./flows#conditions-as-text).

| Item | Meaning |
|---|---|
| `'id'` | run the step |
| `{ id, condition?, input? }` | run the step, under a condition, with an [input](./flows#give-a-step-its-input) |
| `{ steps, condition? }` | a group of items, under a condition |
| `{ steps, while, condition?, maxRounds? }` | repeat the group while the condition holds. `maxRounds`: rounds without a pause before the run fails, by default 10,000 |
| `{ break }` | leave the list of steps this item stands in, if the condition holds |
| `{ continue }` | skip the rest of this list. A loop goes on with its next round |

## Composables

### `useWfState()`

The current run, in a step, in `init` and in every function they call.

| Member | Value |
|---|---|
| `ctx<T>()` | the context |
| `input<I>()` | the input of `start()` or `resume()` for the first step that runs, then `undefined`. The [input in the flow](./flows#give-a-step-its-input) is not in it |
| `stepId()` | the id of the step with a leading `/`, such as `/notify/email`. `null` in `init` |
| `schemaId` | the registered id of the flow, such as `export/:format` |
| `flowParams<P>()` | the [parameters of the flow](./flows#flows-with-parameters) |
| `resume` | `true` while the run is resumed |
| `indexes()` | the place in the flow at this moment: `[2]` is the third item, `[1, 0]` the first item of a sub-flow |

The others are in the [table of composables](./composables#what-there-is).

## For adapters

You need these only to build something of your own on top of the engine, such as an [adapter](/wooks/advanced/wooks-adapter).

| Export | What it is |
|---|---|
| `WooksWf<T, IR>` | the class behind `createWfApp()`. `new WooksWf(options?, wooks?)` |
| `wfKind` | the [event kind](/wooks/advanced/wooks-context#event-kinds) of a run, for code that must know in which kind of event it runs |
| `resumeKey`, `flowParamsKey` | the keys behind `resume` and `flowParams()` of `useWfState()`. Type: `TWfFlowParams` |
| `createWfContext(options, values, fn)`, `resumeWfContext(…)` | run `fn` in the context of a new or a resumed run. `values` is `{ schemaId, stepId, inputContext, indexes, input }`, type `TWFEventInput` |
| `wfShortcuts` | the names of the router methods: `{ flow: 'WF_FLOW', step: 'WF_STEP' }` |
