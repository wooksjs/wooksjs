import net from 'net'
import type { Duplex } from 'stream'

import { current, key } from '@wooksjs/event-core'
import type { IncomingMessage } from 'http'
import { afterEach, expect, it, vi } from 'vitest'
import { Wooks } from 'wooks'

import { listenLocal } from '../../../test-utils/raw-http'
import { createHttpApp } from './http-adapter'

let app: ReturnType<typeof createHttpApp>
const uncaught = vi.fn()
afterEach(async () => {
  process.off('uncaughtException', uncaught)
  await app.close()
})

it('survives a client reset while an async UPGRADE handler runs', async () => {
  process.on('uncaughtException', uncaught)
  app = createHttpApp({}, new Wooks())
  expect(app.hasUpgradeHandler()).toBe(false)
  const socketKey = key<Duplex>('test.socket')
  app.ws({
    reqKey: key<IncomingMessage>('test.req'),
    headKey: key<Buffer>('test.head'),
    socketKey,
    handleUpgrade: vi.fn(),
  } as never)
  expect(app.hasUpgradeHandler()).toBe(true)
  const started = Promise.withResolvers<void>()
  const closed = Promise.withResolvers<void>()
  app.upgrade('/ws', async () => {
    started.resolve()
    await closed.promise
  })
  const port = await listenLocal(app)
  app.getServer()!.prependListener('upgrade', (_req, socket) => {
    socket.once('close', () => closed.resolve())
  })

  const client = net.connect(port, '127.0.0.1')
  client.on('error', () => {})
  client.write(
    'GET /ws HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n' +
      'Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n',
  )
  await started.promise
  client.resetAndDestroy()
  await closed.promise
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(uncaught).not.toHaveBeenCalled()
})

it.each([
  ['with an UPGRADE route only its paths take WebSockets', true, ['route', '404', '404']],
  ['without one every path does', false, ['any path', 'any path', 'any path']],
])('%s', async (_name, withRoute, expected) => {
  app = createHttpApp({}, new Wooks())
  const socketKey = key<Duplex>('test.socket')
  const answer = (socket: Duplex, text: string) => void socket.end(`HTTP/1.1 101 ${text}\r\n\r\n`)
  app.ws({
    reqKey: key<IncomingMessage>('test.req'),
    headKey: key<Buffer>('test.head'),
    socketKey,
    handleUpgrade: (_req: IncomingMessage, socket: Duplex) => answer(socket, 'any path'),
  } as never)
  app.get('/other', () => 'an ordinary route')
  if (withRoute) {
    app.upgrade('/ws', () => answer(current().get(socketKey), 'route'))
  }
  const port = await listenLocal(app)
  const statusOf = (path: string) =>
    new Promise<string>((resolve, reject) => {
      const client = net.connect(port, '127.0.0.1')
      client.on('error', reject)
      client.once('data', (data) =>
        resolve(/^HTTP\/1\.1 (?:101 )?(any path|route|404)/.exec(String(data))![1]),
      )
      client.write(
        `GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`,
      )
    })
  expect([await statusOf('/ws'), await statusOf('/other'), await statusOf('/')]).toEqual(expected)
})
