import type { TFlowOutput } from '@prostojs/wf'
import type { WfOutlet, WfOutletResult, WfState, WfStateStrategy } from '@prostojs/wf/outlets'
import { current } from '@wooksjs/event-core'
import type { EventContext } from '@wooksjs/event-core'
import { useCookies, useRequest, useResponse, useUrlParams } from '@wooksjs/event-http'
import type { HttpResponse } from '@wooksjs/event-http'
import { useBody } from '@wooksjs/http-body'

import type { WfPauseRequest } from '../pause-request'

import { createWfAccess, hasAccessLists, isRunOf } from './access'
import { wfTriggerError } from './errors'
import type { WfRefusal } from './errors'
import { outletsRegistryKey, wfFinishedKey } from './outlet-context'
import { consumeWithExpiry, restoreConsumedState, restoreCount, snapshotState } from './restore'
import {
  NO_OUTLET_MESSAGE,
  defaultStrategy,
  mintedExpiry,
  normalizeStateConfig,
  pauseMeta,
  pausePersistOptions,
  pauseStrategy,
  requestedId,
  sentExpiry,
  strategyByName,
  unwrapToken,
  withRequestedId,
  wrapToken,
} from './state-config'
import type { WfOutletTriggerConfig, WfOutletTriggerDeps } from './types'

const EXPIRED: WfRefusal = { code: 'WF_EXPIRED' }

/** What a request asked for, read before anything touches state. */
interface TriggerRequest {
  ctx: EventContext
  body: Record<string, unknown> | undefined
  token: unknown
  wfid: unknown
  input: unknown
  tokenName: string
  tokenWrite: 'body' | 'cookie'
  /** The state token to set as a cookie — only once the whole request has succeeded. */
  cookieToken?: string
  /** Cookie transport, and the request's token cookie holds the token being resumed. */
  cookieHoldsToken: boolean
  /** That cookie's token is spent (finish, out-of-band pause): expire it once the request succeeded. */
  clearCookie?: boolean
  /**
   * The token came only from the cookie: the browser sends it with every request, so it may have
   * nothing to do with this one (see `IGNORED`).
   */
  cookieOnly: boolean
}

/**
 * A `cookieOnly` token that counts as absent: of a flow the access lists refuse here, or — on a
 * request with a `wfid` — of a run started with another one, gone, or invalid.
 */
const IGNORED = Symbol('ignored token')

/** Attributes of the state-token cookie (the same when it is set and when it is expired). */
const TOKEN_COOKIE = { httpOnly: true, sameSite: 'Strict', path: '/' } as const

/**
 * Handle an HTTP request that starts or resumes a workflow.
 *
 * Reads wfs (state token) and wfid (workflow ID) from request body, query params,
 * or cookies — configurable via `config.token`. On workflow pause, persists state
 * and dispatches to the named outlet. On finish, returns the finished response.
 *
 * A refused request is **thrown** as an `HttpError` with a `code` (see `WF_TRIGGER_ERRORS`):
 * `WF_MISSING`/`WF_INVALID` (400), `WF_FORBIDDEN` (403), `WF_NOT_FOUND` (404),
 * `WF_INVALID_TOKEN`/`WF_EXPIRED` (410), `WF_UNKNOWN_OUTLET` (500).
 *
 * @example
 * ```ts
 * // In a wooks HTTP handler:
 * app.post('/workflow', () => handleWfOutletRequest(config, deps))
 *
 * // Better — use createOutletHandler():
 * const handle = createOutletHandler(wfApp)
 * app.post('/workflow', () => handle(config))
 * ```
 */
export async function handleWfOutletRequest(
  config: WfOutletTriggerConfig,
  deps: WfOutletTriggerDeps,
): Promise<unknown> {
  const tok = config.token ?? {}
  const tokenName = tok.name ?? 'wfs'
  const tokenRead = tok.read ?? ['body', 'query', 'cookie']
  const wfidName = config.wfidName ?? 'wfid'

  const ctx = current()
  ctx.set(outletsRegistryKey, new Map(config.outlets.map((o) => [o.name, o])))

  const { parseBody } = useBody()
  const { params } = useUrlParams()
  const { getCookie } = useCookies()
  // A body that cannot be read (too large, broken) is an error of the request: without it a run
  // with its token in a cookie would go on without the input.
  const body = await parseBody<Record<string, unknown>>()
  const queryParams = params()

  // Body values are untrusted JSON — they may be arrays/objects, not strings.
  const tokenIn = {
    body: () => body?.[tokenName],
    query: () => queryParams.get(tokenName),
    cookie: () => getCookie(tokenName),
  }
  const sources = tokenRead.filter((source) => tokenIn[source]?.())
  const token: unknown = sources.length > 0 ? tokenIn[sources[0]]() : undefined

  const tokenWrite = tok.write ?? 'body'
  const wfid = body?.[wfidName] ?? queryParams.get(wfidName) ?? undefined
  const request: TriggerRequest = {
    ctx,
    body,
    token,
    wfid,
    input: body?.input,
    tokenName,
    tokenWrite,
    cookieHoldsToken:
      tokenWrite === 'cookie' && typeof token === 'string' && getCookie(tokenName) === token,
    // Never a token the client sent explicitly (body / query): only a cookie the browser kept
    cookieOnly: sources.length > 0 && sources.every((source) => source === 'cookie'),
  }
  // Everything that reads or writes state, or delivers, runs inside `around`.
  const run = () => runTrigger(config, deps, request)
  const value = await (config.around ? config.around(run) : run())
  // Only now, with nothing left that can fail, hand out the token the request made live — or
  // expire the cookie whose token the request spent, so the browser can start over
  const response = useResponse()
  const cookie = { ...TOKEN_COOKIE, secure: tok.secure ?? useRequest().protocol() === 'https' }
  if (request.cookieToken !== undefined) {
    response.setCookie(tokenName, request.cookieToken, cookie)
  } else if (request.clearCookie && !response.getCookie(tokenName)) {
    response.setCookie(tokenName, '', { ...cookie, maxAge: 0, expires: 0 })
  }
  return value
}

/** Stands in for an outlet when a step failed with a retriable error. */
const ERROR_OUTLET = { name: 'error' }

/** `state.meta` flag: the step that got the input of the start failed. Gone with the next pause. */
const FAILED_START_KEY = '__wfFailedStart'

function isFailedStart({ meta }: { meta?: Record<string, unknown> }): boolean {
  return meta?.[FAILED_START_KEY] === true
}

/** `resendInput`: whether the step that failed is the one that got the request's `input`. */
function errorAnswer(output: {
  error?: Error
  errorList?: unknown
  resendInput?: boolean
}): Record<string, unknown> {
  return {
    error: output.error?.message,
    errorList: output.errorList,
    resendInput: output.resendInput,
  }
}

/** The status, headers and cookies an outlet answers with, next to its `response`. */
function applyAnswer(response: HttpResponse, result: WfOutletResult | void): void {
  if (result?.status !== undefined) {
    response.setStatus(result.status)
  }
  for (const [name, value] of Object.entries(result?.headers ?? {})) {
    response.setHeader(name, value)
  }
  for (const [name, cookie] of Object.entries(result?.cookies ?? {})) {
    response.setCookie(name, cookie.value, cookie.options as never)
  }
}

async function runTrigger(
  config: WfOutletTriggerConfig,
  deps: WfOutletTriggerDeps,
  request: TriggerRequest,
): Promise<unknown> {
  const { ctx, body, token, wfid, input, tokenName, tokenWrite } = request
  // Each run starts over (`around` may retry it): nothing from a previous run carries over
  request.cookieToken = undefined
  request.clearCookie = false
  ctx.set(wfFinishedKey, undefined)
  const stateConfig = normalizeStateConfig(config.state)
  const strategyRegistry = stateConfig.registry
  const response = useResponse()
  const listsSet = hasAccessLists(config)
  const asksStart = wfid !== undefined && wfid !== ''

  /**
   * The resumed token: its strategy `name` and `raw` handle, the `restores` already spent on
   * that handle (restoreOnError; carried while it is re-used) and the consumed state's `meta`
   * (its caller part is carried to the next pause).
   */
  let incoming:
    | { name: string; raw: string; restores: number; meta: Record<string, unknown> | undefined }
    | undefined
  /** The `wfid` the run was started with: recorded by its start, carried from pause to pause. */
  let startedWith: string | undefined
  /** What this request persisted — `sameHandle`: under the incoming handle the client holds. */
  let persisted: { strategy: WfStateStrategy; raw: string; sameHandle: boolean } | undefined

  /** Set once an OUT-OF-BAND delivery succeeded: the new token left the server. */
  let committed = false

  /**
   * Cleanup on failure (not committed): a state this request persisted under a NEW handle never
   * reached the client — discard it. If that cannot be proven (`consume` throws, or `retrieve`
   * still finds it — a strategy whose `consume` is a no-op, like EncapsulatedStateStrategy),
   * it is logged and left behind, unreachable: the client's own token stays the continuation.
   */
  const discardNewState = async (): Promise<void> => {
    if (!persisted || persisted.sameHandle) {
      return
    }
    try {
      await persisted.strategy.consume(persisted.raw)
      if (!(await persisted.strategy.retrieve(persisted.raw))) {
        return
      }
      ctx.logger.error(
        'wf trigger: the state persisted by a failed request could not be discarded (its strategy does not invalidate tokens) — left behind, unreachable',
      )
    } catch (discardError) {
      ctx.logger.error(
        `wf trigger: failed to discard the state persisted by a failed request (${(discardError as Error).message}) — left behind, unreachable`,
      )
    }
  }

  if (token) {
    const resumed = await resume()
    if (resumed !== IGNORED) {
      return resumed
    }
  }
  if (asksStart) {
    // --- START ---
    if (typeof wfid !== 'string') {
      throw wfTriggerError({ code: 'WF_INVALID' })
    }
    startedWith = wfid
    // Judge the flow the router will actually run (flowOf), not the caller's
    // spelling — the same identity a resume is judged on. See access.ts.
    // Resolution is needed only for the lists or for callbacks that read it.
    let flowId = wfid
    let resolvedId: string | undefined
    if (listsSet || stateConfig.defaultUsesFlowId || config.initialContext) {
      const judged = await (await createWfAccess(config, deps, ctx)).start(wfid)
      if (judged.refusal) {
        throw wfTriggerError(judged.refusal)
      }
      flowId = judged.flowId
      resolvedId = judged.resolvedId
    }
    const defaultName = defaultStrategy(stateConfig, wfid, flowId)
    const initialContext = config.initialContext
      ? await config.initialContext(body, wfid, flowId)
      : {}
    const output = await deps.start(wfid, initialContext, {
      input,
      eventContext: ctx,
      strategy: { name: defaultName },
      // With lists set, run only the flow that was judged. Without lists the
      // resolution only fed the callbacks, so a non-deterministic onNotFound
      // (e.g. A/B routing) keeps choosing freely.
      expectSchemaId: listsSet ? resolvedId : undefined,
    })
    try {
      return await settle(output, defaultName)
    } catch (error) {
      if (!committed) {
        await discardNewState()
      }
      throw error
    }
  }
  throw wfTriggerError({ code: 'WF_MISSING' })

  /**
   * --- RESUME --- the run behind `token`, or `IGNORED`: the request then runs as if it had been
   * sent without that token.
   */
  async function resume(): Promise<unknown> {
    /** Refuses the token — or ignores it. A dead one with no `wfid` is refused: the run is over. */
    const refuse = (refusal: WfRefusal): typeof IGNORED => {
      if (request.cookieOnly && (asksStart || refusal.code === 'WF_FORBIDDEN')) {
        return IGNORED
      }
      throw wfTriggerError(refusal)
    }
    const unwrapped = typeof token === 'string' ? unwrapToken(token) : null
    const strategy = unwrapped ? strategyByName(strategyRegistry, unwrapped.name) : undefined
    if (!unwrapped || !strategy) {
      // Do not leak which strategies are configured.
      return refuse({ code: 'WF_INVALID_TOKEN' })
    }
    // Gate a state on the access lists (when set).
    const access = listsSet ? await createWfAccess(config, deps, ctx) : undefined
    const gate = async (candidate: WfState | null): Promise<WfRefusal | undefined> =>
      !candidate || typeof candidate.schemaId !== 'string'
        ? EXPIRED
        : access?.resume(candidate.schemaId)

    // Gate (and `beforeResume`) BEFORE consuming: a token refused or ignored here (e.g.
    // minted by a public flow, replayed on a protected trigger) must stay
    // usable on the trigger it belongs to.
    const mayBeForeign = request.cookieOnly && asksStart
    if (access || config.beforeResume || mayBeForeign) {
      const peeked = await strategy.retrieve(unwrapped.raw)
      const peekRefusal = await gate(peeked)
      if (peekRefusal) {
        return refuse(peekRefusal)
      }
      if (mayBeForeign && !(await isRunOf(wfid, peeked as WfState, deps, ctx))) {
        return IGNORED
      }
      await config.beforeResume?.(withRequestedId(peeked as WfState), { strategy: unwrapped.name })
    }
    const consumed = await consumeWithExpiry(strategy, unwrapped.raw)
    // Re-check what was actually consumed — the handle may have been
    // re-persisted between retrieve() and consume().
    const refusal = await gate(consumed.state)
    if (refusal) {
      return refuse(refusal)
    }
    const state = consumed.state as WfState
    startedWith = requestedId(state.meta)

    incoming = {
      name: unwrapped.name,
      raw: unwrapped.raw,
      restores: restoreCount(state),
      meta: state.meta,
    }
    // restoreOnError: snapshot the state as consumed, before the step can
    // mutate its context in place.
    const snapshot = config.restoreOnError ? snapshotState(state) : undefined
    // From here on the token is spent: ANY failure (the step, beforePersist, an unknown
    // strategy/outlet, persist, delivery, rendering, onFinished) restores it under restoreOnError.
    // Exactly one continuation survives a failure: the new state when it went under the
    // client's own handle; otherwise the restored old one (restoreOnError) or none.
    try {
      const output = await deps.resume(state, {
        // Sent for a start: the sender does not know of the run behind its cookie. Unless that
        // start failed: then the same data is sent again.
        input: mayBeForeign && !isFailedStart(state) ? undefined : input,
        eventContext: ctx,
        strategy: { name: unwrapped.name },
      })
      return await settle(output, unwrapped.name)
    } catch (error) {
      // Delivered out of band: that token is the continuation — never discard or restore.
      // Not delivered out of band: the client still holds the old token — clean up the new
      // state and restore the old one (the one reachable continuation).
      if (!committed) {
        await discardNewState()
        if (snapshot && !persisted?.sameHandle) {
          await restoreConsumedState(config, strategy, unwrapped.raw, snapshot, consumed, error)
        }
      }
      throw error
    }
  }

  /** Answers a finished or paused run: persist + deliver on pause, the finished value on finish. */
  async function settle(
    output: TFlowOutput<unknown, unknown, WfPauseRequest>,
    strategyName: string,
  ): Promise<unknown> {
    const render = config.renderEnvelope
    if (output.finished) {
      // The resumed token died with the run: expire the cookie holding it
      request.clearCookie = request.cookieHoldsToken && incoming !== undefined
      const schemaId = output.state.schemaId
      const finishedInfo = { phase: 'finished' as const, schemaId, context: output.state.context }
      if (config.onFinished) {
        const value = await config.onFinished({ context: output.state.context, schemaId })
        return render ? render(value, finishedInfo) : value
      }

      const finished = ctx.get(wfFinishedKey)
      if (finished?.cookies) {
        for (const [name, cookie] of Object.entries(finished.cookies)) {
          response.setCookie(name, cookie.value, cookie.options as never)
        }
      }
      if (finished?.type === 'redirect') {
        response.setStatus(finished.status ?? 302)
        response.setHeader('location', finished.value as string)
        return ''
      }
      if (finished?.status) {
        response.setStatus(finished.status)
      }
      const value = finished ? finished.value : { finished: true }
      return render ? render(value, finishedInfo) : value
    }

    if (output.inputRequired || output.error) {
      // A retriable error waits at the failed step, like a pause answered to the caller
      const outletReq: WfPauseRequest = output.inputRequired ?? {
        outlet: ERROR_OUTLET.name,
        stateStrategy: strategyName,
      }
      const outletHandler: WfOutlet | undefined = output.inputRequired
        ? ctx.get(outletsRegistryKey).get(outletReq.outlet)
        : { ...ERROR_OUTLET, deliver: async () => ({ response: errorAnswer(output) }) }
      if (!outletHandler) {
        throw wfTriggerError({
          code: 'WF_UNKNOWN_OUTLET',
          message:
            outletReq.outlet === undefined
              ? NO_OUTLET_MESSAGE
              : `Unknown outlet: '${outletReq.outlet}'`,
          params: { outlet: outletReq.outlet },
        })
      }

      // The adapter augments `output.inputRequired.stateStrategy` with the
      // post-swap name on every pause (a missing or unknown name throws).
      const { name: finalName, strategy: finalStrategy } = pauseStrategy(
        strategyRegistry,
        outletReq,
      )

      const outOfBand = outletHandler.tokenDelivery === 'out-of-band'

      // Reuse the incoming handle so the URL token stays valid across the
      // whole workflow (refresh / bookmark / lost-connection-then-resume).
      // Mint fresh on start (no incoming token); after a strategy swap — the
      // incoming raw handle belongs to a different keyspace; for a token
      // delivered out of band — it goes to another principal than this
      // caller, who holds the incoming token; and when a step asked for a new
      // token (`renewStateToken()`). The incoming handle was consumed on
      // resume and is then never written again.
      const reuseHandle =
        incoming?.name === finalName && !outOfBand && outletReq.renewStateToken !== true
          ? { handle: incoming.raw }
          : undefined
      // restoreOnError: the restore count stays with the handle while it is re-used.
      const restores = config.restoreOnError && reuseHandle ? (incoming?.restores ?? 0) : 0
      // A link (minted, or sent out of band) keeps the expiry it was issued with while its handle
      // is re-used: a form asked again must not extend it. A new token gets its own lifetime.
      const minted = reuseHandle
        ? mintedExpiry(incoming?.meta)
        : outOfBand
          ? sentExpiry(finalStrategy, output.expires)
          : undefined
      const stateWithMeta: WfState = {
        ...(output.state as WfState),
        meta: pauseMeta(outletReq.outlet, restores, incoming?.meta, minted),
      }
      if (config.beforePersist) {
        await config.beforePersist(stateWithMeta, outletReq)
      }
      // After the hook, which neither sees nor sets it
      const stateToStore = withRequestedId(stateWithMeta, startedWith)
      const { resendInput } = output as { resendInput?: boolean }
      if (resendInput && !output.inputRequired && (!incoming || isFailedStart(incoming))) {
        stateToStore.meta = { ...stateToStore.meta, [FAILED_START_KEY]: true }
      }
      const newRaw = await finalStrategy.persist(
        stateToStore,
        pausePersistOptions(output.expires, minted),
        reuseHandle,
      )
      persisted = {
        strategy: finalStrategy,
        raw: newRaw,
        sameHandle: reuseHandle !== undefined && newRaw === reuseHandle.handle,
      }
      const newToken = wrapToken(finalName, newRaw)

      const result = await outletHandler.deliver(outletReq, newToken)
      // The token has left the server (email, SMS…): this request is committed from here on.
      committed = outOfBand
      applyAnswer(response, result)
      const delivered = result?.response
      let envelope: unknown = delivered ?? { waiting: true }
      if (render && output.inputRequired) {
        envelope = await render(envelope, {
          phase: 'paused',
          outlet: outletReq.outlet,
          schemaId: output.state.schemaId,
          context: output.state.context,
        })
      }

      if (tokenWrite === 'cookie' && !outOfBand) {
        request.cookieToken = newToken
      } else if (outOfBand) {
        // The new token went to someone else; the resumed one (fresh handle above) is spent
        request.clearCookie = request.cookieHoldsToken && incoming !== undefined
      }

      // The token rides in the body only when the outlet answered with an object
      if (
        tokenWrite === 'body' &&
        !outOfBand &&
        delivered &&
        typeof delivered === 'object' &&
        envelope &&
        typeof envelope === 'object'
      ) {
        return { ...(envelope as Record<string, unknown>), [tokenName]: newToken }
      }

      return envelope
    }

    return { error: 'Unexpected workflow state' }
  }
}
