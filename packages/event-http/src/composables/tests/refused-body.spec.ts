import http from 'http'
import net from 'net'
import { brotliCompressSync, gzipSync } from 'zlib'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { Wooks } from 'wooks'

import { listenLocal } from '../../../../../test-utils/raw-http'
import { createHttpApp } from '../../http-adapter'
import { useRequest } from '../request'

/*
 * Bodies `rawBody()` refuses, over a real socket and through the in-process fetch(): the same
 * status on both, and over a socket the answer reaches the client.
 */

const app = createHttpApp(
  { requestLimits: { maxInflated: 1000, maxCompressed: 500, readTimeoutMs: 100 } },
  new Wooks(),
)
app.post('/b', async () => ({ body: (await useRequest().rawBody()).toString() }))
app.post('/raw', async () => {
  let body = ''
  for await (const chunk of useRequest().raw) {
    body += String(chunk)
  }
  return { body }
})

// refuses the body, but answers only after the client has sent it all
app.post('/slow', async () => {
  await useRequest()
    .rawBody()
    .catch(() => undefined)
  await new Promise((resolve) => setTimeout(resolve, 150))
  return 'done'
})

let port: number
beforeAll(async () => {
  port = await listenLocal(app)
})
afterAll(() => app.close())

const text = 'x'.repeat(300)
const deliver: Record<string, (body: Buffer, encoding?: string) => Promise<[number, string]>> = {
  socket: async (body, encoding) => {
    const res = await fetch(`http://127.0.0.1:${port}/b`, {
      method: 'POST',
      body: new Uint8Array(body),
      headers: encoding ? { 'content-encoding': encoding } : {},
    })
    return [res.status, ((await res.json()) as { body: string }).body]
  },
  'in-process fetch': async (body, encoding) => {
    const res = await app.request('/b', {
      method: 'POST',
      body: new Uint8Array(body),
      headers: encoding ? { 'content-encoding': encoding } : {},
    })
    return [res!.status, ((await res!.json()) as { body: string }).body]
  },
}

describe.each(Object.keys(deliver))('over %s', (via) => {
  const send = deliver[via]

  it('reads plain and compressed bodies', async () => {
    expect(await send(Buffer.from(text))).toEqual([201, text])
    expect(await send(gzipSync(text), 'gzip')).toEqual([201, text])
    expect(await send(brotliCompressSync(gzipSync(text)), 'gzip, br')).toEqual([201, text])
  })

  it('answers 413 past the limits', async () => {
    expect((await send(Buffer.alloc(1001, 'x')))[0]).toBe(413)
    expect((await send(gzipSync(Buffer.alloc(5000, 'x')), 'gzip'))[0]).toBe(413)
    expect((await send(Buffer.alloc(501, 'x'), 'gzip'))[0]).toBe(413)
  })

  it('answers 400 for a body that does not decompress', async () => {
    expect((await send(Buffer.from('not gzip at all'), 'gzip'))[0]).toBe(400)
    expect((await send(gzipSync(text).subarray(0, 15), 'gzip'))[0]).toBe(400)
  })

  it('answers 415 for more than two codings', async () => {
    expect((await send(Buffer.from('x'), 'gzip, br, gzip'))[0]).toBe(415)
  })
})

it('gives an in-process handler the request body as a stream, and an empty one without a body', async () => {
  const res = await app.request('/raw', { method: 'POST', body: 'hello' })
  expect(await res!.json()).toEqual({ body: 'hello' })
  const empty = await app.request('/b', { method: 'POST' })
  expect(await empty!.json()).toEqual({ body: '' })
})

describe('a client still sending gets the answer', () => {
  const big = Buffer.alloc(10_000_000, 'x')
  const post = (keepAlive: boolean, headers: http.OutgoingHttpHeaders) =>
    new Promise<number>((resolve, reject) => {
      const agent = new http.Agent({ keepAlive })
      const req = http.request({ port, path: '/b', method: 'POST', agent, headers }, (res) => {
        res.resume()
        res.on('end', () => {
          agent.destroy()
          resolve(res.statusCode!)
        })
      })
      req.on('error', reject)
      req.end(big)
    })

  it.each([
    ['chunked, keep-alive', true, {}],
    ['chunked, close', false, {}],
    ['Content-Length, keep-alive', true, { 'content-length': big.length }],
    ['Content-Length, close', false, { 'content-length': big.length }],
  ])('413: %s', async (_name, keepAlive, headers) => {
    for (let i = 0; i < 5; i++) {
      expect(await post(keepAlive, headers)).toBe(413)
    }
  })
})

describe('a client that asked to close', () => {
  const keepAliveTimeout = () => app.getServer()!.keepAliveTimeout
  let before: number
  beforeAll(() => {
    before = keepAliveTimeout()
    // idle connections are never closed by the server
    app.getServer()!.keepAliveTimeout = 0
  })
  afterAll(() => {
    app.getServer()!.keepAliveTimeout = before
  })

  it.each([
    ['1.1', 'Connection: close\r\n', '/b', 413],
    ['1.0', '', '/b', 413],
    ['1.1', 'Connection: close\r\n', '/slow', 201],
  ])(
    'HTTP/%s %j %s: is closed once the request has ended',
    async (version, header, path, status) => {
      const { answer, ms } = await new Promise<{ answer: string; ms: number }>((resolve) => {
        const started = Date.now()
        let text = ''
        const socket = net.connect(port, '127.0.0.1')
        socket.on('data', (chunk) => (text += chunk.toString()))
        socket.on('close', () => resolve({ answer: text, ms: Date.now() - started }))
        socket.write(
          `POST ${path} HTTP/${version}\r\nHost: x\r\n${header}Content-Length: 2000\r\n\r\n`,
        )
        setTimeout(() => socket.write('x'.repeat(2000)), 60)
      })
      expect(Number(answer.split(' ')[1])).toBe(status)
      expect(ms).toBeLessThan(3000)
    },
  )
})

it.each<[string, (socket: net.Socket) => void]>([
  ['leaves', (socket) => socket.destroy()],
  ['finishes', (socket) => socket.write('x'.repeat(2000))],
])('stops waiting for a refused client that %s', async (_name, act) => {
  const set = vi.spyOn(globalThis, 'setTimeout')
  const clear = vi.spyOn(globalThis, 'clearTimeout')
  try {
    const socket = net.connect(port, '127.0.0.1')
    socket.write('POST /b HTTP/1.1\r\nHost: x\r\nContent-Length: 2000\r\n\r\n')
    await new Promise((resolve) => {
      socket.once('data', resolve)
    })
    act(socket)
    await vi.waitFor(() => {
      const i = set.mock.calls.findIndex(([, ms]) => ms === 5000)
      expect(i).toBeGreaterThanOrEqual(0)
      expect(clear).toHaveBeenCalledWith(set.mock.results[i].value)
    })
    socket.destroy()
  } finally {
    set.mockRestore()
    clear.mockRestore()
  }
})

describe('a client that never finishes', () => {
  /** Sends `head`, then `more` forever; resolves with the status and how long the socket lived. */
  const hold = (head: string, more?: string) =>
    new Promise<{ status: number; ms: number }>((resolve) => {
      const started = Date.now()
      const socket = net.connect(port, '127.0.0.1')
      let answer = ''
      const timer = more ? setInterval(() => socket.write(more), 10) : undefined
      socket.on('data', (chunk) => (answer += chunk.toString()))
      socket.on('error', () => {})
      socket.on('close', () => {
        resolve({ status: Number(answer.split(' ')[1]), ms: Date.now() - started })
      })
      socket.on('close', () => clearInterval(timer))
      socket.write(`POST /b HTTP/1.1\r\nHost: x\r\n${head}\r\n\r\n`)
    })

  it('is answered, then disconnected', async () => {
    const [stalled, endless, announced] = await Promise.all([
      hold('Content-Length: 50'),
      hold('Transfer-Encoding: chunked', `800\r\n${'x'.repeat(2048)}\r\n`),
      hold('Content-Length: 5000000'),
    ])
    expect(stalled.status).toBe(408)
    expect(endless.status).toBe(413)
    expect(announced.status).toBe(413)
    for (const { ms } of [stalled, endless, announced]) {
      expect(ms).toBeGreaterThan(4000)
      expect(ms).toBeLessThan(12_000)
    }
  }, 20_000)
})
