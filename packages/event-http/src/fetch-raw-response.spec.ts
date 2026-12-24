import { expect, it } from 'vitest'
import { Wooks } from 'wooks'

import { useAuthorization, useResponse } from './composables'
import { createHttpApp } from './http-adapter'

const app = createHttpApp({}, new Wooks())

it('request() returns the status and headers a handler set on the raw response', async () => {
  app.get('/raw', () => {
    const res = useResponse().getRawRes()
    res.statusCode = 202
    res.setHeader('X-One', 'set')
    res.setHeader('X-Two', 'set')
    res.setHeader('Set-Cookie', ['a=1', 'b=2'])
    res.setHeader('Content-Length', 2)
    res.end('ok')
  })
  app.get('/both', () => {
    const res = useResponse().getRawRes()
    res.statusCode = 202
    res.setHeader('X-Two', 'set')
    res.writeHead(201, { 'x-two': 'written' })
    res.end()
  })
  const raw = (await app.request('/raw'))!
  expect(raw.status).toBe(202)
  expect(raw.headers.get('x-one')).toBe('set')
  expect(raw.headers.getSetCookie()).toEqual(['a=1', 'b=2'])
  expect(await raw.text()).toBe('ok')
  const both = (await app.request('/both'))!
  expect(both.status).toBe(201)
  expect(both.headers.get('x-two')).toBe('written')
})

it.each([
  ['Bearer abc', { type: 'Bearer', credentials: 'abc', bearer: true }],
  ['abc', { type: null, credentials: 'abc', bearer: false }],
])('useAuthorization() of "%s"', async (authorization, expected) => {
  app.get(`/auth/${authorization.length}`, () => {
    const auth = useAuthorization()
    return { type: auth.type(), credentials: auth.credentials(), bearer: auth.is('bearer') }
  })
  const response = await app.request(`/auth/${authorization.length}`, {
    headers: { authorization },
  })
  expect(await response!.json()).toEqual(expected)
})
