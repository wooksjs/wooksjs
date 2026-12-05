import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Wooks } from 'wooks'

import { listenLocal } from '../../../../test-utils/raw-http'
import { useResponse } from '../composables/response'
import { HttpError } from '../errors/http-error'
import { createHttpApp } from '../http-adapter'
import type { WooksHttp } from '../http-adapter'

/*
 * The representation headers a handler set (RFC 9110 §15.4.5) never go out with an error
 * response or a 304: an error sends its own body's type and length and none of the others, a
 * 304 none at all. A 416 keeps the handler's Content-Range: it names the current length
 * (RFC 9110 §15.5.17).
 */

const HANDLER_SET: Record<string, string> = {
  'content-type': 'text/x-stale',
  'content-length': '12345',
  'content-encoding': 'gzip',
  'content-language': 'de',
  'content-range': 'bytes */12345',
  'content-md5': 'Q2hlY2sgSW50ZWdyaXR5IQ==',
}

const thrown = (status: number) => () => {
  throw new HttpError(status)
}

const CASES: Record<
  string,
  { status: number; respond: () => unknown; request?: Record<string, string> }
> = {
  'thrown-401': { status: 401, respond: thrown(401) },
  'returned-404': { status: 404, respond: () => new HttpError(404) },
  'thrown-416': { status: 416, respond: thrown(416) },
  'automatic-304': {
    status: 304,
    respond: () => ({ ok: true }),
    request: { 'if-none-match': '"v1"' },
  },
  'handler-set-304': {
    status: 304,
    respond: () => {
      useResponse().setStatus(304)
      return { ok: true }
    },
  },
}

let app: WooksHttp
let base: string

beforeAll(async () => {
  app = createHttpApp(undefined, new Wooks())
  for (const [name, { respond }] of Object.entries(CASES)) {
    app.get(`/${name}`, () => {
      const response = useResponse().setHeader('etag', '"v1"').setHeader('vary', 'Accept')
      for (const [k, v] of Object.entries(HANDLER_SET)) {
        response.setHeader(k, v)
      }
      return respond()
    })
  }
  base = `http://127.0.0.1:${await listenLocal(app)}`
})
afterAll(() => app.close())

// WHY: `stripRepresentationHeaders` writes the six names out one by one (a measured hot-path
// trim, not a loop over a name set): a name dropped or misspelled there, or its 416 `keep`
// guard lost, must fail here.
describe('representation headers on error and 304 responses', () => {
  for (const [name, { status, request }] of Object.entries(CASES)) {
    it(name, async () => {
      const headers = { ...request, accept: 'application/json' }
      const viaSocket = await fetch(`${base}/${name}`, { headers })
      const viaFetch = (await app.request(`/${name}`, { headers }))!
      for (const [via, res] of [
        ['socket', viaSocket],
        ['fetch()', viaFetch],
      ] as const) {
        expect(res.status, via).toBe(status)
        const body = await res.text()
        const sent = Object.fromEntries(
          Object.keys(HANDLER_SET).map((k) => [k, res.headers.get(k)]),
        )
        expect(sent, via).toEqual({
          'content-type': status === 304 ? null : 'application/json',
          'content-length': status === 304 ? null : String(Buffer.byteLength(body)),
          'content-encoding': null,
          'content-language': null,
          'content-range': status === 416 ? HANDLER_SET['content-range'] : null,
          'content-md5': null,
        })
        expect(res.headers.get('etag'), via).toBe('"v1"')
        expect(res.headers.get('vary'), via).toBe('Accept')
      }
    })
  }
})
