import { StepRetriableError } from '@prostojs/wf'
import { HandleStateStrategy, WfStateStoreMemory, outletHttp } from '@prostojs/wf/outlets'
import { createHttpApp } from '@wooksjs/event-http'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Wooks, clearGlobalWooks } from 'wooks'

import { useWfState } from '../composables'
import { createWfApp } from '../wf-adapter'

import { createOutletHandler } from './create-handler'
import { createHttpOutlet } from './create-outlet'
import { quietLogger } from './test-utils'
import type { WfOutletTriggerConfig } from './types'

/* What the trigger makes of the request before a step sees it, over HTTP. */

beforeEach(() => clearGlobalWooks())

function setup(extra: Partial<WfOutletTriggerConfig> = {}) {
  const wooks = new Wooks({ logger: quietLogger })
  const http = createHttpApp(
    { logger: quietLogger, requestLimits: { maxInflated: 200, maxCompressed: 200 } },
    wooks,
  )
  const wf = createWfApp<Record<string, unknown>>({ logger: quietLogger }, wooks)
  const ran = vi.fn()
  wf.step('ask', {
    handler: () => {
      const { input, ctx } = useWfState()
      ran(input(), { ...ctx<object>() })
      return input() ? undefined : outletHttp({ fields: ['x'] })
    },
  })
  wf.step('pay', {
    handler: () => {
      if (useWfState().input()) {
        throw new StepRetriableError(new Error('declined'), undefined, outletHttp({ again: true }))
      }
      return outletHttp({ fields: ['card'] })
    },
  })
  wf.flow('form', ['ask'])
  wf.flow('pay', ['pay'])
  const handle = createOutletHandler(wf)
  const config: WfOutletTriggerConfig = {
    state: new HandleStateStrategy({ store: new WfStateStoreMemory() }),
    outlets: [createHttpOutlet()],
    token: { write: 'cookie' },
    ...extra,
  }
  http.post('/wf', () => handle(config))
  const post = async (body: string, cookie = '') => {
    const res = await http.request('/wf', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body,
    })
    return { status: res!.status, cookie: res!.headers.getSetCookie()[0]?.split(';')[0], res: res! }
  }
  return { post, ran }
}

describe('a body that cannot be read', () => {
  it.each([
    ['broken', '{"input":', 400],
    ['too large', JSON.stringify({ input: 'x'.repeat(500) }), 413],
  ])('is answered with its own error, and the run still waits: %s', async (_, body, status) => {
    const { post, ran } = setup()
    const { cookie } = await post('{"wfid":"form"}')
    ran.mockClear()
    expect((await post(body, cookie)).status).toBe(status)
    expect(ran).not.toHaveBeenCalled()

    const done = await post('{"input":{"x":1}}', cookie)
    expect(await done.res.json()).toEqual({ finished: true })
  })
})

it('an async initialContext is awaited', async () => {
  const { post, ran } = setup({
    initialContext: async (body) => {
      await Promise.resolve()
      return { user: body?.user }
    },
  })
  await post('{"wfid":"form","user":"ann"}')
  expect(ran).toHaveBeenCalledWith(undefined, { user: 'ann' })
})

it('a StepRetriableError takes the whole result of outletHttp()', async () => {
  const { post } = setup({ token: {} })
  const { wfs } = (await (await post('{"wfid":"pay"}')).res.json()) as { wfs: string }
  const { res } = await post(JSON.stringify({ wfs, input: { card: '1' } }))
  expect(await res.json()).toMatchObject({ again: true, wfs: expect.any(String) })
})
