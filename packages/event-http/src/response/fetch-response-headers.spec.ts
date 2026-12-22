import http, { IncomingMessage, ServerResponse } from 'http'
import type { AddressInfo } from 'net'
import { Socket } from 'net'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { Wooks } from 'wooks'
import { brotliCompressSync, deflateSync, gzipSync } from 'zlib'

import { headerValues, listenLocal, rawRequest } from '../../../../test-utils/raw-http'
import { createHttpApp } from '../http-adapter'
import { HttpResponse } from './http-response'

const logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
}

function createSocketResponse(method = 'GET') {
  const req = new IncomingMessage(new Socket({}))
  req.method = method
  req.url = '/'
  const res = new ServerResponse(req)
  const writeHead = vi.spyOn(res, 'writeHead').mockReturnValue(res)
  vi.spyOn(res, 'write').mockReturnValue(true)
  // a detached ServerResponse never finishes on its own; the body pipeline waits for it
  vi.spyOn(res, 'end').mockImplementation(() => {
    res.emit('finish')
    return res
  })
  return { req, res, writeHead, response: new HttpResponse(res, req, logger as any) }
}

describe('fetch Response header forwarding (socket path — sendFetchResponse)', () => {
  it('forwards all headers from the returned fetch Response', async () => {
    const { response, writeHead } = createSocketResponse()
    response.body = new Response('hi', {
      headers: {
        'content-type': 'application/xml',
        'cache-control': 'public, max-age=3600',
        'x-test': '1',
      },
    })
    await response.send()

    const headers = writeHead.mock.calls[0][1] as Record<string, string | string[]>
    expect(headers['content-type']).toBe('application/xml')
    expect(headers['cache-control']).toBe('public, max-age=3600')
    expect(headers['x-test']).toBe('1')
  })

  it('buffered handler headers win over fetch Response headers', async () => {
    const { response, writeHead } = createSocketResponse()
    response.setHeader('content-type', 'text/handler')
    response.setHeader('cache-control', 'no-store')
    response.body = new Response('hi', {
      headers: {
        'content-type': 'application/xml',
        'cache-control': 'public, max-age=3600',
        'x-fetch': 'yes',
      },
    })
    await response.send()

    const headers = writeHead.mock.calls[0][1] as Record<string, string | string[]>
    expect(headers['content-type']).toBe('text/handler')
    expect(headers['cache-control']).toBe('no-store')
    expect(headers['x-fetch']).toBe('yes')
  })

  it('uses fetch Response content-length when handler did not set one', async () => {
    const { response, writeHead } = createSocketResponse()
    response.body = new Response('hi', {
      headers: { 'content-length': '2' },
    })
    await response.send()

    const headers = writeHead.mock.calls[0][1] as Record<string, string | string[]>
    expect(headers['content-length']).toBe('2')
  })

  it('preserves multiple set-cookie headers as an array', async () => {
    const { response, writeHead } = createSocketResponse()
    response.body = new Response('hi', {
      headers: [
        ['set-cookie', 'a=1; Path=/'],
        ['set-cookie', 'b=2; Path=/'],
      ],
    })
    await response.send()

    const headers = writeHead.mock.calls[0][1] as Record<string, string | string[]>
    expect(headers['set-cookie']).toEqual(['a=1; Path=/', 'b=2; Path=/'])
  })

  it('appends fetch Response cookies after handler cookies', async () => {
    const { response, writeHead } = createSocketResponse()
    response.setCookie('session', 'abc')
    response.body = new Response('hi', {
      headers: [['set-cookie', 'extra=1']],
    })
    await response.send()

    const headers = writeHead.mock.calls[0][1] as Record<string, string | string[]>
    const cookies = headers['set-cookie'] as string[]
    expect(cookies).toHaveLength(2)
    expect(cookies[0]).toContain('session=abc')
    expect(cookies[1]).toBe('extra=1')
  })
})

describe('fetch Response header forwarding (web path — toWebResponse)', () => {
  function createCaptureResponse(method = 'GET') {
    const req = new IncomingMessage(new Socket({}))
    req.method = method
    req.url = '/'
    const res = new ServerResponse(req)
    return { response: new HttpResponse(res, req, logger as any, undefined, true) }
  }

  it('forwards all headers, buffered handler headers win', () => {
    const { response } = createCaptureResponse()
    response.setHeader('cache-control', 'no-store')
    response.body = new Response('hi', {
      headers: {
        'cache-control': 'public, max-age=3600',
        'x-test': '1',
      },
    })
    response.send()

    const webRes = response.toWebResponse()
    expect(webRes.headers.get('cache-control')).toBe('no-store')
    expect(webRes.headers.get('x-test')).toBe('1')
  })

  it('preserves multiple set-cookie headers', () => {
    const { response } = createCaptureResponse()
    response.setCookie('session', 'abc')
    response.body = new Response('hi', {
      headers: [
        ['set-cookie', 'a=1'],
        ['set-cookie', 'b=2'],
      ],
    })
    response.send()

    const cookies = response.toWebResponse().headers.getSetCookie()
    expect(cookies).toHaveLength(3)
    expect(cookies[0]).toContain('session=abc')
    expect(cookies[1]).toBe('a=1')
    expect(cookies[2]).toBe('b=2')
  })
})

describe('fetch Response headers end-to-end (real socket vs app.fetch)', () => {
  it('emits identical headers on both render paths', async () => {
    const app = createHttpApp({}, new Wooks())
    app.get(
      '/x',
      () =>
        new Response('hi', {
          headers: { 'cache-control': 'public, max-age=60', 'x-test': '1' },
        }),
    )

    await app.listen(0, '127.0.0.1')
    try {
      const port = (app.getServer()!.address() as AddressInfo).port
      const socketRes = await fetch(`http://127.0.0.1:${port}/x`)
      expect(socketRes.status).toBe(200)
      expect(socketRes.headers.get('cache-control')).toBe('public, max-age=60')
      expect(socketRes.headers.get('x-test')).toBe('1')
      expect(await socketRes.text()).toBe('hi')

      const webRes = (await app.fetch(new Request(`http://localhost:${port}/x`)))!
      expect(webRes.headers.get('cache-control')).toBe('public, max-age=60')
      expect(webRes.headers.get('x-test')).toBe('1')
    } finally {
      await app.close()
    }
  })
})

describe('a returned network response that fetch has decoded', () => {
  const text = '{"hello":"world"}'.repeat(20)
  const encoded: Record<string, Buffer> = {
    gzip: gzipSync(text),
    deflate: deflateSync(text),
    br: brotliCompressSync(text),
    'gzip, br': brotliCompressSync(gzipSync(text)),
    // not a coding fetch knows: the body stays as sent
    custom: Buffer.from(text),
  }
  const upstream = http.createServer((req, res) => {
    const [, coding, length] = decodeURIComponent(req.url!).split('/')
    const body = encoded[coding]
    res.writeHead(200, {
      'content-type': 'application/json',
      'content-encoding': coding,
      'keep-alive': 'timeout=99',
      connection: 'keep-alive, X-Hop',
      'x-hop': '1',
      ...(length === 'length' && { 'content-length': body.length }),
    })
    res.end(body)
  })
  let port: number
  let upstreamBase: string
  const app = createHttpApp({}, new Wooks())

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      upstream.listen(0, '127.0.0.1', resolve)
    })
    const base = (upstreamBase = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`)
    for (const [i, coding] of Object.keys(encoded).entries()) {
      for (const length of ['length', 'chunked']) {
        app.get(`/${i}/${length}`, () => fetch(`${base}/${encodeURIComponent(coding)}/${length}`))
      }
    }
    app.get(
      '/own-connection',
      () => new Response('hi', { headers: { connection: 'close', 'x-own': '1' } }),
    )
    app.get(
      '/by-hand',
      () =>
        new Response(new Uint8Array(encoded.gzip), {
          headers: { 'content-encoding': 'gzip', 'content-length': String(encoded.gzip.length) },
        }),
    )
    port = await listenLocal(app)
  })
  afterAll(async () => {
    await app.close()
    upstream.closeAllConnections()
    upstream.close()
  })

  it.each(
    ['gzip', 'deflate', 'br', 'gzip, br'].flatMap(
      (c, i) =>
        [
          [c, i, 'length'],
          [c, i, 'chunked'],
        ] as Array<[string, number, string]>,
    ),
  )('sends %s (route %i, %s) as the plain body it is', async (_coding, i, length) => {
    const res = await rawRequest(port, 'GET', `/${i}/${length}`)
    expect(res.body.toString()).toBe(text)
    expect(headerValues(res, 'content-encoding')).toEqual([])
    expect(headerValues(res, 'content-length')).toEqual([])
    expect(headerValues(res, 'content-type')).toEqual(['application/json'])

    const inProcess = await app.request(`/${i}/${length}`)
    expect(inProcess!.headers.get('content-encoding')).toBeNull()
    expect(inProcess!.headers.get('content-length')).toBeNull()
    expect(await inProcess!.text()).toBe(text)
  })

  it('keeps the headers of a body fetch did not decode', async () => {
    const res = await rawRequest(port, 'GET', '/4/length')
    expect(headerValues(res, 'content-encoding')).toEqual(['custom'])
    expect(headerValues(res, 'content-length')).toEqual([String(text.length)])
    expect(res.body.toString()).toBe(text)
  })

  it('does not pass on the headers of the upstream connection', async () => {
    const upstreamHeaders = (await fetch(`${upstreamBase}/gzip/chunked`)).headers
    expect(upstreamHeaders.get('connection')).toBe('keep-alive, X-Hop')
    expect(upstreamHeaders.get('transfer-encoding')).toBe('chunked')

    // rawRequest() asks for `Connection: close` and resolves once the server has closed
    const started = Date.now()
    const res = await rawRequest(port, 'GET', '/0/length')
    expect(Date.now() - started).toBeLessThan(1000)
    expect(headerValues(res, 'connection')).toEqual(['close'])
    expect(headerValues(res, 'keep-alive')).toEqual([])
    expect(headerValues(res, 'x-hop')).toEqual([])
    expect(headerValues(res, 'transfer-encoding')).toEqual(['chunked'])

    const inProcess = await app.request('/0/chunked')
    for (const name of ['connection', 'keep-alive', 'transfer-encoding']) {
      expect(inProcess!.headers.get(name)).toBeNull()
    }
  })

  it('keeps the connection header of a Response built by hand', async () => {
    const res = await app.request('/own-connection')
    expect(res!.headers.get('connection')).toBe('close')
    expect(res!.headers.get('x-own')).toBe('1')
  })

  it('keeps the headers of a Response built by hand', async () => {
    const res = await rawRequest(port, 'GET', '/by-hand')
    expect(headerValues(res, 'content-encoding')).toEqual(['gzip'])
    expect(headerValues(res, 'content-length')).toEqual([String(encoded.gzip.length)])
    expect(res.body.equals(encoded.gzip)).toBe(true)
  })
})
