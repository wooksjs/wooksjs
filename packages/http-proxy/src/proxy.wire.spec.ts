import type { TWooksHttpOptions } from '@wooksjs/event-http'
import { createHttpApp, useRequest, useResponse } from '@wooksjs/event-http'
import http from 'http'
import type { AddressInfo } from 'net'
import { Readable } from 'stream'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { gzipSync } from 'zlib'

import { headerValues, listenLocal, rawRequest } from '../../../test-utils/raw-http'
import { useProxy } from './proxy'
import type { TWooksProxyOptions } from './types'

/* The proxy between a real client and a real upstream. */

interface TSeen {
  method?: string
  headers: http.IncomingHttpHeaders
  body: string
}
let seen: TSeen | undefined
let upstreamAborted: PromiseWithResolvers<void>
let upstreamReached: PromiseWithResolvers<void>
let lateReceived: PromiseWithResolvers<void>
let lateError: PromiseWithResolvers<unknown>

const upstreamCookies = [
  'a=; Path=/old; Max-Age=0',
  'a=1; Path=/',
  'b={"x":1, "y":2}',
  'c=3; Expires=Thu, 1 Jan 2099 00:00:00 GMT',
]
const text = '{"hello":"world"}'.repeat(20)
const listen = (server: http.Server) =>
  new Promise<number>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port))
  })

const internal = http.createServer((_req, res) => res.end('INTERNAL DATA'))
let internalPort: number
const upstream = http.createServer((req, res) => {
  if (req.url === '/slow' || req.url === '/slow-body') {
    if (req.url === '/slow-body') {
      res.writeHead(200, { 'content-type': 'text/plain' })
      res.write('first')
    }
    res.on('close', () => upstreamAborted.resolve())
    upstreamReached.resolve()
    return
  }
  if (req.url === '/refuse') {
    res.writeHead(401)
    res.end('denied')
    return
  }
  let body = ''
  req.on('data', (chunk) => (body += String(chunk)))
  req.on('end', () => {
    seen = { method: req.method, headers: req.headers, body }
    if (req.url === '/redirect') {
      res.writeHead(302, {
        location: `http://localhost:${internalPort}/internal`,
        'x-internal': '1',
      })
      res.end()
    } else if (req.url === '/login') {
      res.writeHead(302, { location: '/home', 'set-cookie': 'sid=1; Path=/' })
      res.end()
    } else if (req.url === '/gzip') {
      const zipped = gzipSync(text)
      res.writeHead(200, {
        'content-type': 'application/json',
        'content-encoding': 'gzip',
        'content-length': zipped.length,
      })
      res.end(zipped)
    } else {
      res.writeHead(200, {
        'content-type': 'text/plain',
        'content-length': 2,
        'x-internal': 'secret',
        'x-public': '1',
        'keep-alive': 'timeout=99',
        'x-hop': '1',
        connection: 'keep-alive, X-Hop',
        'set-cookie': upstreamCookies,
      })
      res.end('ok')
    }
  })
})

let port: number
let options: TWooksProxyOptions | undefined
const errorLog = vi.fn()
const logger = { info() {}, warn() {}, debug() {}, log() {}, trace() {}, error: errorLog }
const app = createHttpApp({ logger } as unknown as TWooksHttpOptions)

beforeAll(async () => {
  internalPort = await listen(internal)
  const base = `http://127.0.0.1:${await listen(upstream)}`
  app.get('/restream/*', async () => {
    const response = await useProxy()(base + useRequest().url!.replace('/restream', ''), options)
    return Readable.fromWeb(response.body as never)
  })
  app.post('/read-before', async () => {
    await useRequest().rawBody()
    return useProxy()(`${base}/echo`)
  })
  app.get('/next', () => 'next')
  app.get('/clone', async () => (await useProxy()(`${base}/echo`, options)).clone())
  app.post('/late', async () => {
    const gone = Promise.withResolvers<void>()
    useResponse().onClose(() => gone.resolve())
    lateReceived.resolve()
    await gone.promise
    try {
      return await useProxy()(`${base}/echo`)
    } catch (error) {
      lateError.resolve(error)
      throw error
    }
  })
  app.post('/unreachable', () => useProxy()('http://127.0.0.1:1/'))
  app.all('/*', () => useProxy()(base + useRequest().url!, options))
  port = await listenLocal(app)
})
afterAll(async () => {
  await app.close()
  for (const server of [internal, upstream]) {
    server.closeAllConnections()
    server.close()
  }
})
beforeEach(() => {
  options = undefined
  seen = undefined
  upstreamAborted = Promise.withResolvers()
  upstreamReached = Promise.withResolvers()
  lateReceived = Promise.withResolvers()
  lateError = Promise.withResolvers()
  errorLog.mockClear()
})

describe('request cookies', () => {
  it.each<[string, TWooksProxyOptions['reqCookies'], string, string | undefined]>([
    ['allow, first', { allow: ['theme'] }, 'theme=dark; session=SECRET; x=1', 'theme=dark'],
    ['allow, last', { allow: ['theme'] }, 'session=SECRET; theme=dark', 'theme=dark'],
    ['allow, no space', { allow: ['theme'] }, 'session=SECRET;theme=dark', 'theme=dark'],
    ['block', { block: ['session'] }, 'theme=dark; session=SECRET', 'theme=dark'],
    ['nothing left', { allow: ['theme'] }, 'session=SECRET', undefined],
    ['all, "=" and "," in a value', {}, 'a=x=y; b=1, 2', 'a=x=y; b=1, 2'],
    ['the first of a repeated name', {}, 'a=1; a=2', 'a=1'],
    ['none by default', undefined, 'a=1', undefined],
  ])('%s', async (_name, reqCookies, cookie, expected) => {
    options = { reqCookies }
    await rawRequest(port, 'GET', '/echo', { cookie })
    expect(seen!.headers.cookie).toBe(expected)
  })
})

describe('redirects', () => {
  it('passes a redirect through instead of following it past allowedHosts', async () => {
    options = { allowedHosts: ['127.0.0.1'] }
    const res = await rawRequest(port, 'GET', '/redirect')
    expect(res.status).toBe(302)
    expect(headerValues(res, 'location')).toEqual([`http://localhost:${internalPort}/internal`])
    expect(headerValues(res, 'x-internal')).toEqual([])
    expect(res.body.toString()).not.toContain('INTERNAL')
  })

  it('passes the cookie of a login redirect, and lets location be rewritten or blocked', async () => {
    options = { resCookies: { allow: '*' }, resHeaders: { overwrite: { location: '/app/home' } } }
    const res = await rawRequest(port, 'GET', '/login')
    expect(res.status).toBe(302)
    expect(headerValues(res, 'location')).toEqual(['/app/home'])
    expect(headerValues(res, 'set-cookie')).toEqual(['sid=1; Path=/'])

    options = { resHeaders: { block: ['location'] } }
    expect(headerValues(await rawRequest(port, 'GET', '/login'), 'location')).toEqual([])
  })
})

describe('requests with a body', () => {
  const post = (body: BodyInit, headers: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${port}/echo`, {
      method: 'POST',
      body,
      headers,
      duplex: 'half',
    } as RequestInit)

  it.each([
    ['with a length', () => 'hello'],
    ['chunked', () => new Blob(['hel', 'lo']).stream()],
  ])('forwards a body %s', async (_name, body) => {
    options = { reqHeaders: { allow: '*' } }
    const res = await post(body(), { 'content-type': 'text/custom' })
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('ok')
    expect(seen).toMatchObject({ method: 'POST', body: 'hello' })
    expect(seen!.headers['content-type']).toBe('text/custom')
  })

  it('forwards the body of an in-process fetch()', async () => {
    const res = await app.request('/echo', { method: 'POST', body: 'hello' })
    expect(res!.status).toBe(200)
    expect(seen).toMatchObject({ method: 'POST', body: 'hello' })
  })

  it('does not forward the headers of the client connection', async () => {
    options = { reqHeaders: { allow: '*' } }
    const res = await rawRequest(port, 'GET', '/echo', {
      'keep-alive': 'timeout=5',
      te: 'trailers',
      'proxy-authorization': 'Basic x',
      Connection: 'close, X-Secret',
      'x-secret': '1',
      'x-own': '1',
    })
    expect(res.status).toBe(200)
    expect(seen!.headers).toMatchObject({ 'x-own': '1' })
    for (const name of ['keep-alive', 'te', 'proxy-authorization', 'x-secret']) {
      expect(seen!.headers).not.toHaveProperty(name)
    }
  })
})

describe('an upload the upstream does not read', () => {
  it.each([
    ['/refuse', 401],
    ['/unreachable', 500],
  ])('%s: the client gets the answer and can go on', async (path, status) => {
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 })
    const send = (method: string, url: string, body?: Buffer) =>
      new Promise<number>((resolve, reject) => {
        const headers = body ? { 'content-length': body.length } : {}
        const req = http.request({ port, agent, method, path: url, headers }, (res) => {
          res.resume()
          res.on('end', () => resolve(res.statusCode!))
        })
        req.on('error', reject)
        req.end(body)
      })
    const started = Date.now()
    try {
      const answers = [send('POST', path, Buffer.alloc(8_000_000, 'x')), send('GET', '/next')]
      expect(await Promise.all(answers)).toEqual([status, 200])
      expect(Date.now() - started).toBeLessThan(4000)
    } finally {
      agent.destroy()
    }
  })

  it('refuses to proxy a body that was already read', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/read-before`, { method: 'POST', body: 'x' })
    expect(res.status).toBe(500)
    expect(seen).toBeUndefined()
  })
})

describe('response headers and cookies', () => {
  it('sends only what describes the body by default', async () => {
    const res = await rawRequest(port, 'GET', '/echo')
    expect(res.body.toString()).toBe('ok')
    expect(headerValues(res, 'content-type')).toEqual(['text/plain'])
    expect(headerValues(res, 'content-length')).toEqual(['2'])
    for (const name of ['x-internal', 'x-public', 'set-cookie']) {
      expect(headerValues(res, name)).toEqual([])
    }
  })

  it('sends no more of a clone', async () => {
    const res = await rawRequest(port, 'GET', '/clone')
    expect(res.body.toString()).toBe('ok')
    expect(headerValues(res, 'content-type')).toEqual(['text/plain'])
    for (const name of ['x-internal', 'x-public', 'set-cookie']) {
      expect(headerValues(res, name)).toEqual([])
    }
  })

  it('applies the controls to a returned response', async () => {
    options = { resHeaders: { block: ['x-internal'] }, resCookies: { block: '*' } }
    const res = await rawRequest(port, 'GET', '/echo')
    expect(headerValues(res, 'x-public')).toEqual(['1'])
    expect(headerValues(res, 'x-internal')).toEqual([])
    expect(headerValues(res, 'x-hop')).toEqual([])
    expect(headerValues(res, 'set-cookie')).toEqual([])
    expect(headerValues(res, 'keep-alive')).not.toContain('timeout=99')
  })

  it('sends every allowed cookie once, as the upstream set it', async () => {
    options = { resCookies: { allow: '*' } }
    const res = await rawRequest(port, 'GET', '/echo')
    expect(headerValues(res, 'set-cookie')).toEqual(upstreamCookies)
  })

  it.each([undefined, { allow: '*' } as const])(
    'sends a decoded body without its old length (resHeaders: %o)',
    async (resHeaders) => {
      options = { resHeaders }
      const res = await rawRequest(port, 'GET', '/gzip')
      expect(res.body.toString()).toBe(text)
      expect(headerValues(res, 'content-encoding')).toEqual([])
      expect(headerValues(res, 'content-length')).toEqual([])
      expect(headerValues(res, 'content-type')).toEqual(['application/json'])
    },
  )
})

it('re-streams a decoded body without the length of the compressed one', async () => {
  options = { resHeaders: { allow: '*' } }
  const res = await rawRequest(port, 'GET', '/restream/gzip')
  expect(res.body.toString()).toBe(text)
  expect(headerValues(res, 'content-length')).toEqual([])
})

describe('client abort', () => {
  it('before the upload is proxied is not logged as an error of the handler', async () => {
    const req = http.request({ port, path: '/late', method: 'POST', agent: false })
    req.on('error', () => {})
    req.write('partial')
    await lateReceived.promise
    req.destroy()
    expect(await lateError.promise).toMatchObject({ code: 408 })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(errorLog).not.toHaveBeenCalled()
    expect(seen).toBeUndefined()
  })

  it.each([
    ['before the upstream answers', '/slow', 'GET'],
    ['during the upstream body', '/slow-body', 'GET'],
    ['while uploading', '/slow', 'POST'],
  ])('%s aborts the upstream request', async (_name, path, method) => {
    const req = http.request({ port, path, method, agent: false })
    req.on('error', () => {})
    req.on('response', (res) => {
      res.on('error', () => {})
      res.once('data', () => req.destroy())
    })
    if (method === 'POST') {
      req.write('partial')
    } else {
      req.end()
    }
    await upstreamReached.promise
    if (path === '/slow') {
      req.destroy()
    }
    await upstreamAborted.promise
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(errorLog).not.toHaveBeenCalled()
  })
})
