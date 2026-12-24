import type { Duplex } from 'stream'

import { key } from '@wooksjs/event-core'
import type { IncomingMessage } from 'http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Wooks } from 'wooks'

import { listenLocal, rawRequest } from '../../../test-utils/raw-http'
import { HttpError } from './errors'
import { createHttpApp } from './http-adapter'

// WHY: a query string can carry secrets (an invite token, a `?token=` of a WebSocket upgrade),
// and logs are read, shipped and kept by people who must not have them.
let app: ReturnType<typeof createHttpApp>
const lines: string[] = []
const write = (message: unknown) => void lines.push(String(message))
const logger = { log: write, info: write, warn: write, error: write, debug: write, trace: write }

afterEach(async () => {
  lines.length = 0
  await app.close()
})

const boom = () => {
  throw new Error('boom')
}

describe('messages about a failed request name the method and the path, not the query', () => {
  it.each([
    ['a handler that throws', '/sync', false, 'Uncaught route handler exception: GET /sync'],
    ['a handler that rejects', '/async', false, 'Uncaught route handler exception: GET /async'],
    ['no route', '/none', false, '404 Not found: GET /none'],
    ['an upgrade that throws', '/ws-sync', true, 'Upgrade handler error: GET /ws-sync'],
    ['an upgrade that rejects', '/ws-async', true, 'Upgrade handler error: GET /ws-async'],
  ])('%s', async (_name, path, upgrade, expected) => {
    app = createHttpApp({ logger: logger as never }, new Wooks())
    app.ws({
      reqKey: key<IncomingMessage>('test.req'),
      headKey: key<Buffer>('test.head'),
      socketKey: key<Duplex>('test.socket'),
      handleUpgrade: vi.fn(),
    } as never)
    app.get('/sync', boom)
    app.get('/async', async () => boom())
    app.upgrade('/ws-sync', boom)
    app.upgrade('/ws-async', async () => boom())
    const headers: Record<string, string> = upgrade
      ? { Connection: 'Upgrade', Upgrade: 'websocket' }
      : {}
    // a failed upgrade just closes the socket: no response to read
    await rawRequest(
      await listenLocal(app),
      'GET',
      `${path}?wfs=secret-token&x=1?y`,
      headers,
    ).catch(() => {})
    expect(lines).toContain(expected)
    expect(lines.join('\n')).not.toContain('secret-token')
  })
})

it.each([
  ['an HttpError', () => new HttpError(401, 'sign in')],
  // of @wooksjs/event-ws, which this package does not know
  ['a WsError', () => Object.assign(new Error('sign in'), { name: 'WsError' })],
])('an upgrade refused with %s is not logged as a failure', async (_name, makeError) => {
  const errors: string[] = []
  app = createHttpApp(
    {
      logger: {
        ...logger,
        error: (message: unknown) => void errors.push(String(message)),
      } as never,
    },
    new Wooks(),
  )
  const refuse = () => {
    throw makeError()
  }
  app.ws({
    reqKey: key<IncomingMessage>('test.req'),
    headKey: key<Buffer>('test.head'),
    socketKey: key<Duplex>('test.socket'),
    handleUpgrade: vi.fn(),
  } as never)
  app.upgrade('/sync', refuse)
  app.upgrade('/async', async () => refuse())
  app.upgrade('/broken', async () => boom())
  const port = await listenLocal(app)
  for (const path of ['/sync', '/async', '/broken']) {
    await rawRequest(port, 'GET', path, { Connection: 'Upgrade', Upgrade: 'websocket' }).catch(
      () => {},
    )
  }
  expect(errors).toEqual(['Upgrade handler error: GET /broken'])
  expect(lines).toContain('Upgrade refused: GET /async: sign in')
})
