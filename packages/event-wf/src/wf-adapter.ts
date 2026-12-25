import type { TConsoleBase } from '@prostojs/logger'
import type { Step, TFlowOutput, TStepHandler, TWorkflowSchema, TWorkflowSpy } from '@prostojs/wf'
import { createStep } from '@prostojs/wf'
import { current, routeParamsKey } from '@wooksjs/event-core'
import type { EventContext, EventContextOptions } from '@wooksjs/event-core'
import type { TWooksHandler, TWooksOptions, TWooksRouteMatch, Wooks } from 'wooks'
import { WooksAdapterBase } from 'wooks'

import { createWfContext, resumeWfContext } from './event-wf'
import type { WfPauseRequest } from './pause-request'
import { renewStateTokenKey, stateStrategyNameKey } from './strategy-context'
import { flowPath, normalizeWfId } from './wf-id'
import { flowParamsKey, wfKind } from './wf-kind'
import type { TWfFlowParams } from './wf-kind'
import { WooksWorkflow } from './workflow'

/** Shortcut mappings for workflow event methods. */
export const wfShortcuts = {
  flow: 'WF_FLOW',
  step: 'WF_STEP',
}

/** Configuration options for the WooksWf adapter. */
export interface TWooksWfOptions {
  onNotFound?: TWooksHandler
  logger?: TConsoleBase
  /** Options of every event context, for example a `parent` context. */
  eventOptions?: Partial<EventContextOptions>
  router?: TWooksOptions['router']
  /**
   * When `true`, registering a `WF_STEP` id that is already registered throws
   * instead of warning. Useful in CI to fail loudly on step-id collisions.
   * Mirrors the router's `disableDuplicatePath`.
   *
   * Default (`false`) keeps the permissive behavior — a duplicate id logs a
   * warning and the **first** registration wins — so HMR / dev-restart flows
   * that re-register steps (and reset the shared router via `clearGlobalWooks()`)
   * are not broken.
   */
  strictStepIds?: boolean
}

/** Options for {@link WooksWf.start} and {@link WooksWf.resume}. */
export interface TWfRunOptions<I = unknown, T = unknown, IR = unknown> {
  /** Input for the current step (consumed after execution). */
  input?: I
  /** Spy function to observe step execution. */
  spy?: TWorkflowSpy<T, I, IR>
  /** Cleanup function called when execution ends. */
  cleanup?: () => void
  /**
   * Parent event context. When provided, the workflow creates a child context
   * linked to this parent, so step handlers can transparently read composables
   * from the parent scope (e.g. HTTP composables) via the parent chain.
   *
   * Pass `current()` from within an active event scope (HTTP handler, etc.).
   */
  eventContext?: EventContext
  /**
   * Initial state strategy for the workflow run. Sets the strategy name on
   * the WF event context so steps can inspect it via `useWfStrategy().current()`
   * and swap it via `useWfStrategy().swap(name)`. The final post-swap name
   * is reflected on `output.inputRequired.stateStrategy` (when paused) so
   * callers can persist under the right keyspace without depending on
   * EventContext write-through.
   *
   * The adapter only carries the name — strategy instances live in the
   * caller (HTTP trigger, offline driver, etc.).
   */
  strategy?: { name: string }
  /**
   * `start()` only: the registered flow id the caller expects `schemaId` to
   * run (e.g. the id it was judged on). If the resolved flow differs — a
   * non-deterministic `onNotFound`, a route registered in between — `start()`
   * throws before running the flow's `init` or any step.
   */
  expectSchemaId?: string
}

/**
 * WF_FLOW handlers registered by `flow()` → their flow id, so they resolve
 * without running. Module-level: adapters attached to one router share flows.
 */
const flowIds = new WeakMap<TWooksHandler, string>()

/**
 * Per Wooks instance (= per routing table): registered flow id → the handler
 * that runs it, plus the same keyed by the leading-slash-free id. First
 * registration wins, exactly like the router (which appends duplicate paths
 * and runs the first handler). Resume dispatches through these maps, never
 * through routing.
 */
const flowRegistry = new WeakMap<
  object,
  { byId: Map<string, TWooksHandler>; byCanon: Map<string, TWooksHandler> }
>()

/** Wooks adapter for defining and executing workflow schemas with step-based routing. */
export class WooksWf<T = any, IR = any> extends WooksAdapterBase {
  protected logger: TConsoleBase

  protected wf: WooksWorkflow<T, IR>

  protected eventContextOptions: EventContextOptions

  constructor(
    protected opts?: TWooksWfOptions,
    wooks?: Wooks | WooksAdapterBase,
  ) {
    super(wooks, opts?.logger, opts?.router)
    this.logger = opts?.logger || this.getLogger(`${__DYE_CYAN_BRIGHT__}[wooks-wf]`)
    this.wf = new WooksWorkflow(this.wooks)
    this.eventContextOptions = { ...this.getEventContextOptions(), ...opts?.eventOptions }
  }

  /** Attaches a spy function to observe workflow step execution. */
  public attachSpy<I>(fn: TWorkflowSpy<T, I, IR>) {
    return this.wf.attachSpy<I>(fn)
  }

  /** Removes a previously attached workflow spy function. */
  public detachSpy<I>(fn: TWorkflowSpy<T, I, IR>) {
    this.wf.detachSpy<I>(fn)
  }

  /** Cleanups that run when any `start()` / `resume()` of this app ends. */
  private readonly cleanups = new Set<() => unknown>()

  /**
   * Registers `fn` to run whenever a `start()` / `resume()` of this app ends — the flow
   * finished, paused, or failed — whoever started it (including outlet triggers and
   * `mintWfToken()`). It runs inside the workflow event context, after the run's own
   * `cleanup` option. A cleanup that throws (or rejects) is logged and does not affect the
   * run's result or the other cleanups. Registering the same function twice has no effect.
   *
   * @returns A function that detaches `fn`.
   *
   * @example
   * ```ts
   * app.attachCleanup(() => releaseRunResources(useWfState().schemaId))
   * ```
   */
  public attachCleanup(fn: () => unknown): () => void {
    this.cleanups.add(fn)
    return () => {
      this.cleanups.delete(fn)
    }
  }

  /** Ends a run: the run's own `cleanup`, then every attached cleanup (each one guarded). */
  private endRun(cleanup: (() => void) | undefined): void {
    try {
      cleanup?.()
    } finally {
      // a snapshot: a cleanup attached or detached by a cleanup applies from the next run
      for (const fn of Array.from(this.cleanups)) {
        try {
          Promise.resolve(fn()).catch(this.logCleanupFailure)
        } catch (error) {
          this.logCleanupFailure(error)
        }
      }
    }
  }

  private readonly logCleanupFailure = (error: unknown): void => {
    this.logger.error('Workflow cleanup failed', error)
  }

  /** Registers a workflow step with the given id and handler. */
  public step<I = any>(
    id: string,
    opts: {
      input?: I
      handler: string | TStepHandler<T, I, IR>
    },
  ) {
    const step = createStep<T, I, IR>(id, opts)
    // The router is shared (a process-global singleton when no Wooks is passed),
    // and it appends duplicate paths instead of throwing — so a step id reused
    // across calls or across adapter instances silently keeps the FIRST handler
    // (resolveStep uses handlers[0]). Surface that here: throw under strict mode,
    // warn otherwise. After clearGlobalWooks() the router is empty, so HMR /
    // dev-restart re-registration that resets the router stays quiet.
    // A plain id that only matches a pattern is a route of its own, and the router prefers it.
    const match = this.wooks.matchRoute('WF_STEP', flowPath(id))
    if (match && (match.route.isStatic || /[:*]/u.test(id))) {
      if (this.opts?.strictStepIds) {
        throw new Error(
          `WF step "${id}" already registered. Step ids must be unique (strictStepIds enabled).`,
        )
      }
      this.logger.warn(
        `WF step "${id}" registered more than once — the first registration wins. ` +
          `In tests, reset the shared router with clearGlobalWooks() in beforeEach().`,
      )
    }
    // this.wooks.on, not this.on: the check above already warns, across apps too
    return this.wooks.on<Step<T, I, IR>>('WF_STEP', id, () => step)
  }

  /** Registers a workflow flow schema with the given id. */
  public flow(
    id: string,
    schema: TWorkflowSchema<T>,
    prefix?: string,
    init?: () => void | Promise<void>,
  ) {
    this.wf.register(id, schema, prefix)
    const handler = () => ({ init, id })
    flowIds.set(handler, id)
    let registry = flowRegistry.get(this.wooks)
    if (!registry) {
      registry = { byId: new Map(), byCanon: new Map() }
      flowRegistry.set(this.wooks, registry)
    }
    if (registry.byId.has(id)) {
      this.logger.warn(
        `WF flow "${id}" registered more than once — the first registration wins. ` +
          `In tests, reset the shared router with clearGlobalWooks() in beforeEach().`,
      )
    } else {
      registry.byId.set(id, handler)
      const canonical = normalizeWfId(id)
      if (!registry.byCanon.has(canonical)) {
        registry.byCanon.set(canonical, handler)
      }
    }
    // Straight to the router, like `step()`: the registry check above already warns.
    return this.wooks.on<{ init?: () => void | Promise<void>; id: string }>('WF_FLOW', id, handler)
  }

  /**
   * The one rule deciding which WF_FLOW handler a caller's workflow id starts:
   * the first handler of the matching route, else `onNotFound`. Shared by
   * `start()` and `resolveSchemaId()` so the two can never diverge. (Resume
   * does not route — see `findRegisteredFlow()`.)
   */
  protected matchFlow(schemaId: string): {
    match: TWooksRouteMatch | null
    handler: TWooksHandler | undefined
  } {
    const match = this.wooks.matchRoute('WF_FLOW', flowPath(schemaId))
    return { match, handler: match?.route.handlers[0] ?? this.opts?.onNotFound }
  }

  /**
   * Resolves a workflow id, spelled as a caller would pass it to `start()`, to
   * the id of the registered flow that `start()` would run — the id passed to
   * `flow()`, which is also what a paused run stores as `state.schemaId`.
   * Resolution goes through the workflow router, so it honours the router's
   * own matching (percent-decoding, `ignoreCase`, parametric and wildcard
   * flows), and falls back to `onNotFound` exactly like `start()` does.
   * Returns `undefined` when nothing matches.
   *
   * Flows registered with `flow()` resolve without running anything. A custom
   * `WF_FLOW` handler or `onNotFound` reveals its id only when called, so it is
   * called here — inside a throwaway workflow context seeded with the same
   * `schemaId` and route params `start()` would see, linked to
   * `opts.eventContext` (pass the same parent you pass to `start()`, e.g. the
   * HTTP request's `current()`) — and again by `start()`.
   * Such handlers must be pure: return `{ id, init? }` with no side effects.
   * Put side effects in `init`, which runs only on `start()` / `resume()`.
   * A handler that throws here propagates the error.
   *
   * @example
   * ```ts
   * app.flow('user/:id', [...])
   * await app.resolveSchemaId('user/42')   // → 'user/:id'
   * await app.resolveSchemaId('missing')   // → undefined
   * ```
   */
  public async resolveSchemaId(
    schemaId: string,
    opts?: { eventContext?: EventContext },
  ): Promise<string | undefined> {
    const { match, handler } = this.matchFlow(schemaId)
    if (!handler) {
      return undefined
    }
    return flowIds.get(handler) ?? this.idOfHandler(handler, schemaId, match, opts?.eventContext)
  }

  /** Call a custom WF_FLOW handler / `onNotFound` the way `start()` would, to read its id. */
  private async idOfHandler(
    handler: TWooksHandler,
    schemaId: string,
    match: TWooksRouteMatch | null,
    parentCtx?: EventContext,
  ): Promise<string | undefined> {
    const seeds = {
      inputContext: undefined,
      schemaId,
      stepId: null,
      indexes: undefined,
      input: undefined,
    }
    const result = await createWfContext(this.contextOptions(parentCtx), seeds, async () => {
      current().setOwn(routeParamsKey, match?.ctx.params ?? {})
      return (await handler()) as { id?: unknown } | undefined
    })
    return typeof result?.id === 'string' ? result.id : undefined
  }

  private contextOptions(parentCtx?: EventContext): EventContextOptions {
    return parentCtx ? { ...this.eventContextOptions, parent: parentCtx } : this.eventContextOptions
  }

  /**
   * Resume dispatch: the flow registered under exactly `schemaId` — a `flow()`
   * registration on this routing table, or a custom WF_FLOW handler on the
   * route whose own id equals `schemaId` — else the `flow()` registration
   * whose id equals it up to leading slashes (`'x'` ↔ `'/x'`, as adapters
   * differ only there). Never routing look-alikes, never `onNotFound`.
   */
  private async findRegisteredFlow(
    schemaId: string,
    match: TWooksRouteMatch | null,
    parentCtx?: EventContext,
  ): Promise<TWooksHandler | undefined> {
    const registry = flowRegistry.get(this.wooks)
    const registered = registry?.byId.get(schemaId)
    if (registered) {
      return registered
    }
    for (const handler of match?.route.handlers ?? []) {
      const id =
        flowIds.get(handler) ?? (await this.idOfHandler(handler, schemaId, match, parentCtx))
      if (id === schemaId) {
        return handler
      }
    }
    return registry?.byCanon.get(normalizeWfId(schemaId))
  }

  /**
   * Starts a new workflow execution from the beginning.
   *
   * @example
   * ```ts
   * // Simple
   * await app.start('my-flow', { result: 0 })
   *
   * // With options
   * await app.start('my-flow', { result: 0 }, { input: 5, eventContext: current() })
   * ```
   */
  public start<I>(schemaId: string, inputContext: T, opts?: TWfRunOptions<I, T, IR>) {
    return this._start(schemaId, inputContext, opts)
  }

  /**
   * Resumes a previously paused workflow from saved state.
   *
   * @example
   * ```ts
   * // With user input
   * await app.resume(output.state, { input: userInput })
   *
   * // Simple retry (no input)
   * await app.resume(output.state)
   * ```
   */
  public resume<I>(
    state: { schemaId: string; indexes: number[]; context: T; flowParams?: TWfFlowParams },
    opts?: TWfRunOptions<I, T, IR>,
  ) {
    return this._start(state.schemaId, state.context, opts, {
      indexes: state.indexes,
      flowParams: state.flowParams,
    })
  }

  protected async _start<I>(
    schemaId: string,
    inputContext: T,
    opts?: TWfRunOptions<I, T, IR>,
    resumeOf?: { indexes: number[]; flowParams?: TWfFlowParams },
  ) {
    const { input, spy, cleanup } = opts ?? {}
    // The array the engine moves through the schema; a start begins with an empty one.
    const indexes = resumeOf?.indexes ?? []
    // A resume always dispatches by registered id, even with empty indexes;
    // the engine resumes only when there is a position.
    const factory = resumeOf ? resumeWfContext : createWfContext
    const ctxOptions = this.contextOptions(opts?.eventContext)
    const seeds = { inputContext, schemaId, stepId: null, indexes, input }

    return factory(ctxOptions, seeds, async () => {
      const result = await this.runFlow<I>(schemaId, inputContext, indexes, opts, resumeOf).finally(
        () => this.endRun(cleanup),
      )
      const wrapped = (result.inputRequired as { inputRequired?: { outlet?: unknown } } | undefined)
        ?.inputRequired
      if (wrapped?.outlet !== undefined) {
        // `outletHttp(…)` given whole to a `StepRetriableError`
        result.inputRequired = wrapped as IR
      }
      if (result.inputRequired && typeof result.inputRequired === 'object') {
        // Augment inputRequired with this run's own post-swap strategy name and renewal request,
        // so callers (trigger / offline driver) read them from the output. Both go on a copy: a
        // step may return a shared outlet object, which must not carry them into other runs.
        const ctx = current()
        const finalName = ctx.hasOwn(stateStrategyNameKey)
          ? ctx.getOwn(stateStrategyNameKey)
          : undefined
        const renew = ctx.hasOwn(renewStateTokenKey) && ctx.getOwn(renewStateTokenKey)
        if (finalName !== undefined || renew) {
          const pause = { ...(result.inputRequired as object) } as WfPauseRequest
          if (finalName !== undefined) {
            pause.stateStrategy = finalName
          }
          if (renew) {
            pause.renewStateToken = true
          }
          result.inputRequired = pause as IR
        }
      }
      if (result.resume || result.retry) {
        const again = (_input?: unknown) =>
          this.resume(result.state, { input: _input, spy, cleanup } as TWfRunOptions<
            I,
            T,
            IR
          >) as Promise<TFlowOutput<T, unknown, IR>>
        if (result.resume) {
          result.resume = again
        }
        if (result.retry) {
          result.retry = again
        }
      }
      return result
    })
  }

  /** Resolves the flow and runs it (inside the run's workflow context). */
  private async runFlow<I>(
    schemaId: string,
    inputContext: T,
    indexes: number[],
    opts: TWfRunOptions<I, T, IR> | undefined,
    resumeOf: { indexes: number[]; flowParams?: TWfFlowParams } | undefined,
  ): Promise<TFlowOutput<T, unknown, IR>> {
    const { input, spy } = opts ?? {}
    const parentCtx = opts?.eventContext
    const wfCtx = current()
    if (opts?.strategy?.name !== undefined) {
      // On this run's own context: a run started inside a step never renames the enclosing one.
      wfCtx.setOwn(stateStrategyNameKey, opts.strategy.name)
    }
    let handler: TWooksHandler | undefined
    let flowParams: TWfFlowParams
    if (resumeOf) {
      // A resume carries a registered id (state.schemaId), not a caller's
      // spelling: run exactly that flow or nothing. Routing it would be
      // lossy ('x/', a literal '%', regex params) and could reach another
      // flow or onNotFound.
      const { match } = this.matchFlow(schemaId)
      handler = await this.findRegisteredFlow(schemaId, match, parentCtx)
      // Fire the routing hooks; the params come from the state, not the pattern.
      this.wooks.applyRoute('WF_FLOW', handler ? match : null)
      flowParams = resumeOf.flowParams ?? {}
    } else {
      const found = this.matchFlow(schemaId)
      handler = found.handler
      this.wooks.applyRoute('WF_FLOW', found.match)
      flowParams = found.match?.ctx.params ?? {}
    }
    wfCtx.setOwn(routeParamsKey, flowParams)
    wfCtx.setOwn(flowParamsKey, flowParams)
    if (!handler) {
      throw new Error(`Unknown schemaId: ${schemaId}`)
    }
    let firstStep = true
    /** No step has finished yet, so none has used up `input`. */
    let inputOpen = input !== undefined
    const _spy: TWorkflowSpy<T, I, IR> = (...args) => {
      if (spy) {
        spy(...args)
      }
      if (args[0] === 'step' && !args[2].interrupt) {
        inputOpen = false
      }
      if (firstStep && args[0] === 'step') {
        // cleanup input after the first step
        firstStep = false
        const ctx = current()
        ctx.set(wfKind.keys.input, undefined)
      }
    }
    const flow = (await handler()) as { init?: () => void | Promise<void>; id?: string } | undefined
    if (!flow?.id) {
      throw new Error(`Unknown schemaId: ${schemaId}`)
    }
    const { id, init } = flow
    if (opts?.expectSchemaId !== undefined && id !== opts.expectSchemaId) {
      throw new Error(
        `Workflow '${schemaId}' resolved to '${id}', expected '${opts.expectSchemaId}' — not started.`,
      )
    }
    // the run knows its flow by the registered id, not by the caller's spelling (`user/42`)
    wfCtx.setOwn(wfKind.keys.schemaId, id)
    if (init) {
      await init()
    }
    const result = indexes.length
      ? await this.wf.resume<I>({ schemaId: id, context: inputContext, indexes }, input as I, _spy)
      : await this.wf.startAt<I>(indexes, {
          schemaId: id,
          context: inputContext,
          input,
          spy: _spy,
        })
    if (result.error) {
      ;(result as { resendInput?: boolean }).resendInput = inputOpen
    }
    if (result.state && Object.keys(flowParams).length > 0) {
      // Persist the flow's route params with the state so a resume (which
      // dispatches by registered id, e.g. 'user/:id') restores them.
      ;(result.state as { flowParams?: TWfFlowParams }).flowParams = flowParams
    }
    return result
  }
}

/**
 * Creates a new WooksWf application instance for workflow execution.
 * @param opts - Workflow adapter configuration options
 * @param wooks - Optional existing Wooks or adapter instance to attach to
 * @returns A new WooksWf instance
 * @example
 * ```ts
 * const app = createWfApp()
 * app.step('process', { handler: (ctx) => ctx })
 * app.flow('my-flow', ['process'])
 * await app.start('my-flow', { data: 'hello' })
 * ```
 */
export function createWfApp<T>(opts?: TWooksWfOptions, wooks?: Wooks | WooksAdapterBase) {
  return new WooksWf<T>(opts, wooks)
}
