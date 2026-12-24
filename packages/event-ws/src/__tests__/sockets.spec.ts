import type { AddressInfo } from 'net'
import net from 'net'

import type { TConsoleBase } from '@prostojs/logger'
import { useRouteParams } from '@wooksjs/event-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Wooks } from 'wooks'
import { WebSocket } from 'ws'

import { createHttpApp, HttpError } from '../../../event-http/src'
import {
  createWsApp,
  currentConnection,
  useWsConnection,
  useWsMessage,
  useWsRooms,
  useWsServer,
  WsError,
} from '../index'
import type { TWooksWsOptions, WooksWs } from '../index'

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })

function makeLogger() {
  return {
    log: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    trace: vi.fn(),
  } satisfies TConsoleBase
}

/** A promise with its resolve function: lets a test decide when a handler goes on. */
function gate() {
  let open!: () => void
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { open, opened }
}

type Mode = 'standalone' | 'integrated'

const cleanups: Array<() => unknown> = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) {
    await cleanup()
  }
})

async function serve(
  mode: Mode,
  setup: (ws: WooksWs, wooks: Wooks) => void,
  opts?: TWooksWsOptions,
) {
  const logger = makeLogger()
  const wooks = new Wooks({ logger })
  const http = mode === 'integrated' ? createHttpApp({ logger }, wooks) : undefined
  const ws = createWsApp(http ?? wooks, { logger, ...opts })
  http?.upgrade('/ws/:tenant', () => {
    ws.upgrade()
  })
  setup(ws, wooks)
  // The address the clients connect to: on all interfaces the server may get a port that another
  // program holds on 127.0.0.1, and that program would answer
  await (http ?? ws).listen(0, '127.0.0.1')
  const server = (http ?? ws).getServer()!
  cleanups.push(async () => {
    ws.close()
    server.closeAllConnections()
    await new Promise((resolve) => {
      server.close(resolve)
    })
  })
  const { port } = server.address() as AddressInfo

  async function connect() {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws/acme`)
    const received: any[] = []
    socket.on('message', (raw) => received.push(JSON.parse(raw.toString())))
    socket.on('error', () => {})
    const closed = new Promise<{ code: number; reason: string }>((resolve) => {
      socket.on('close', (code, reason) => {
        resolve({ code, reason: reason.toString() })
      })
    })
    cleanups.push(() => {
      socket.terminate()
    })
    await new Promise((resolve) => {
      socket.on('open', resolve)
    })
    const send = (msg: unknown) => {
      socket.send(typeof msg === 'string' ? msg : JSON.stringify(msg))
    }
    return { socket, received, closed, send }
  }
  return { ws, wooks, logger, port, connect }
}

it('close() ends the server of listen(), not one of the HTTP adapter', async () => {
  const alone = await serve('standalone', () => {})
  const withHttp = await serve('integrated', () => {})
  alone.ws.close()
  withHttp.ws.close()
  const status = (port: number) =>
    fetch(`http://127.0.0.1:${port}/none`, { signal: AbortSignal.timeout(500) }).then(
      (res) => res.status,
      (error) => error.cause?.code,
    )
  expect(await status(alone.port)).toBe('ECONNREFUSED')
  expect(await status(withHttp.port)).toBe(404)
})

it('a plain HTTP request to the server of listen() is told to upgrade', async () => {
  const { port } = await serve('standalone', () => {})
  const res = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(2000) })
  expect(res.status).toBe(426)
  expect(res.headers.get('upgrade')).toBe('websocket')
})

it('a message event named like an HTTP method is no HTTP route, and the other way round', async () => {
  const { port, connect } = await serve('integrated', (ws, wooks) => {
    ws.onMessage('GET', '/item', () => 'message')
    wooks.on('GET', '/secret', () => 'secret')
  })
  expect((await fetch(`http://127.0.0.1:${port}/item`)).status).toBe(404)
  expect(await (await fetch(`http://127.0.0.1:${port}/secret`)).text()).toBe('secret')
  const client = await connect()
  client.send({ event: 'GET', path: '/item', id: 1 })
  client.send({ event: 'GET', path: '/secret', id: 2 })
  await vi.waitFor(() => {
    expect(client.received).toEqual([
      { id: 1, data: 'message' },
      { id: 2, error: { code: 404, message: 'Not found' } },
    ])
  })
})

it.each<[string, () => unknown, number]>([
  ['returns an HttpError', () => new HttpError(401), 401],
  ['resolves to an HttpError', async () => new HttpError(403), 403],
  ['returns a WsError', () => new WsError(409, 'taken'), 409],
  ['returns another error', () => new Error('secret'), 500],
  ['throws an HttpError', () => Promise.reject(new HttpError(401)), 401],
])('an upgrade route that %s refuses the connection', async (_, handler, status) => {
  const wooks = new Wooks({ logger: makeLogger() })
  const http = createHttpApp({ logger: makeLogger() }, wooks)
  createWsApp(http)
  http.upgrade('/guarded', handler)
  await http.listen(0, '127.0.0.1')
  const { port } = http.getServer()!.address() as AddressInfo
  const socket = new WebSocket(`ws://127.0.0.1:${port}/guarded`)
  const refused = await new Promise((resolve) => {
    socket.on('unexpected-response', (_req, res) => resolve(res.statusCode))
    socket.on('error', resolve)
    socket.on('open', () => resolve('open'))
  })
  expect(refused).toBe(status)
  socket.terminate()
  // nothing holds the server open
  await http.close()
})

const UPGRADE = [
  'GET /ws/acme HTTP/1.1',
  'Host: x',
  'Connection: Upgrade',
  'Upgrade: websocket',
  'Sec-WebSocket-Version: 13',
  'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
  '\r\n',
].join('\r\n')
/** A message frame of exactly `length` bytes. */
function frame(length: number) {
  const empty = JSON.stringify({ event: 'm', path: '/x', id: 1, data: '' })
  return empty.replace('""', () => `"${'z'.repeat(length - empty.length)}"`)
}

/**
 * A client that never answers a close frame, unlike the `ws` one: it goes on sending after the
 * server closed the connection.
 */
async function connectStubborn(port: number) {
  const socket = net.connect(port, '127.0.0.1')
  socket.on('error', () => {})
  cleanups.push(() => {
    socket.destroy()
  })
  const received: Buffer[] = []
  socket.on('data', (chunk) => received.push(chunk))
  socket.write(UPGRADE)
  await vi.waitFor(() => {
    expect(Buffer.concat(received).toString('latin1')).toContain('\r\n\r\n')
  })
  return {
    socket,
    /** The server's close frame carries this code. */
    sawClose: (code: number) =>
      vi.waitFor(() => {
        const frame = Buffer.from([0x88, 0, code >> 8, code & 0xff])
        const bytes = Buffer.concat(received)
        const at = bytes.lastIndexOf(frame.subarray(2))
        expect(at).toBeGreaterThan(1)
        expect(bytes[at - 2]).toBe(0x88)
      }),
    send(msg: unknown) {
      const payload = Buffer.from(JSON.stringify(msg))
      expect(payload.length).toBeLessThan(126)
      // FIN + text, masked with a zero key: the payload goes as is
      socket.write(Buffer.concat([Buffer.from([0x81, 0x80 | payload.length, 0, 0, 0, 0]), payload]))
    },
  }
}

const BAD_FRAME = Buffer.from([0xff, 0x80, 0, 0, 0, 0])

describe.each<Mode>(['standalone', 'integrated'])('WS over a real socket, %s', (mode) => {
  describe('routing', () => {
    it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])(
      'answers 404 to the event name "%s"',
      async (event) => {
        const { connect } = await serve(mode, (ws) => {
          ws.onMessage('message', '/x', () => 'ok')
        })
        const client = await connect()
        client.send(`{"event":"${event}","path":"/x","id":1}`)
        client.send({ event: 'message', path: '/x', id: 2 })
        await vi.waitFor(() => {
          expect(client.received).toEqual([
            { id: 1, error: { code: 404, message: 'Not found' } },
            { id: 2, data: 'ok' },
          ])
        })
      },
    )

    it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])(
      'answers 404 to the path "%s"',
      async (path) => {
        const { connect } = await serve(mode, (ws) => {
          ws.onMessage('static', '/x', () => 'ok')
          ws.onMessage('param', '/x/:id', () => 'ok')
          ws.onMessage('wild', '/x/*', () => 'ok')
        })
        const client = await connect()
        for (const event of ['static', 'param', 'wild']) {
          client.send({ event, path, id: event })
          client.send({ event, path: `/${path}`, id: `/${event}` })
        }
        client.send({ event: 'static', path: '/x', id: 'last' })
        const notFound = { code: 404, message: 'Not found' }
        await vi.waitFor(() => {
          expect(client.received).toEqual([
            ...['static', '/static', 'param', '/param', 'wild', '/wild'].map((id) => ({
              id,
              error: notFound,
            })),
            { id: 'last', data: 'ok' },
          ])
        })
      },
    )

    it('answers 500 when matching a message throws, and goes on', async () => {
      const { connect, logger } = await serve(mode, (ws, wooks) => {
        ws.onMessage('m', '/x', () => 'ok')
        const matchRoute = wooks.matchRoute.bind(wooks)
        vi.spyOn(wooks, 'matchRoute').mockImplementation((method, path) => {
          if (path === '/broken') {
            throw new TypeError('broken lookup')
          }
          return matchRoute(method, path)
        })
      })
      const client = await connect()
      client.send({ event: 'm', path: '/broken' })
      client.send({ event: 'm', path: '/broken', id: 1 })
      client.send({ event: 'm', path: '/x', id: 2 })
      await vi.waitFor(() => {
        expect(client.received).toEqual([
          { id: 1, error: { code: 500, message: 'Internal Error' } },
          { id: 2, data: 'ok' },
        ])
      })
      expect(logger.error).toHaveBeenCalledTimes(2)
    })

    it('reaches only events registered with onMessage(), not other routes of the router', async () => {
      const handler = vi.fn(() => 'secret')
      const { connect } = await serve(mode, (ws, wooks) => {
        for (const method of ['GET', 'DELETE', 'CLI', 'WF_STEP', 'WF_FLOW', 'UPGRADE']) {
          wooks.on(method, '/admin', handler)
        }
        ws.onMessage('message', '/admin', () => 'ok')
      })
      const client = await connect()
      for (const event of ['GET', 'DELETE', 'CLI', 'WF_STEP', 'WF_FLOW', 'UPGRADE', '*']) {
        client.send({ event, path: '/admin', id: event })
      }
      client.send({ event: 'message', path: '/admin', id: 'last' })
      await vi.waitFor(() => {
        expect(client.received).toHaveLength(8)
      })
      expect(client.received.slice(0, 7).map((m) => m.error?.code)).toEqual(Array(7).fill(404))
      expect(client.received[7]).toEqual({ id: 'last', data: 'ok' })
      expect(handler).not.toHaveBeenCalled()
    })

    it('serves events registered through another adapter of the same Wooks', async () => {
      const { connect } = await serve(mode, (_ws, wooks) => {
        createWsApp(wooks, { logger: makeLogger() }).onMessage('other', '/x', () => 'from other')
      })
      const client = await connect()
      client.send({ event: 'other', path: '/x', id: 1 })
      await vi.waitFor(() => {
        expect(client.received).toEqual([{ id: 1, data: 'from other' }])
      })
    })

    it('drops a message without event and path strings, whatever parser produced it', async () => {
      const { connect } = await serve(
        mode,
        (ws) => {
          ws.onMessage('message', '/x', () => 'ok')
        },
        { messageParser: (raw) => JSON.parse(raw.toString()) },
      )
      const client = await connect()
      client.send('null')
      client.send({ event: 'message', path: 5, id: 1 })
      client.send({ event: 'message', path: '/x', id: 2 })
      await vi.waitFor(() => {
        expect(client.received).toEqual([{ id: 2, data: 'ok' }])
      })
    })

    it('keeps route params of concurrent messages apart', async () => {
      const first = gate()
      const { connect } = await serve(mode, (ws) => {
        ws.onMessage('get', '/rooms/:id', async () => {
          const before = useRouteParams().get('id')
          if (before === '1') {
            await first.opened
          } else {
            first.open()
          }
          return { before, after: useRouteParams().get('id') }
        })
      })
      const client = await connect()
      client.send({ event: 'get', path: '/rooms/1', id: 1 })
      client.send({ event: 'get', path: '/rooms/2', id: 2 })
      await vi.waitFor(() => {
        expect(client.received).toHaveLength(2)
      })
      expect(client.received).toContainEqual({ id: 1, data: { before: '1', after: '1' } })
      expect(client.received).toContainEqual({ id: 2, data: { before: '2', after: '2' } })
    })

    it('broadcasts with the params of its own message after an await', async () => {
      const first = gate()
      const { connect } = await serve(mode, (ws) => {
        ws.onMessage('join', '/rooms/:id', () => {
          const { join } = useWsRooms()
          join()
        })
        ws.onMessage('say', '/rooms/:id', async () => {
          const { broadcast } = useWsRooms()
          if (useWsMessage().path === '/rooms/1') {
            await first.opened
          } else {
            first.open()
          }
          broadcast('said', undefined, { excludeSelf: false })
        })
      })
      const client = await connect()
      for (const event of ['join', 'say']) {
        client.send({ event, path: '/rooms/1' })
        client.send({ event, path: '/rooms/2' })
      }
      await vi.waitFor(() => {
        expect(client.received).toHaveLength(2)
      })
      expect(client.received).toContainEqual({
        event: 'said',
        path: '/rooms/1',
        params: { id: '1' },
      })
      expect(client.received).toContainEqual({
        event: 'said',
        path: '/rooms/2',
        params: { id: '2' },
      })
    })
  })

  describe('while onConnect is pending', () => {
    it('holds messages and handles them in order once accepted', async () => {
      const auth = gate()
      const { connect } = await serve(mode, (ws) => {
        ws.onConnect(() => auth.opened)
        ws.onMessage('m', '/x', () => useWsMessage().data)
      })
      const client = await connect()
      for (const n of [1, 2, 3]) {
        client.send({ event: 'm', path: '/x', data: n, id: n })
      }
      await sleep(30)
      expect(client.received).toEqual([])
      auth.open()
      await vi.waitFor(() => {
        expect(client.received).toHaveLength(3)
      })
      client.send({ event: 'm', path: '/x', data: 4, id: 4 })
      await vi.waitFor(() => {
        expect(client.received.map((m) => m.data)).toEqual([1, 2, 3, 4])
      })
    })

    it.each([
      ['messages', () => Array(1001).fill('{"event":"m","path":"/x"}')],
      [
        'bytes',
        () =>
          Array(3).fill(JSON.stringify({ event: 'm', path: '/x', data: 'z'.repeat(400 * 1024) })),
      ],
    ])('closes a client that sends too many %s', async (_, messages) => {
      const auth = gate()
      const handler = vi.fn()
      const onDisconnect = vi.fn()
      const { connect } = await serve(mode, (ws) => {
        ws.onConnect(() => auth.opened)
        ws.onDisconnect(onDisconnect)
        ws.onMessage('m', '/x', handler)
      })
      const client = await connect()
      for (const message of messages()) {
        client.send(message)
      }
      expect((await client.closed).code).toBe(1008)
      auth.open()
      await vi.waitFor(() => {
        expect(onDisconnect).toHaveBeenCalledOnce()
      })
      expect(handler).not.toHaveBeenCalled()
      expect(useWsServer().connections().size).toBe(0)
    })

    it('does not list a client that left, and still runs onDisconnect for it once', async () => {
      const auth = gate()
      const connected: string[] = []
      const disconnected: string[] = []
      const { connect } = await serve(mode, (ws) => {
        ws.onConnect(async () => {
          await auth.opened
          connected.push(useWsConnection().id)
        })
        ws.onDisconnect(() => {
          disconnected.push(useWsConnection().id)
        })
      })
      const client = await connect()
      client.socket.close()
      await client.closed
      await sleep(30)
      expect(disconnected).toEqual([])
      auth.open()
      await vi.waitFor(() => {
        expect(disconnected).toHaveLength(1)
      })
      expect(disconnected).toEqual(connected)
      expect(useWsServer().connections().size).toBe(0)
    })

    it.each(['accepted', 'rejected'])('is closed by close(), then %s', async (outcome) => {
      const auth = gate()
      const settled = vi.fn()
      const onDisconnect = vi.fn()
      const handler = vi.fn()
      const { ws, connect } = await serve(mode, (app) => {
        app.onConnect(async () => {
          await auth.opened
          settled()
          if (outcome === 'rejected') {
            throw new WsError(401, 'no')
          }
        })
        app.onDisconnect(onDisconnect)
        app.onMessage('m', '/x', handler)
      })
      const client = await connect()
      client.send({ event: 'm', path: '/x' })
      await sleep(20)
      ws.close()
      // no answer from onConnect needed: the socket is released, so the HTTP server can stop
      expect(await client.closed).toEqual({ code: 1001, reason: 'Server shutting down' })
      expect(onDisconnect).not.toHaveBeenCalled()
      auth.open()
      await vi.waitFor(() => {
        expect(settled).toHaveBeenCalledOnce()
      })
      await sleep(20)
      expect(onDisconnect).toHaveBeenCalledTimes(outcome === 'accepted' ? 1 : 0)
      expect(handler).not.toHaveBeenCalled()
      expect(useWsServer().connections().size).toBe(0)
    })

    it('does not run onDisconnect for a client that left and was then rejected', async () => {
      const auth = gate()
      const onDisconnect = vi.fn()
      const { connect } = await serve(mode, (ws) => {
        ws.onConnect(async () => {
          await auth.opened
          throw new WsError(401, 'no')
        })
        ws.onDisconnect(onDisconnect)
      })
      const client = await connect()
      client.socket.close()
      await client.closed
      auth.open()
      await sleep(30)
      expect(onDisconnect).not.toHaveBeenCalled()
      expect(useWsServer().connections().size).toBe(0)
    })
  })

  describe('after the server closed the connection', () => {
    it('runs no handler for a client that goes on sending', async () => {
      const handler = vi.fn()
      const { port, connect } = await serve(mode, (ws) => {
        ws.onMessage('kick', '/me', () => {
          useWsConnection().close(4000, 'kicked')
        })
        ws.onMessage('m', '/x', handler)
      })
      const client = await connectStubborn(port)
      client.send({ event: 'kick', path: '/me' })
      client.send({ event: 'm', path: '/x' })
      await client.sawClose(4000)
      client.send({ event: 'm', path: '/x' })
      // a full round trip of another client: the server had its chance to read the message
      const other = await connect()
      other.send({ event: 'nope', path: '/', id: 1 })
      await vi.waitFor(() => {
        expect(other.received).toHaveLength(1)
      })
      await sleep(20)
      expect(handler).not.toHaveBeenCalled()
    })

    it('runs no held message after the one whose handler closed the connection', async () => {
      const auth = gate()
      const handled: unknown[] = []
      const { port } = await serve(mode, (ws) => {
        ws.onConnect(() => auth.opened)
        ws.onMessage('m', '/x', () => {
          const { data } = useWsMessage()
          handled.push(data)
          if (data === 2) {
            useWsConnection().close(4000)
          }
        })
      })
      const client = await connectStubborn(port)
      for (const data of [1, 2, 3]) {
        client.send({ event: 'm', path: '/x', data })
      }
      await sleep(30)
      auth.open()
      await client.sawClose(4000)
      await sleep(20)
      expect(handled).toEqual([1, 2])
    })

    it.each(['sync', 'async'])(
      'does not accept it when onConnect called close() (%s)',
      async (kind) => {
        const auth = gate()
        const handler = vi.fn()
        const connect = vi.fn()
        const listed: number[] = []
        const onDisconnect = vi.fn(() => {
          listed.push(useWsServer().connections().size)
        })
        const { port } = await serve(mode, (ws) => {
          const refuse = () => {
            connect()
            useWsConnection().close(4401, 'unauthorized')
          }
          ws.onConnect(kind === 'sync' ? refuse : () => auth.opened.then(refuse))
          ws.onDisconnect(onDisconnect)
          ws.onMessage('m', '/x', handler)
        })
        const client = await connectStubborn(port)
        client.send({ event: 'm', path: '/x' })
        await sleep(30)
        auth.open()
        await client.sawClose(4401)
        client.send({ event: 'm', path: '/x' })
        await vi.waitFor(() => {
          expect(onDisconnect).toHaveBeenCalledOnce()
        })
        client.socket.destroy()
        await sleep(30)
        expect(connect).toHaveBeenCalledOnce()
        expect(onDisconnect).toHaveBeenCalledOnce()
        expect(listed).toEqual([0])
        expect(handler).not.toHaveBeenCalled()
      },
    )
  })

  describe('close()', () => {
    it('drops clients that do not answer it within 2 seconds', async () => {
      const onDisconnect = vi.fn()
      const outcomes = [
        () => {},
        () => new Promise<void>(() => {}),
        () => Promise.reject(new WsError(401, 'no')),
      ]
      const { ws, port, connect } = await serve(mode, (app) => {
        let calls = 0
        app.onConnect(() => outcomes[calls++]?.())
        app.onDisconnect(onDisconnect)
      })
      const silent = [
        await connectStubborn(port), // accepted
        await connectStubborn(port), // still pending
        await connectStubborn(port), // refused
      ]
      const dropped = silent.map(
        ({ socket }) =>
          new Promise((resolve) => {
            socket.on('close', resolve)
          }),
      )
      await silent[2].sawClose(1008)
      const polite = await connect()

      const start = performance.now()
      ws.close()
      expect((await polite.closed).code).toBe(1001)
      await silent[0].sawClose(1001)
      await silent[1].sawClose(1001)
      expect(silent.map(({ socket }) => socket.destroyed)).toEqual([false, false, false])
      await Promise.all(dropped)
      const took = performance.now() - start
      expect(took).toBeGreaterThan(1900)
      expect(took).toBeLessThan(4000)
      await vi.waitFor(() => {
        expect(onDisconnect).toHaveBeenCalledTimes(2) // the accepted ones
      })
    })

    it('waits for nothing once every client answered', async () => {
      const { ws, connect } = await serve(mode, () => {})
      const clients = [await connect(), await connect()]
      ws.close()
      expect((ws as any).terminateTimer).toBeDefined()
      await Promise.all(clients.map(({ closed }) => closed))
      await vi.waitFor(() => {
        expect((ws as any).terminateTimer).toBeUndefined()
      })
    })
  })

  it('keeps rooms and connections of two adapters apart', async () => {
    const left = vi.fn()
    const { connect } = await serve(mode, (ws) => {
      ws.onMessage('join', '/r', () => {
        const { join } = useWsRooms()
        join('/r')
        const { connections, roomConnections } = useWsServer()
        return {
          rooms: useWsRooms().rooms(),
          all: connections().size,
          room: roomConnections('/r').size,
        }
      })
      ws.onMessage('all', '/', () => {
        useWsServer().broadcast('news', '/', 1)
      })
      ws.onMessage('count', '/', () => useWsServer().roomConnections('/r').size)
      ws.onDisconnect(left)
    })
    const other = createWsApp(new Wooks({ logger: makeLogger() }), { logger: makeLogger() })
    cleanups.push(() => {
      other.close()
    })

    const client = await connect()
    client.send({ event: 'join', path: '/r', id: 1 })
    client.send({ event: 'all', path: '/' })
    await vi.waitFor(() => {
      expect(client.received).toEqual([
        { id: 1, data: { rooms: ['/r'], all: 1, room: 1 } },
        { event: 'news', path: '/', data: 1 },
      ])
    })
    // outside a WS handler it is the adapter constructed last
    expect(useWsServer().connections().size).toBe(0)
    expect(useWsServer().roomConnections('/r').size).toBe(0)

    client.socket.close()
    await vi.waitFor(() => {
      expect(left).toHaveBeenCalledOnce()
    })
    const next = await connect()
    next.send({ event: 'count', path: '/', id: 1 })
    await vi.waitFor(() => {
      expect(next.received).toEqual([{ id: 1, data: 0 }])
    })
  })

  describe('rejected connections', () => {
    it.each([
      ['sync', () => new WsError(401, 'no')],
      ['async', () => Promise.reject(new WsError(401, 'no'))],
    ])('survives a bad frame sent with the handshake (%s reject)', async (_, reject) => {
      const { port, logger, connect } = await serve(mode, (ws) => {
        let calls = 0
        ws.onConnect(() => {
          if (calls++ > 0) {
            return
          }
          const result = reject()
          if (result instanceof Error) {
            throw result
          }
          return result
        })
      })
      const raw = net.connect(port, '127.0.0.1')
      raw.on('error', () => {})
      raw.resume()
      const ended = new Promise((resolve) => {
        raw.on('close', resolve)
      })
      cleanups.push(() => raw.destroy())
      raw.write(Buffer.concat([Buffer.from(UPGRADE), BAD_FRAME]))
      await vi.waitFor(() => {
        expect(logger.debug).toHaveBeenCalledWith(
          expect.stringContaining('WS error'),
          expect.objectContaining({ code: 'WS_ERR_UNEXPECTED_RSV_2_3' }),
        )
      })
      expect(logger.error).not.toHaveBeenCalled()
      raw.end()
      await ended
      // the server is still up
      expect((await connect()).socket.readyState).toBe(WebSocket.OPEN)
    })

    it('hides and logs the text of an unexpected error in onConnect', async () => {
      const secret = new Error('no such table: users')
      const { connect, logger } = await serve(mode, (ws) => {
        ws.onConnect(() => Promise.reject(secret))
      })
      expect(await (await connect()).closed).toEqual({ code: 1011, reason: 'Internal Error' })
      expect(logger.error).toHaveBeenCalledWith('Uncaught WS handler error:', secret)
    })

    it.each(['sync', 'async'])('cuts a long close reason at a character (%s)', async (kind) => {
      const { connect } = await serve(mode, (ws) => {
        ws.onConnect(() => {
          const error = new WsError(409, `x${'я'.repeat(100)}`)
          if (kind === 'async') {
            return Promise.reject(error)
          }
          throw error
        })
      })
      const { code, reason } = await (await connect()).closed
      expect(code).toBe(1011)
      expect(reason).toBe(`x${'я'.repeat(61)}`)
      expect(Buffer.byteLength(reason)).toBe(123)
    })

    it('ignores messages sent before and after the reject', async () => {
      const auth = gate()
      const handler = vi.fn()
      const { connect } = await serve(mode, (ws) => {
        ws.onConnect(async () => {
          await auth.opened
          throw new WsError(403, 'no')
        })
        ws.onMessage('m', '/x', handler)
      })
      const client = await connect()
      client.send({ event: 'm', path: '/x' })
      await sleep(20)
      auth.open()
      client.send({ event: 'm', path: '/x' })
      expect(await client.closed).toEqual({ code: 1008, reason: 'no' })
      expect(handler).not.toHaveBeenCalled()
      expect(useWsServer().connections().size).toBe(0)
    })
  })

  describe('useWsConnection()', () => {
    it('sends from onConnect, and from onMessage after onConnect used it', async () => {
      const { connect } = await serve(mode, (ws) => {
        ws.onConnect(() => {
          const { id, send } = useWsConnection()
          send('hello', '/', id)
        })
        ws.onMessage('m', '/x', () => {
          const { id, send } = useWsConnection()
          send('push', '/x', id)
        })
      })
      const client = await connect()
      client.send({ event: 'm', path: '/x' })
      await vi.waitFor(() => {
        expect(client.received.map((m) => m.event)).toEqual(['hello', 'push'])
      })
      expect(client.received[0].data).toBe(client.received[1].data)
    })

    it('gives the same connection context in every handler', async () => {
      const seen: unknown[] = []
      const see = () => {
        seen.push(currentConnection(), useWsConnection().context)
      }
      const { connect } = await serve(mode, (ws) => {
        ws.onConnect(see)
        ws.onMessage('m', '/x', see)
        ws.onDisconnect(see)
      })
      const client = await connect()
      client.send({ event: 'm', path: '/x' })
      await vi.waitFor(() => {
        expect(seen).toHaveLength(4)
      })
      const [connection] = useWsServer().connections().values()
      client.socket.close()
      await vi.waitFor(() => {
        expect(seen).toHaveLength(6)
      })
      expect(seen.every((ctx) => ctx === connection.ctx)).toBe(true)
    })
  })

  it('logs a socket error the client did not cause as an error', async () => {
    const { logger, connect } = await serve(mode, () => {})
    const client = await connect()
    await vi.waitFor(() => {
      expect(useWsServer().connections().size).toBe(1)
    })
    const [connection] = useWsServer().connections().values()
    const error = Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })
    ;(connection.ws as unknown as WebSocket).emit('error', error)
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('WS error'), error)
    client.socket.close()
  })

  it('does not add a connection that already left to a room', async () => {
    const left = gate()
    const joined = vi.fn()
    const { connect } = await serve(mode, (ws) => {
      ws.onMessage('subscribe', '/r', async () => {
        const { join, rooms } = useWsRooms()
        await left.opened
        join()
        joined(rooms())
      })
      ws.onDisconnect(() => {
        setTimeout(left.open, 5)
      })
    })
    const client = await connect()
    client.send({ event: 'subscribe', path: '/r' })
    await sleep(20)
    client.socket.close()
    await vi.waitFor(() => {
      expect(joined).toHaveBeenCalledWith([])
    })
    expect(useWsServer().roomConnections('/r').size).toBe(0)
  })

  it('closes the connection with 1009 on a message above maxMessageSize', async () => {
    const handler = vi.fn(() => 'ok')
    const { connect } = await serve(
      mode,
      (ws) => {
        ws.onMessage('m', '/x', handler)
      },
      { maxMessageSize: 100 },
    )
    const client = await connect()
    client.send(frame(100))
    await vi.waitFor(() => {
      expect(client.received).toEqual([{ id: 1, data: 'ok' }])
    })
    client.send(frame(101))
    expect((await client.closed).code).toBe(1009)
    expect(handler).toHaveBeenCalledOnce()
  })
})
