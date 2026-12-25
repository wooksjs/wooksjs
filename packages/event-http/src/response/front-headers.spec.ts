import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Readable } from 'node:stream'

import { afterEach, describe, expect, it } from 'vitest'
import { Wooks } from 'wooks'

import { useResponse } from '../composables/response'
import { HttpError } from '../errors'
import { createHttpApp } from '../http-adapter'

/* Headers that a framework in front of `getServerCb()` has set on the raw response. */

const closers: Array<() => void> = []
afterEach(() => {
  for (const close of closers.splice(0)) {
    close()
  }
})

async function answer(front: Record<string, string | string[]>, handler: () => unknown) {
  const app = createHttpApp({ compression: { threshold: 1 } }, new Wooks())
  app.get('/', handler)
  const cb = app.getServerCb()
  const server = createServer((req, res) => {
    for (const [name, value] of Object.entries(front)) {
      res.setHeader(name, value)
    }
    cb(req, res)
  }).listen(0, '127.0.0.1')
  closers.push(() => server.close())
  await new Promise((resolve) => server.once('listening', resolve))
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`)
  await res.text()
  return res
}

const kinds: Array<[string, () => unknown]> = [
  ['a text', () => 'text '.repeat(400)],
  ['a stream', () => Readable.from(['stream'])],
  ['a fetch Response', () => new Response('body')],
  ['nothing', () => undefined],
]

describe.each(kinds)('headers of the framework in front, with %s', (_, body) => {
  it('keeps its cookies next to ours, ours last', async () => {
    const res = await answer({ 'Set-Cookie': ['session=1', 'mine=old'] }, () => {
      useResponse().setCookie('mine', '2')
      return body()
    })
    expect(res.headers.getSetCookie()).toEqual(['session=1', 'mine=old', 'mine=2'])
  })

  it('keeps its Vary next to ours, each name once', async () => {
    const res = await answer({ Vary: 'Origin, accept-language' }, () => {
      useResponse().vary('Accept-Language', 'Cookie')
      return body()
    })
    const names = res.headers.get('vary')!.toLowerCase().split(', ')
    expect(names).toEqual(expect.arrayContaining(['origin', 'accept-language', 'cookie']))
    expect(new Set(names).size).toBe(names.length)
  })
})

describe('headers of the framework in front', () => {
  it('stay when Wooks sets none of that name, and give way when it does', async () => {
    const front = { Vary: 'Origin', 'Set-Cookie': 'session=1', 'X-Front': 'a', 'X-Both': 'a' }
    const res = await answer(front, () => {
      useResponse().setHeader('x-both', 'b')
      return null
    })
    expect(res.headers.get('vary')).toContain('Origin')
    expect(res.headers.getSetCookie()).toEqual(['session=1'])
    expect(res.headers.get('x-front')).toBe('a')
    expect(res.headers.get('x-both')).toBe('b')
  })

  it('are kept on an error, too', async () => {
    const res = await answer({ Vary: 'Origin', 'Set-Cookie': 'session=1' }, () => {
      useResponse().setCookie('mine', '2').vary('Cookie')
      throw new HttpError(409)
    })
    expect(res.status).toBe(409)
    expect(res.headers.get('vary')).toContain('Origin')
    expect(res.headers.getSetCookie()).toContain('session=1')
  })

  it('send one cookie once when the first attempt to answer failed', async () => {
    const res = await answer({ 'Set-Cookie': 'session=1' }, () => {
      useResponse().setCookie('mine', '2').setHeader('x-bad', 'a\nb')
      return 'text'
    })
    expect(res.status).toBe(500)
    expect(res.headers.getSetCookie().filter((c) => c === 'session=1').length).toBeLessThan(2)
    expect(res.headers.getSetCookie().filter((c) => c === 'mine=2').length).toBeLessThan(2)
  })
})
