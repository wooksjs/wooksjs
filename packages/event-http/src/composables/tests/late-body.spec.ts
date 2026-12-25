import { once } from 'node:events'
import type { IncomingMessage } from 'node:http'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'

import { current, EventContext } from '@wooksjs/event-core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Wooks } from 'wooks'

import { HttpError } from '../../errors'
import { createHttpApp } from '../../http-adapter'
import { seedRawBody, useRequest } from '../request'

// WHY: a guard decides on the headers. A client that holds its body back for minutes must not keep
// rights the user lost meanwhile.

const quiet = { info() {}, warn() {}, error() {}, log() {}, debug() {}, trace() {} } as never

let app: ReturnType<typeof createHttpApp>
let allowed: boolean
let steps: string[]

const guard = () => {
  steps.push('check')
  if (!allowed) {
    throw new HttpError(403)
  }
}

beforeEach(async () => {
  allowed = true
  steps = []
  app = createHttpApp({ logger: quiet }, new Wooks())
  app.post('/whole', async () => {
    guard()
    useRequest().onLateBody(async () => {
      await sleep(5)
      guard()
    })
    useRequest().onLateBody(() => steps.push('second'))
    const body = await useRequest().rawBody()
    steps.push(body.toString())
    await useRequest().rawBody()
    return 'ok'
  })
  app.post('/stream', async () => {
    guard()
    useRequest().onLateBody(guard)
    const chunks = await useRequest().bodyStream().toArray()
    steps.push(Buffer.concat(chunks).toString())
    return 'ok'
  })
  app.post('/child', async () => {
    guard()
    const parent = current()
    const child = new EventContext({ logger: parent.logger, parent })
    seedRawBody(child, 'own')
    useRequest(child).onLateBody(() => steps.push('of the child'))
    steps.push((await useRequest(child).rawBody()).toString())
    steps.push((await useRequest().rawBody()).toString())
    return 'ok'
  })
  app.post('/arrived', async () => {
    while (!useRequest().raw.complete) {
      await sleep(1)
    }
    useRequest().onLateBody(guard)
    steps.push((await useRequest().rawBody()).toString())
    return 'ok'
  })
  await app.listen(0, '127.0.0.1')
})

afterEach(() => app.close())

/** Sends the headers and half of the body; the returned function sends the rest. */
async function hold(path: string, headers: Record<string, string> = {}) {
  const { port } = app.getServer()!.address() as AddressInfo
  const req = request({ host: '127.0.0.1', port, path, method: 'POST', headers })
  const answer = once(req, 'response') as Promise<[IncomingMessage]>
  req.write('hel')
  while (steps.length === 0) {
    await sleep(1)
  }
  return async () => {
    req.end('lo')
    const [res] = await answer
    await res.toArray()
    return res.statusCode
  }
}

describe('useRequest().onLateBody()', () => {
  it.each<Record<string, string>>([{ 'content-length': '5' }, { 'transfer-encoding': 'chunked' }])(
    'runs the checks in order, once, before the body is handed out (%j)',
    async (headers) => {
      const send = await hold('/whole', headers)
      expect(await send()).toBe(201)
      expect(steps).toEqual(['check', 'check', 'second', 'hello'])
    },
  )

  it('a check that throws refuses the body with its error', async () => {
    const send = await hold('/whole')
    allowed = false
    expect(await send()).toBe(403)
    expect(steps).toEqual(['check', 'check'])
  })

  it('does not run for a body read as a stream', async () => {
    const send = await hold('/stream')
    expect(await send()).toBe(201)
    expect(steps).toEqual(['check', 'hello'])
  })

  it('a child with a body of its own keeps its checks to itself', async () => {
    const send = await hold('/child')
    expect(await send()).toBe(201)
    expect(steps).toEqual(['check', 'own', 'hello'])
  })

  it('does not run when the body is in already', async () => {
    const { port } = app.getServer()!.address() as AddressInfo
    const res = await fetch(`http://127.0.0.1:${port}/arrived`, { method: 'POST', body: 'hello' })
    expect(res.status).toBe(201)
    expect(steps).toEqual(['hello'])
  })

  it('does not run for a request made in the process', async () => {
    const res = await app.request('/whole', { method: 'POST', body: 'hello' })
    expect(res?.status).toBe(201)
    expect(steps).toEqual(['check', 'hello'])
  })
})
