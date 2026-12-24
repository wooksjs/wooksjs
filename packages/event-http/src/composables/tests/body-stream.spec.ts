import http from 'http'
import net from 'net'
import { Readable } from 'stream'
import { gzipSync } from 'zlib'

import { EventContext, run } from '@wooksjs/event-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Wooks } from 'wooks'

import { listenLocal } from '../../../../../test-utils/raw-http'
import { createHttpApp } from '../../http-adapter'
import { httpKind } from '../../http-kind'
import { seedRawBody, useRequest } from '../request'

/*
 * `bodyStream()` over a real socket and through the in-process fetch(): the same bytes and the same
 * refusals as `rawBody()`, without holding the body in memory, and the client always gets the answer.
 */

const app = createHttpApp({ requestLimits: { maxInflated: 1000, readTimeoutMs: 100 } }, new Wooks())
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const count = async (stream: Readable) => {
  let bytes = 0
  for await (const chunk of stream) {
    bytes += (chunk as Buffer).length
  }
  return bytes
}

app.post('/default', () => count(useRequest().bodyStream()))
app.post('/big', () => count(useRequest().bodyStream({ maxSize: 50_000_000 })))
app.post('/text', async () => {
  const chunks: Buffer[] = []
  for await (const chunk of useRequest().bodyStream()) {
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString()
})
app.post('/slow-reader', async () => {
  let bytes = 0
  let reads = 0
  for await (const chunk of useRequest().bodyStream({ maxSize: 50_000_000 })) {
    bytes += (chunk as Buffer).length
    if (reads++ < 2) {
      await sleep(150) // longer than the read timeout
    }
  }
  return bytes
})
app.post('/no-timeout', () => count(useRequest().bodyStream({ readTimeoutMs: Infinity })))
app.post('/no-timeout-raw', async () => {
  useRequest().setReadTimeoutMs(Infinity)
  const { length } = await useRequest().rawBody()
  return length
})
app.post('/first-chunk', async () => {
  for await (const chunk of useRequest().bodyStream({ maxSize: 50_000_000 })) {
    return (chunk as Buffer).length > 0
  }
})
app.post('/never-read', () => {
  useRequest().bodyStream({ maxSize: 50_000_000 })
  return 'ignored'
})
app.post('/half-read', async () => {
  // reads a chunk and forgets the stream without closing it
  const stream = useRequest().bodyStream({ maxSize: 50_000_000 })
  await new Promise((resolve) => stream.once('readable', resolve))
  stream.read(1)
  return 'half'
})
app.post('/twice', async () => {
  const { bodyStream, rawBody } = useRequest()
  bodyStream()
  const again = await rawBody().catch((error: Error) => error.message)
  try {
    bodyStream()
  } catch (error) {
    return [again, (error as Error).message]
  }
})
app.post('/after-raw', async () => {
  const { bodyStream, rawBody } = useRequest()
  await rawBody()
  return [await count(bodyStream()), await count(bodyStream())]
})
let late: { opened: () => void; outcome: Promise<unknown> } | undefined
let settle: (value: unknown) => void
app.post('/late', async () => {
  // opens the stream, then is busy while the client leaves
  const stream = useRequest().bodyStream({ maxSize: 50_000_000 })
  late!.opened()
  await sleep(100)
  await count(stream).then(settle, settle)
})
app.get('/alive', () => 'yes')

let port: number
beforeAll(async () => {
  port = await listenLocal(app)
})
afterAll(() => app.close())

const MB = 1_000_000
const text = 'x'.repeat(300)
type TSend = (path: string, body: Buffer, encoding?: string) => Promise<[number, string]>
const init = (body: Buffer, encoding?: string) => ({
  method: 'POST',
  body: new Uint8Array(body),
  headers: encoding ? { 'content-encoding': encoding } : undefined,
})
const deliver: Record<string, TSend> = {
  socket: async (path, body, encoding) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, init(body, encoding))
    return [res.status, await res.text()]
  },
  'in-process fetch': async (path, body, encoding) => {
    const res = await app.request(path, init(body, encoding))
    return [res!.status, await res!.text()]
  },
}

describe.each(Object.keys(deliver))('over %s', (via) => {
  const send = deliver[via]

  it('streams plain and compressed bodies', async () => {
    expect(await send('/text', Buffer.from(text))).toEqual([201, text])
    expect(await send('/text', gzipSync(text), 'gzip')).toEqual([201, text])
    expect(await send('/text', gzipSync(gzipSync(text)), 'gzip, gzip')).toEqual([201, text])
    expect((await send('/default', Buffer.alloc(0)))[1]).toBe('0')
  })

  it('takes more than the app limit with a `maxSize` of its own', async () => {
    expect((await send('/default', Buffer.alloc(1001)))[0]).toBe(413)
    expect(await send('/big', Buffer.alloc(20 * MB))).toEqual([201, String(20 * MB)])
    const zipped = gzipSync(Buffer.alloc(20 * MB))
    expect(await send('/big', zipped, 'gzip')).toEqual([201, String(20 * MB)])
  })

  it('refuses what decompresses past the limit, does not decompress or has an unknown coding', async () => {
    expect((await send('/default', gzipSync(Buffer.alloc(5000)), 'gzip'))[0]).toBe(413)
    expect((await send('/default', Buffer.from('not gzip'), 'gzip'))[0]).toBe(400)
    expect((await send('/default', Buffer.from('x'), 'zstd'))[0]).toBe(415)
  })

  it('is read once; after rawBody() it streams the bytes in memory', async () => {
    const [, twice] = await send('/twice', Buffer.from(text))
    const message = 'The request body was already handed out as a stream'
    expect(JSON.parse(twice)).toEqual([message, message])
    expect(JSON.parse((await send('/after-raw', Buffer.from(text)))[1])).toEqual([300, 300])
  })
})

it('streams a seeded body', async () => {
  const ctx = new EventContext({ logger: console as never })
  ctx.set(httpKind.keys.req, new http.IncomingMessage(new net.Socket()))
  seedRawBody(ctx, 'seeded')
  expect(await run(ctx, () => count(useRequest().bodyStream()))).toBe(6)
})

it('streams the body seeded in a child after the parent streamed its own', async () => {
  const ctx = new EventContext({ logger: console as never })
  const req = new http.IncomingMessage(new net.Socket())
  req.push(null)
  ctx.set(httpKind.keys.req, req)
  ctx.set(httpKind.keys.response, undefined as never)
  await run(ctx, () => count(useRequest().bodyStream()))
  const child = new EventContext({ logger: console as never, parent: ctx })
  seedRawBody(child, 'seeded')
  expect(await run(child, () => count(useRequest().bodyStream()))).toBe(6)
  expect(() => run(ctx, () => useRequest().bodyStream())).toThrow('already handed out')
})

/** One request on `agent` sending `body` at once with a Content-Length, or in chunks without. */
const post = (agent: http.Agent, path: string, body: Buffer, chunked = true) =>
  new Promise<{ status: number; text: string }>((resolve, reject) => {
    const req = http.request({ port, path, method: 'POST', agent }, (res) => {
      let answer = ''
      res.on('data', (chunk) => (answer += String(chunk)))
      res.on('end', () => resolve({ status: res.statusCode!, text: answer }))
    })
    req.on('error', reject)
    if (chunked) {
      const parts = Array.from({ length: Math.ceil(body.length / 65_536) }, (_, i) =>
        body.subarray(i * 65_536, (i + 1) * 65_536),
      )
      Readable.from(parts).pipe(req)
    } else {
      req.end(body)
    }
  })

it('answers `Connection: close` when the client asked for it and all was read', async () => {
  const res = await new Promise<http.IncomingMessage>((resolve, reject) => {
    const headers = { connection: 'close' }
    const req = http.request({ port, path: '/default', method: 'POST', headers }, resolve)
    req.on('error', reject)
    req.end('x'.repeat(500))
  })
  res.resume()
  expect([res.statusCode, res.headers.connection]).toEqual([201, 'close'])
})

describe('a client still sending', () => {
  const big = Buffer.alloc(10 * MB, 'x')

  it.each([
    ['/default', 413],
    ['/first-chunk', 201],
    ['/never-read', 201],
    ['/half-read', 201],
  ])('gets the answer of %s, and its connection serves the next request', async (path, status) => {
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 })
    try {
      for (const chunked of [true, false, true]) {
        expect((await post(agent, path, big, chunked)).status).toBe(status)
      }
      expect(await post(agent, '/big', big)).toEqual({ status: 201, text: String(big.length) })
    } finally {
      agent.destroy()
    }
  })

  it('is not held to the read timeout while the handler is slow', async () => {
    const agent = new http.Agent()
    expect((await post(agent, '/slow-reader', big)).text).toBe(String(big.length))
  })
})

describe('a client that stops', () => {
  const open = (path: string, headers = '') => {
    const socket = net.connect(port, '127.0.0.1')
    socket.on('error', () => undefined)
    socket.write(`POST ${path} HTTP/1.1\r\nHost: x\r\n${headers}Content-Length: 1000\r\n\r\nabc`)
    return socket
  }

  it.each(['/no-timeout', '/no-timeout-raw'])(
    'may take its time with an infinite timeout on %s',
    async (path) => {
      const socket = open(path)
      const answer = new Promise<string>((resolve) =>
        socket.once('data', (d) => resolve(String(d))),
      )
      await sleep(150)
      socket.write('x'.repeat(997))
      expect(await answer).toMatch(/^HTTP\/1\.1 201[^]*1000$/)
      socket.destroy()
    },
  )

  it('sending is answered 408 after the read timeout', async () => {
    const socket = open('/big')
    const answer = await new Promise<string>((resolve) =>
      socket.once('data', (d) => resolve(String(d))),
    )
    expect(answer).toMatch(/^HTTP\/1\.1 408/)
    socket.destroy()
  })

  it.each([
    ['plain', ''],
    ['compressed', 'Content-Encoding: gzip\r\n'],
  ])('and leaves before the handler reads fails a %s read, not the process', async (_, headers) => {
    const outcome = new Promise((resolve) => (settle = resolve))
    await new Promise<void>((resolve) => {
      late = { opened: resolve, outcome }
      const socket = open('/late', headers)
      void late.outcome
      setTimeout(() => socket.destroy(), 30)
    })
    expect(await outcome).toMatchObject({ body: { statusCode: 408 } })
    expect(await (await fetch(`http://127.0.0.1:${port}/alive`)).text()).toBe('yes')
  })
})
