import { createHttpApp } from '@wooksjs/event-http'
import { HandleStateStrategy, outletHttp, WfStateStoreMemory } from '@prostojs/wf/outlets'
import { expect, it } from 'vitest'
import { Wooks } from 'wooks'

import { useWfState } from '../composables'
import { createWfApp } from '../wf-adapter'
import { createHttpOutlet, createOutletHandler } from './index'
import { quietLogger } from './test-utils'

it.each([
  ['https', undefined, true],
  ['http', undefined, false],
  ['http', true, true],
  ['https', false, false],
])('token cookie over %s with `secure: %s` is Secure: %s', async (protocol, secure, expected) => {
  const wooks = new Wooks()
  const wf = createWfApp<object>({ logger: quietLogger }, wooks)
  wf.step('ask', {
    handler: () => (useWfState().input() ? undefined : outletHttp({ fields: ['x'] })),
  })
  wf.flow('form', ['ask'])
  const http = createHttpApp({ logger: quietLogger }, wooks)
  const handle = createOutletHandler(wf)
  const state = new HandleStateStrategy({ store: new WfStateStoreMemory() })
  http.post('/wf', () =>
    handle({ state, outlets: [createHttpOutlet()], token: { write: 'cookie', secure } }),
  )
  const post = (body: object, cookie = '') =>
    http.request(`${protocol}://app.example/wf`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(body),
    })

  const [set] = (await post({ wfid: 'form' }))!.headers.getSetCookie()
  expect(set).toContain('HttpOnly')
  expect(set.includes('Secure')).toBe(expected)
  // expired with the attributes it was set with, else a browser keeps it
  const [cleared] = (await post({ input: 1 }, set.split(';')[0]))!.headers.getSetCookie()
  expect(cleared).toContain('Max-Age=0')
  expect(cleared.includes('Secure')).toBe(expected)
})
