import type { TFlowOutput } from '@prostojs/wf'
import type { WfOutlet, WfState, WfStateStrategy } from '@prostojs/wf/outlets'

import type { WfPauseRequest } from '../pause-request'

export interface WfOutletTokenConfig {
  /** Where to read state token from incoming request (default: `['body', 'query', 'cookie']`) */
  read?: Array<'body' | 'query' | 'cookie'>
  /** Where to write state token in response (default: `'body'`) */
  write?: 'body' | 'cookie'
  /** Parameter name for state token (default: `'wfs'`) */
  name?: string
  /**
   * The `Secure` attribute of the token cookie. Default: set for a request that came over HTTPS
   * (behind a proxy: as the app's `trustProxy` tells). Set `true` when a proxy that the app does
   * not trust ends HTTPS.
   */
  secure?: boolean
}

export interface WfOutletTriggerConfig {
  /**
   * Flows that may be started or resumed through this trigger — fails closed:
   * a flow is admitted only if an entry equals its **registered id** (the
   * pattern for a parametric flow, e.g. `'user/:id'`), ignoring leading
   * slashes. Omitted: every flow is allowed. `[]`: none. Full rules: Outlets
   * guide → "Access Control".
   */
  allow?: string[]
  /**
   * Flows that may be **resumed** through this trigger but never **started**
   * (e.g. an invite flow an admin starts elsewhere, resumed here from the
   * emailed link). Additive to `allow`: a flow listed here needs no `allow`
   * entry to be resumed.
   *
   * - start — refused (`WF_FORBIDDEN`, reason `'not-allowed'`), like `block`
   *   matches: the flow each entry runs plus the flow registered under exactly
   *   it. Wins over `allow`.
   * - resume — admitted when an entry equals the flow's **registered id**
   *   (ignoring leading slashes), like `allow`.
   *
   * `block` still wins over both. `[]`: no effect. Full rules: Outlets guide →
   * "Access Control".
   */
  resumeOnly?: string[]
  /**
   * Flows that may be **started** through this trigger but never **resumed**
   * (e.g. an invite flow an admin starts here, whose emailed link is accepted
   * only on another trigger) — the mirror of `resumeOnly`. Additive to `allow`:
   * a flow listed here needs no `allow` entry to be started.
   *
   * - start — admitted when an entry equals the flow's **registered id**
   *   (ignoring leading slashes), like `allow`.
   * - resume — refused (`WF_FORBIDDEN`, reason `'not-allowed'`; the token is
   *   not consumed), like `block` matches: the flow each entry runs plus the
   *   flow registered under exactly it. Wins over `allow`.
   *
   * `block` still wins over both. `[]`: no effect. A flow in both `startOnly`
   * and `resumeOnly` can be neither started nor resumed. Full rules: Outlets
   * guide → "Access Control".
   */
  startOnly?: string[]
  /**
   * Flows refused on start and on resume through this trigger: for every
   * entry, the flow that id runs plus the flow registered under exactly it
   * (`'user/42'` blocks the whole `'user/:id'` flow). Wins over `allow`,
   * `resumeOnly` and `startOnly`. Full rules: Outlets guide → "Access Control".
   */
  block?: string[]
  /**
   * State persistence strategy. Two forms:
   *
   * - **Single-strategy shortcut**: pass a `WfStateStrategy` directly. The
   *   trigger registers it internally under the name `'default'`.
   * - **Named map**: `{ strategies, default }` where `strategies` is a
   *   `Record<name, WfStateStrategy>` and `default` is either the name to use
   *   on workflow start or a function `(wfid, flowId) => name` that picks per
   *   workflow (arguments as for `initialContext`). Steps may then call `swapStrategy(name)` to escalate the *next* outlet
   *   pause to a different strategy.
   *
   * The active strategy name is embedded in the issued token as `<name>.<raw>`,
   * so resume always picks the strategy that persisted the state. Each
   * strategy can therefore have its own independent storage (no need for
   * shared keyspaces between strategies).
   *
   * Strategy names must match `/^[A-Za-z0-9_-]+$/` (validated at trigger
   * invocation).
   *
   * On resume the trigger calls `retrieve()` (to check the access lists and
   * call `beforeResume`) before `consume()`. A custom strategy's `retrieve()`
   * must be side-effect free and must not invalidate the handle — otherwise
   * every resume fails with 410.
   */
  state:
    | WfStateStrategy
    | {
        strategies: Record<string, WfStateStrategy>
        default: string | ((wfid: string, flowId: string) => string)
      }
  /**
   * Opt-in (default `false`): when a resume fails after the token was consumed — the step,
   * `beforePersist`, an unknown strategy/outlet, persist, delivery, `renderEnvelope`,
   * `onFinished` — (`true`), or fails with an error the predicate accepts, re-persist the
   * pre-step state under the same token so it can be retried — at most `maxRestores` times,
   * never extending its lifetime. (A state already re-persisted under the same handle needs no
   * restore.) **Rolls back everything the step wrote to the workflow context, including attempt
   * counters.** Full semantics: Outlets guide → "Retrying a failed resume".
   */
  restoreOnError?: boolean | ((error: unknown) => boolean)
  /** Hard cap on `restoreOnError` restores per handle (default `3`). */
  maxRestores?: number
  /** Registered outlets */
  outlets: WfOutlet[]
  /** Token configuration (reading, writing, naming) */
  token?: WfOutletTokenConfig
  /** Parameter name for workflow ID (default: `'wfid'`) */
  wfidName?: string
  /**
   * Initial workflow context factory. Called when starting a new workflow.
   * Receives the parsed request body, the caller's `wfid` (e.g. `'user/42'`)
   * and `flowId` — the registered flow the request runs (`'user/:id'`; same id
   * as `state.schemaId`; the raw `wfid` without a resolver). Prefer `flowId`
   * for decisions: every spelling that runs a flow resolves to it. Without
   * access lists, `flowId` is the resolver's answer: with a
   * non-deterministic `onNotFound` the flow that runs may differ.
   * Default: `() => ({})` (empty context).
   */
  initialContext?: (
    body: Record<string, unknown> | undefined,
    wfid: string,
    flowId: string,
  ) => unknown
  /**
   * Called when a workflow finishes. If provided, its return value becomes the
   * HTTP response — overriding `useWfFinished()`. This keeps steps transport-agnostic
   * when the completion response is always the same shape.
   *
   * If not provided, falls back to `useWfFinished()` or `{ finished: true }`.
   */
  onFinished?: (ctx: { context: unknown; schemaId: string }) => unknown
  /**
   * Wraps everything the request does to state and the outside world — the access-list checks,
   * `beforeResume`, consume/start/resume, `beforePersist`, persist and outlet delivery — so it can
   * run in ONE transaction: put the state store and the steps' writes in the same database and
   * `around: (run) => db.transaction(run)`. Return (or throw) what `run()` returns/throws. It may
   * call `run()` again after a failure — a retrying transaction is supported: each run starts
   * over from the request (nothing from a previous run carries over). Reading the request body
   * happens before it. A failed
   * request rolls everything back: the consumed token is usable again, and an attempt counter the
   * step wrote, or the `restoreOnError` counter (`maxRestores`), is undone — an attempt that must
   * count pauses again instead of failing the request. Keep the state store INSIDE the
   * transaction: if the commit fails after `run()` succeeded and the store is outside it, the
   * token is already consumed and the new state persisted while the steps' writes roll back —
   * the flow is stranded.
   *
   * @example
   * ```ts
   * handle({ ...config, around: (run) => db.transaction(() => run()) })
   * ```
   */
  around?: (run: () => Promise<unknown>) => Promise<unknown>
  /**
   * Called on a resume with the paused state the token points at and the name of the strategy
   * that holds it (the token's `<name>.` prefix; `'default'` for a single strategy) — after the
   * access lists admitted it and BEFORE the token is consumed, inside `around`. Throw to refuse:
   * the error propagates unchanged (e.g. an `HttpError(409)`), the token is not consumed and stays
   * usable, nothing runs. Called once per run, on the state as it was read before the token is
   * taken (a concurrent resume that pauses again in between is not seen — a check that must hold
   * when the step runs belongs in the step). Treat it as read-only: on an in-memory store it is
   * the stored state itself, so a change would be resumed. Not called on a start, nor for a token
   * whose state is gone (410 `WF_EXPIRED`).
   *
   * @example
   * ```ts
   * beforeResume: async (state, { strategy }) => {
   *   if (strategy !== 'store') throw new HttpError(403)
   *   if (await isMember(state.context)) throw new HttpError(409, 'Already a member')
   * }
   * ```
   */
  beforeResume?: (state: WfState, info: { strategy: string }) => void | Promise<void>
  /**
   * Called with a paused state (its `meta` included) and the pause request right before the
   * state is persisted, inside `around`. Throw to abort: nothing is persisted and the outlet is
   * not called (e.g. reject a context that grew too large). Not called when the flow finishes.
   * Read `pause.payload` only: it may be one object shared by all requests (a cached form schema).
   */
  beforePersist?: (state: WfState, pause: WfPauseRequest) => void | Promise<void>
  /**
   * Maps every body the trigger answers with — the outlet's envelope on pause (before the state
   * token is added) and the finished value (`useWfFinished()` data, `onFinished()`'s result or
   * `{ finished: true }`) — per request. The hook for translating workflow forms and messages:
   * read the locale with `useLocale()`. Not applied to redirects or errors (those go through the
   * HTTP app's `transformErrorBody`). Return a changed copy, never change the envelope in place:
   * what is inside may be one object shared by all requests (a cached form schema).
   */
  renderEnvelope?: (envelope: unknown, info: WfEnvelopeInfo) => unknown | Promise<unknown>
}

/** What `renderEnvelope` is rendering. */
export type WfEnvelopeInfo =
  | { phase: 'paused'; outlet: string; schemaId: string; context: unknown }
  | { phase: 'finished'; schemaId: string; context: unknown }

/**
 * What starts workflows — `WooksWf` / `MoostWf` fit as they are (also typed apps, `createWfApp<T>()`:
 * the members are methods, so their parameters are checked bivariantly).
 */
export interface WfStartRunner {
  /** Start a workflow. Provided by WooksWf or MoostWf. */
  start(
    schemaId: string,
    context: unknown,
    opts?: {
      input?: unknown
      eventContext?: unknown
      strategy?: { name: string }
      /** the registered flow id the request was judged on — run nothing else */
      expectSchemaId?: string
    },
  ): Promise<TFlowOutput<unknown, unknown, WfPauseRequest>>
  /**
   * Resolve a caller-supplied workflow ID to the registered flow `start()`
   * would run, or `undefined` (`WooksWf.resolveSchemaId`). The trigger passes
   * the same `eventContext` it passes to `start()`. Strongly recommended:
   * without it the access lists fall back to a conservative check (Outlets
   * guide → "Access Control").
   */
  resolveSchemaId?(
    wfid: string,
    opts?: { eventContext?: unknown },
  ): string | undefined | Promise<string | undefined>
}

/** What the outlet trigger needs from the workflow app: start, resume and (recommended) resolution. */
export interface WfOutletTriggerDeps extends WfStartRunner {
  /** Resume a workflow. Provided by WooksWf or MoostWf. */
  resume(
    state: {
      schemaId: string
      indexes: number[]
      context: unknown
      flowParams?: Record<string, string | string[]>
    },
    opts?: {
      input?: unknown
      eventContext?: unknown
      strategy?: { name: string }
    },
  ): Promise<TFlowOutput<unknown, unknown, WfPauseRequest>>
}
