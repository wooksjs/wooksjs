import { randomBytes } from 'node:crypto'

import {
  EncapsulatedStateStrategy,
  HandleStateStrategy,
  WfStateStoreMemory,
  outletEmail,
  outletHttp,
} from '@prostojs/wf/outlets'
import type { WfStateStrategy } from '@prostojs/wf/outlets'
import { prepareTestHttpContext, useResponse } from '@wooksjs/event-http'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearGlobalWooks } from 'wooks'

import { useWfState } from '../composables'
import { createWfApp } from '../wf-adapter'

import { createOutletHandler } from './create-handler'
import { createEmailOutlet, createHttpOutlet } from './create-outlet'
import { quietLogger, rawHandle } from './test-utils'
import { handleWfOutletRequest } from './trigger'
import type { WfOutletTriggerConfig } from './types'

/*
 * The browser sends its token cookie with every request of the origin, also with one that has
 * nothing to do with that run. A token that came ONLY from the cookie therefore counts as absent
 * when it belongs to another workflow than the requested `wfid`, or to one the access lists refuse
 * on this trigger. The run behind it is neither consumed nor judged further.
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
    expect((await post({ wfid: again, input: { v: 1 } }, started.cookie)).result).toEqual({
      finished: true,
    })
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
