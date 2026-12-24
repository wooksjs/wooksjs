# Spies and Cleanup

A **spy** is a function that Wooks calls at each event of a run: a step is done, a condition was checked, a run stops. Use it to log, to measure time or to keep a record. A **cleanup** runs when a run ends or waits.

## Watch all runs

```ts
import { createWfApp } from '@wooksjs/event-wf'

const wf = createWfApp<{ total: number }>()

const stop = wf.attachSpy((event, output, run, ms) => {
  if (event === 'step') console.log(`${run.stepId} took ${ms} ms`)
  if (event === 'error') console.log(`${run.stepId} failed: ${output}`)
})

// later, when you no longer need it
stop()
```

`wf.detachSpy(fn)` removes a spy too. To watch one run only, pass the function to `start()` or `resume()`:

```ts
await wf.start('checkout', { total: 30 }, { spy: (event) => console.log(event) })
```

`result.resume()` and `result.retry()` keep this spy, but `wf.resume()` needs it again.

## The arguments of a spy

| Argument | What it is |
|---|---|
| `event` | the name of the event, see below |
| `output` | depends on the event: an id, an error message, or `{ fn, result }` for a condition |
| `run` | the run at this moment: `state` (with `schemaId` and `context`), `stepId`, `finished`, and `inputRequired`, `error`, `errorList`, `expires` if they are set |
| `ms` | how long the step or the condition took. Only for `step` and the `eval-…` events |

## The events

| Event | When | `output` |
|---|---|---|
| `workflow-start` | `start()` begins | flow id |
| `workflow-end` | the run finished | flow id |
| `workflow-interrupt` | the run waits, or a step stopped with a `StepRetriableError` | flow id |
| `resume-start`, `resume-end`, `resume-interrupt` | the same for `resume()` | flow id |
| `step` | a step returned, also when it asks for input | step id |
| `error` | a step or a condition threw an ordinary error, and the run fails | error message |
| `eval-condition-fn` | a `condition` was checked | `{ fn, result }` |
| `eval-while-cond` | a `while` was checked | `{ fn, result }` |
| `eval-break-fn`, `eval-continue-fn` | a `break` or `continue` was checked | `{ fn, result }` |
| `subflow-start`, `subflow-end`, `subflow-interrupt` | a group of `steps` begins, ends or stops | empty string |

What is easy to miss:

- **A step that throws has no `step` event.** An ordinary error gives `error`. A thrown `StepRetriableError` gives only `workflow-interrupt` or `resume-interrupt`, with `run.error` set.
- **`error` comes once per level.** An error in a step inside one group is reported twice: by the group and by the flow.
- **A resumed run has its own events.** If you count waiting runs by `workflow-interrupt` alone, you miss those that wait a second time.
- **An unknown flow id has no event at all.** `start()` rejects before the run begins.

A spy is called in the middle of the run, and the run goes on when it returns. So keep it short. If a spy throws, the error is logged and the run goes on. The run does not wait for a promise: an `async` spy has to catch its own errors.

`run.state.context` is the real context, not a copy. Do not change it, and do not log it whole if it holds personal data.

## Clean up after a run

`cleanup` runs when this `start()` or `resume()` is over, whether the run finished, waits or failed:

```ts
await wf.start('checkout', { total: 30 }, { cleanup: () => connection.release() })
```

If it throws, `start()` rejects with that error, so let it not fail. `result.resume()` and `result.retry()` call it again at their end.

For all runs of the app, however they are started, also by a [trigger](./outlets), attach it once:

```ts
import { useWfState } from '@wooksjs/event-wf'

const detach = wf.attachCleanup(() => {
  console.log(`${useWfState().schemaId} is over or waits`)
})
```

- It runs after the `cleanup` of the call, also when that one throws or the flow id is unknown.
- It runs inside the run, so composables work.
- If it throws or rejects, the error is logged as `Workflow cleanup failed`. The result of the run stays the same, and other cleanups still run.
- The run does not wait for a promise.
- The same function attached twice runs once. `detach()` removes it.

## Next

- [Testing](./testing): check in a test which steps have run.
- [Trace events](/wooks/observability): connect runs to a tracing tool.
- [Errors and retries](./errors)
