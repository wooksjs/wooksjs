import net from 'net'
import type { Duplex } from 'stream'

import { current, key } from '@wooksjs/event-core'
import type { IncomingMessage } from 'http'
import { afterEach, expect, it, vi } from 'vitest'
import { Wooks } from 'wooks'

import { listenLocal } from '../../../test-utils/raw-http'
import { HttpError } from './errors'
import { createHttpApp } from './http-adapter'

let app: ReturnType<typeof createHttpApp>
const uncaught = vi.fn()
const quiet = { debug() {}, info() {}, log() {}, warn() {}, error() {} }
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

// WHY: a socket closed without an answer is a "502 Bad Gateway" at the proxy in front
it('a refused upgrade is answered with its status, and the connection is closed', async () => {
  app = createHttpApp({ logger: quiet as never }, new Wooks())
  const socketKey = key<Duplex>('test.socket')
  app.ws({
    reqKey: key<IncomingMessage>('test.req'),
    headKey: key<Buffer>('test.head'),
    socketKey,
    handleUpgrade: vi.fn(),
  } as never)
  const wsError = (code: number) => Object.assign(new Error('no'), { name: 'WsError', code })
  const fail = (error: Error) => () => {
    throw error
  }
  app.upgrade('/sync', fail(new HttpError(401)))
  app.upgrade('/async', async () => fail(new HttpError(429))())
  app.upgrade('/ws-error', fail(wsError(401)))
  app.upgrade('/close-code', fail(wsError(4001)))
  app.upgrade('/broken', fail(new Error('secret')))
  app.upgrade('/late', () => {
    current().get(socketKey).write('HTTP/1.1 101 upgraded\r\n\r\n')
    throw new HttpError(401)
  })
  const port = await listenLocal(app)
  // `allowHalfOpen`: this client never closes its side, the server has to
  const answerOf = (path: string) =>
    new Promise<string>((resolve) => {
      let text = ''
      const client = net.connect({ port, host: '127.0.0.1', allowHalfOpen: true })
      client.on('data', (data) => (text += String(data)))
      client.on('end', () => {
        app.getServer()!.getConnections((_e, open) => {
          client.destroy()
          resolve(`${text.split('\r\n')[0]} (${open} open)`)
        })
      })
      client.write(
        `GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`,
      )
    })
  expect(await answerOf('/sync')).toBe('HTTP/1.1 401 Unauthorized (0 open)')
  expect(await answerOf('/async')).toBe('HTTP/1.1 429 Too Many Requests (0 open)')
  expect(await answerOf('/ws-error')).toBe('HTTP/1.1 401 Unauthorized (0 open)')
  expect(await answerOf('/close-code')).toBe('HTTP/1.1 403 Forbidden (0 open)')
  expect(await answerOf('/broken')).toBe('HTTP/1.1 500 Internal Server Error (0 open)')
  expect(await answerOf('/none')).toBe('HTTP/1.1 404 Not Found (0 open)')
  expect(await answerOf('/late')).toBe('HTTP/1.1 101 upgraded (0 open)')
})

it('close() of an app that never listened resolves', async () => {
  app = createHttpApp({ logger: quiet as never }, new Wooks())
  await app.close()
})
