import { randomBytes } from 'node:crypto'

import {
  EncapsulatedStateStrategy,
  HandleStateStrategy,
  WfStateStoreMemory,
  outletEmail,
  outletHttp,
} from '@prostojs/wf/outlets'
import type { WfStateStrategy } from '@prostojs/wf/outlets'
import { StepRetriableError } from '@prostojs/wf'
import { prepareTestHttpContext, useResponse } from '@wooksjs/event-http'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearGlobalWooks } from 'wooks'

import { useWfState } from '../composables'
import { createWfApp } from '../wf-adapter'

import { createOutletHandler } from './create-handler'
import { createEmailOutlet, createHttpOutlet } from './create-outlet'
import { quietLogger, rawHandle } from './test-utils'
import { mintWfToken } from './mint'
import { WF_REQUESTED_ID_KEY } from './state-config'
import { handleWfOutletRequest } from './trigger'
import type { WfOutletTriggerConfig } from './types'
import { renewStateToken, swapStrategy } from './use-wf-strategy'

/*
 * The browser sends its token cookie with every request of the origin, also with one that has
 * nothing to do with that run. A token that came ONLY from the cookie therefore counts as absent
 * when its run was started with another `wfid` than the request asks for, or when the access lists
 * refuse its flow on this trigger. The run behind it is neither consumed nor judged further.
 * The `wfid` a run was started with is kept in `state.meta.__wfRequestedId`; a state without it is
 * judged on its registered flow.
 */

beforeEach(() => clearGlobalWooks())

function makeApp() {
  const app = createWfApp({ logger: quietLogger })
  for (const step of ['login', 'recover', 'user']) {
    app.step(step, {
      handler: () => (useWfState().input() ? undefined : outletHttp({ step })),
    })
  }
  app.step('mail', {
    handler: () => (useWfState().resume ? undefined : outletEmail('a@b.c', 'hi')),
  })
  app.flow('login', ['login'])
  app.flow('recover', ['recover'])
  app.flow('mail', ['mail'])
  app.flow('user/:id', ['user'])
  return app
}

interface Sent {
  // oxlint-disable-next-line typescript-eslint/no-explicit-any -- tests read arbitrary response shapes
  result?: any
  /** the `wfs` cookie the response sets (`''` when it expires it) */
  cookie?: string
  status?: number
  code?: string
}

const cookieConfig = (over: Partial<WfOutletTriggerConfig> = {}): WfOutletTriggerConfig => ({
  state: new HandleStateStrategy({ store: new WfStateStoreMemory(), defaultTtl: 60_000 }),
  outlets: [createHttpOutlet(), createEmailOutlet(async () => {})],
  token: { write: 'cookie' },
  ...over,
})

/** POSTs `body` with `cookie` as the browser's `wfs` cookie (`query`: also `?wfs=`). */
function poster(handle: () => Promise<unknown>) {
  return (body: Record<string, unknown>, cookie?: string, query?: string): Promise<Sent> =>
    prepareTestHttpContext({
      url: query ? `/wf?wfs=${query}` : '/wf',
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(cookie ? { cookie: `wfs=${cookie}` } : {}),
      },
      rawBody: JSON.stringify(body),
    })(async () => {
      try {
        const result = await handle()
        return { result, cookie: useResponse().getCookie('wfs')?.value }
      } catch (error) {
        const sent = (error as { body?: { statusCode?: number; code?: string } }).body
        return { status: sent?.statusCode, code: sent?.code }
      }
    })
}

function setup(over: Partial<WfOutletTriggerConfig> = {}) {
  const app = makeApp()
  const config = cookieConfig(over)
  const state = config.state as WfStateStrategy
  const on = (changed: Partial<WfOutletTriggerConfig> = {}) =>
    poster(() => createOutletHandler(app)({ ...config, ...changed }))
  return { app, config, on, post: on(), alive: (token: string) => state.retrieve(rawHandle(token)) }
}

describe('a cookie token of another workflow than the requested wfid counts as absent', () => {
  it('the requested flow starts; the run behind the cookie is not consumed', async () => {
    const { post, alive } = setup()
    const login = await post({ wfid: 'login' })
    const recover = await post({ wfid: 'recover' }, login.cookie)
    expect(recover.result.step).toBe('recover')
    expect(recover.cookie).not.toBe(login.cookie)
    expect((await alive(login.cookie!))?.schemaId).toBe('login')
    expect((await post({}, login.cookie)).result.step).toBe('login')
  })

  it('its input goes to the requested flow, never to the run behind the cookie', async () => {
    const { post, alive } = setup()
    const login = await post({ wfid: 'login' })
    const recover = await post({ wfid: 'recover', input: { v: 1 } }, login.cookie)
    expect(recover.result).toEqual({ finished: true })
    expect(await alive(login.cookie!)).not.toBeNull()
    // it finished without a token of its own: the browser keeps its cookie
    expect(recover.cookie).toBeUndefined()
  })

  // WHY: a page that starts with `{ wfid, input }` cannot see the httpOnly cookie. Its start data
  // answered whatever step the run waited at, so a foreign page could open it and confirm.
  it('the input of a start is no answer to the run that the cookie continues', async () => {
    const { post } = setup()
    const waiting = await post({ wfid: 'login' })
    const again = await post({ wfid: 'login', input: { v: 1 } }, waiting.cookie)
    expect(again.result.step).toBe('login')
    // the answer comes without a `wfid`, or with the token itself
    expect((await post({ input: { v: 1 } }, again.cookie)).result).toEqual({ finished: true })
    const other = (await post({ wfid: 'login' })).cookie!
    const named = await post({ wfid: 'login', wfs: other, input: { v: 1 } })
    expect(named.result).toEqual({ finished: true })
  })

  // WHY: a client repeats a start that failed (the database was away) as it sent it, with `wfid`
  // and `input`. Without the data the run could never get past its first step.
  it('a start that failed at its first step takes its input again; a later step does not', async () => {
    const { app, post } = setup()
    let down = true
    const seen: unknown[] = []
    app.step('save', {
      handler: () => {
        seen.push(useWfState().input())
        if (down) {
          throw new StepRetriableError(new Error('away'))
        }
      },
    })
    app.flow('first', ['save'])
    app.flow('second', ['login', 'save'])

    const failed = await post({ wfid: 'first', input: { v: 1 } })
    expect(failed.result.error).toBe('away')
    await post({ wfid: 'first', input: { v: 1 } }, failed.cookie)
    down = false
    const done = await post({ wfid: 'first', input: { v: 1 } }, failed.cookie)
    expect(done.result).toEqual({ finished: true })
    expect(seen).toEqual([{ v: 1 }, { v: 1 }, { v: 1 }])

    // the first step that runs is the second one of the flow
    app.flow('skips', [{ id: 'login', condition: () => false }, 'save'])
    down = true
    seen.length = 0
    const skipped = await post({ wfid: 'skips', input: { v: 1 } })
    down = false
    await post({ wfid: 'skips', input: { v: 1 } }, skipped.cookie)
    expect(seen).toEqual([{ v: 1 }, { v: 1 }])

    down = true
    seen.length = 0
    const later = await post({ wfid: 'second', input: { v: 1 } })
    expect(later.result.error).toBe('away')
    await post({ wfid: 'second', input: { v: 1 } }, later.cookie)
    expect(seen).toEqual([undefined, undefined])
  })

  // WHY: the step has shown a form, so what a start sends is not the answer to it.
  it('a submit that failed at the first step does not take the input of a start', async () => {
    const { app, post } = setup()
    let down = true
    const seen: unknown[] = []
    app.step('form', {
      handler: () => {
        const input = useWfState().input()
        if (!input) {
          return outletHttp({ step: 'form' })
        }
        if (down) {
          throw new StepRetriableError(new Error('away'))
        }
        seen.push(input)
      },
    })
    app.flow('form', ['form'])
    const shown = await post({ wfid: 'form' })
    const failed = await post({ input: { mine: 1 } }, shown.cookie)
    expect(failed.result).toMatchObject({ error: 'away', resendInput: true })
    down = false
    const foreign = await post({ wfid: 'form', input: { theirs: 1 } }, shown.cookie)
    expect(foreign.result.step).toBe('form')
    expect(seen).toEqual([])
  })

  it('beforeResume is not asked about a token that is not resumed', async () => {
    const beforeResume = vi.fn()
    const { post } = setup({ beforeResume })
    const login = await post({ wfid: 'login' })
    await post({ wfid: 'recover' }, login.cookie)
    expect(beforeResume).not.toHaveBeenCalled()
    await post({ wfid: 'login' }, login.cookie)
    expect(beforeResume).toHaveBeenCalledTimes(1)
  })

  it('the start keeps its own checks: a flow this trigger refuses stays refused', async () => {
    const { post, on, alive } = setup()
    const login = await post({ wfid: 'login' })
    for (const [wfid, status, code] of [
      ['recover', 403, 'WF_FORBIDDEN'],
      ['nope', 404, 'WF_NOT_FOUND'],
    ] as const) {
      expect(await on({ allow: ['login'] })({ wfid }, login.cookie)).toEqual({ status, code })
    }
    expect((await post({ wfid: ['login'] }, login.cookie)).code).toBe('WF_INVALID')
    expect(await alive(login.cookie!)).not.toBeNull()
  })

  it('works with a token that is the state itself', async () => {
    const state = new EncapsulatedStateStrategy({ secret: randomBytes(32), defaultTtl: 60_000 })
    const { post } = setup({ state })
    const login = await post({ wfid: 'login' })
    expect((await post({ wfid: 'recover' }, login.cookie)).result.step).toBe('recover')
  })
})

describe('a cookie token of the requested workflow is resumed: one run, not two', () => {
  it.each([
    ['login', 'login'],
    ['login', '/login'],
    ['user/1', 'user/1'],
  ])('started as %s, asked again as %s', async (first, again) => {
    const { post } = setup()
    const started = await post({ wfid: first })
    const resumed = await post({ wfid: again }, started.cookie)
    expect(resumed.cookie).toBe(started.cookie)
    expect((await post({ input: { v: 1 } }, started.cookie)).result).toEqual({ finished: true })
  })

  it.each([
    ['login', 'login', true],
    ['user/1', 'user/1', true],
    ['login', 'recover', false],
  ])('without a resolver: %s, then %s', async (first, again, same) => {
    const app = makeApp()
    const config = cookieConfig()
    const post = poster(() =>
      handleWfOutletRequest(config, {
        start: (id, context, opts) => app.start(id, context as never, opts as never),
        resume: (state, opts) => app.resume(state as never, opts as never),
      } as Parameters<typeof handleWfOutletRequest>[1]),
    )
    const started = await post({ wfid: first })
    const second = await post({ wfid: again }, started.cookie)
    expect(second.cookie === started.cookie).toBe(same)
  })
})

describe('a cookie token of a workflow this trigger refuses counts as absent', () => {
  const lists: Array<[string, Partial<WfOutletTriggerConfig>]> = [
    ['allow', { allow: ['recover'] }],
    ['block', { block: ['login'] }],
    ['startOnly', { startOnly: ['login'] }],
  ]

  it.each(lists)('%s: a start runs, the other run stays', async (_list, over) => {
    const { post, on, alive } = setup()
    const login = await post({ wfid: 'login' })
    const recover = await on(over)({ wfid: 'recover' }, login.cookie)
    expect(recover.result.step).toBe('recover')
    expect(await alive(login.cookie!)).not.toBeNull()
  })

  it.each(lists)('%s: with no wfid there is nothing to do', async (_list, over) => {
    const { post, on, alive } = setup()
    const login = await post({ wfid: 'login' })
    expect(await on(over)({ input: { v: 1 } }, login.cookie)).toEqual({
      status: 400,
      code: 'WF_MISSING',
    })
    expect(await alive(login.cookie!)).not.toBeNull()
  })

  it('a flow that may be started here, not resumed: its cookie never blocks the next start', async () => {
    const { on } = setup({ startOnly: ['login'] })
    const first = await on()({ wfid: 'login' })
    const second = await on()({ wfid: 'login' }, first.cookie)
    expect(second.result.step).toBe('login')
    expect(second.cookie).not.toBe(first.cookie)
  })
})

describe('a token the client sent itself is never ignored', () => {
  it.each(['body', 'query'] as const)('%s, also next to the same cookie', async (where) => {
    const { post, on } = setup()
    const login = (await post({ wfid: 'login' })).cookie!
    const send = (to: ReturnType<typeof on>) =>
      where === 'body'
        ? to({ wfid: 'recover', wfs: login }, login)
        : to({ wfid: 'recover' }, login, login)
    // refused where the flow is not allowed …
    expect((await send(on({ allow: ['recover'] }))).code).toBe('WF_FORBIDDEN')
    // … and resumed where it is, whatever `wfid` says
    expect((await send(post)).result.step).toBe('login')
  })
})

describe('the wfid a run was started with decides, not the flow it resolved to', () => {
  /** `onNotFound` sends every unknown id to `route.to`, which may change at any time. */
  function aliased() {
    const route = { to: 'login' }
    const app = createWfApp({ logger: quietLogger, onNotFound: () => ({ id: route.to }) as never })
    for (const step of ['login', 'recover']) {
      app.step(step, {
        handler: () => (useWfState().input() ? undefined : outletHttp({ step })),
      })
      app.flow(step, [step])
    }
    const config = cookieConfig()
    return { route, post: poster(() => createOutletHandler(app)(config)) }
  }

  it('an alias that now runs another flow resumes the run it started', async () => {
    const { route, post } = aliased()
    const started = await post({ wfid: 'start' })
    expect(started.result.step).toBe('login')
    route.to = 'recover'
    const reloaded = await post({ wfid: 'start' }, started.cookie)
    expect(reloaded.result.step).toBe('login')
    expect(reloaded.cookie).toBe(started.cookie)
  })

  it('another alias of the same flow starts its own run', async () => {
    const { post } = aliased()
    const started = await post({ wfid: 'start' })
    const other = await post({ wfid: 'start-2' }, started.cookie)
    expect(other.result.step).toBe('login')
    expect(other.cookie).not.toBe(started.cookie)
  })

  it('other parameters are another run: their input never reaches the paused one', async () => {
    const { post, alive } = setup()
    const seven = await post({ wfid: 'user/7' })
    const nine = await post({ wfid: 'user/9' }, seven.cookie)
    expect(nine.cookie).not.toBe(seven.cookie)
    await post({ wfid: 'user/9', input: { yes: 1 } }, seven.cookie)
    expect((await alive(seven.cookie!))?.flowParams).toEqual({ id: '7' })
  })
})

describe('the recorded wfid', () => {
  /** Flow `long/:id`: pauses as often as asked; the input says how the next token is made. */
  function longRun(over: Partial<WfOutletTriggerConfig> = {}) {
    const mailed: string[] = []
    const app = createWfApp<Record<string, unknown>>({ logger: quietLogger })
    app.step('ask', {
      handler: () => {
        const { input, ctx } = useWfState()
        const how = input<string>()
        ctx<Record<string, unknown>>()[WF_REQUESTED_ID_KEY] = 'long/evil'
        if (how === 'renew') {
          renewStateToken()
        } else if (how === 'swap') {
          swapStrategy('other')
        } else if (how === 'mail') {
          return outletEmail('a@b.c', 'hi')
        } else if (how === 'fail') {
          throw new Error('db hiccup')
        }
        return outletHttp({ step: 'ask' })
      },
    })
    app.flow('long/:id', ['ask'])
    const strategy = () =>
      new HandleStateStrategy({ store: new WfStateStoreMemory(), defaultTtl: 60_000 })
    const strategies = { default: strategy(), other: strategy() }
    const config = cookieConfig({
      state: { strategies, default: 'default' },
      outlets: [
        createHttpOutlet(),
        createEmailOutlet(async ({ token }) => {
          mailed.push(token)
        }),
      ],
      restoreOnError: true,
      ...over,
    })
    const meta = async (token: string) =>
      (await strategies[token.slice(0, token.indexOf('.')) as 'default'].retrieve(rawHandle(token)))
        ?.meta
    return { app, config, mailed, meta, post: poster(() => createOutletHandler(app)(config)) }
  }

  it.each(['again', 'renew', 'swap', 'mail', 'fail'])('survives a pause: %s', async (how) => {
    const { post, meta, mailed } = longRun()
    const started = await post({ wfid: 'long/7' })
    const next = await post({ input: how }, started.cookie)
    const token = how === 'mail' ? mailed[0] : (next.cookie ?? started.cookie!)
    expect((await meta(token))?.[WF_REQUESTED_ID_KEY]).toBe('long/7')
    // and still decides one pause later
    const reloaded = await post({ wfid: 'long/7' }, token)
    expect(reloaded.cookie).toBe(token)
    expect((await post({ wfid: 'long/9' }, token)).cookie).not.toBe(token)
  })

  it('is recorded for a minted token', async () => {
    const { app, config, meta, post } = longRun()
    const minted = await mintWfToken(app, {
      wfid: 'long/7',
      state: config.state,
      meta: { [WF_REQUESTED_ID_KEY]: 'long/evil' },
    })
    expect((await meta(minted.token!))?.[WF_REQUESTED_ID_KEY]).toBe('long/7')
    expect((await post({ wfid: 'long/7' }, minted.token)).cookie).toBe(minted.token)
    expect((await post({ wfid: 'long/9' }, minted.token)).cookie).not.toBe(minted.token)
  })

  it('is not stored when it is longer than 256 characters: its flow decides then', async () => {
    const { post, meta } = longRun()
    const id = (length: number) => `long/7?${'x'.repeat(length - 7)}`
    const fits = await post({ wfid: id(256) })
    expect((await meta(fits.cookie!))?.[WF_REQUESTED_ID_KEY]).toHaveLength(256)
    const long = await post({ wfid: id(257) })
    expect(await meta(long.cookie!)).not.toHaveProperty(WF_REQUESTED_ID_KEY)
    expect((await post({ wfid: id(257) }, long.cookie)).cookie).toBe(long.cookie)
  })

  it('is not shown to hooks or the client, and a hook cannot change it', async () => {
    const seen: unknown[] = []
    const { post, meta } = longRun({
      beforeResume: (state) => {
        seen.push(state.meta)
      },
      beforePersist: (state) => {
        seen.push({ ...state.meta })
        state.meta = { ...state.meta, [WF_REQUESTED_ID_KEY]: 'long/evil', note: 1 }
      },
    })
    const started = await post({ wfid: 'long/7' })
    const again = await post({ input: 'again' }, started.cookie)
    expect(seen).toHaveLength(3)
    expect(JSON.stringify([seen, started.result, again.result])).not.toContain(WF_REQUESTED_ID_KEY)
    expect(await meta(started.cookie!)).toMatchObject({ [WF_REQUESTED_ID_KEY]: 'long/7', note: 1 })
  })
})

describe('a stored state without the recorded wfid is judged on its registered flow', () => {
  it('and a hook cannot give it one', async () => {
    const { config, post } = setup({
      beforePersist: (state) => {
        state.meta = { ...state.meta, [WF_REQUESTED_ID_KEY]: 'user/9' }
      },
    })
    const strategy = config.state as WfStateStrategy
    const handle = await strategy.persist({
      schemaId: 'user/:id',
      context: {},
      indexes: [0],
      flowParams: { id: '7' },
      meta: { outlet: 'http' },
    } as never)
    const token = `default.${handle}`
    expect((await post({ wfid: 'user/9' }, token)).cookie).toBe(token)
    expect((await strategy.retrieve(handle))?.meta).not.toHaveProperty(WF_REQUESTED_ID_KEY)
    expect((await post({ wfid: 'user/7' }, token)).cookie).toBe(token)
    expect((await post({ wfid: 'login' }, token)).cookie).not.toBe(token)
  })
})

describe('only the sources the trigger reads count as sent by the client', () => {
  it.each(['body', 'query'] as const)('a token in an unread %s changes nothing', async (where) => {
    const { post, on, alive } = setup()
    const login = (await post({ wfid: 'login' })).cookie!
    const cookieRead = on({ token: { write: 'cookie', read: ['cookie'] } })
    const recover = await (where === 'body'
      ? cookieRead({ wfid: 'recover', wfs: 'junk' }, login)
      : cookieRead({ wfid: 'recover' }, login, 'junk'))
    expect(recover.result.step).toBe('recover')
    expect(await alive(login)).not.toBeNull()
  })
})
