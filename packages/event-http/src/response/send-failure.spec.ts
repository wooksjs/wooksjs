import { createReadStream } from 'node:fs'
import { Readable } from 'node:stream'

import { afterEach, describe, expect, it, vi } from 'vitest'
import { Wooks } from 'wooks'

import { headerValues, listenLocal, rawRequest } from '../../../../test-utils/raw-http'
import { useResponse } from '../composables/response'
import { HttpError } from '../errors'
import { createHttpApp } from '../http-adapter'

/*
 * A response that cannot be rendered or written still gets exactly one answer: a 500 while no
 * headers are out, a closed connection once they are.
 */

const circular: Record<string, unknown> = {}
circular.self = circular
const BAD = 'a\u202Fb'
const bigText = 'compress me '.repeat(500)

/** A missing file reports its error a moment after the answer; afterEach checks for uncaught ones. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 50))

let app: ReturnType<typeof createHttpApp>
const logger = { info() {}, warn() {}, debug() {}, log() {}, trace() {}, error: vi.fn() }
const uncaught = vi.fn()

async function start(handler: () => unknown, compression = false): Promise<number> {
  app = createHttpApp(
    { logger: logger as never, compression },
    new Wooks({ logger: logger as never }),
  )
  app.all('/x', handler as never)
  app.get('/ok', () => 'ok')
  process.on('uncaughtException', uncaught)
  process.on('unhandledRejection', uncaught)
  return listenLocal(app)
}

afterEach(async () => {
  process.off('uncaughtException', uncaught)
  process.off('unhandledRejection', uncaught)
  await app.close()
  expect(uncaught).not.toHaveBeenCalled()
  logger.error.mockClear()
  uncaught.mockClear()
})

const cases: Array<[string, () => unknown]> = [
  ['a BigInt', () => ({ id: 10n })],
  ['a circular object', () => circular],
  ['a function', () => () => 1],
  [
    'an invalid header value',
    () => {
      useResponse().setHeader('content-disposition', BAD)
      return 'ok'
    },
  ],
  [
    'an invalid header value next to a redirect',
    () => useResponse().setStatus(302).setHeader('location', `/find/${BAD}`),
  ],
  [
    'an invalid cookie name',
    () => {
      useResponse().setCookie('bad name', '1')
      return 'ok'
    },
  ],
  ['an invalid status', () => useResponse().setStatus(9999).setBody('ok')],
  [
    'an invalid header value, then a thrown HttpError',
    () => {
      useResponse().setHeader('x-a', BAD)
      throw new HttpError(400, 'bad')
    },
  ],
  [
    'an HttpError whose body does not serialize',
    () => {
      throw new HttpError(400, { message: 'bad', id: 10n } as never)
    },
  ],
  [
    'a thrown value that does not serialize',
    () => {
      throw circular
    },
  ],
  ['a failing send() in the handler', () => useResponse().setBody({ id: 10n }).send()],
  [
    'a fetch Response that was already read',
    () => {
      const response = new Response('read')
      void response.text()
      return response
    },
  ],
]

describe.each([
  ['sync', (f: () => unknown) => f],
  [
    'async',
    (f: () => unknown) => async () => {
      await Promise.resolve()
      return f()
    },
  ],
] as Array<[string, (f: () => unknown) => () => unknown]>)('%s handler', (_kind, wrap) => {
  it.each(cases)('answers 500 for %s', async (_name, handler) => {
    const port = await start(wrap(handler))
    const res = await rawRequest(port, 'GET', '/x')
    expect(res.status).toBe(500)
    expect(JSON.parse(res.body.toString())).toMatchObject({ statusCode: 500 })
    expect(logger.error).toHaveBeenCalled()
    // the server goes on
    expect((await rawRequest(port, 'GET', '/ok')).status).toBe(200)
  })

  it('sends a plain 500, without the buffered headers and cookies, and releases a stream', async () => {
    const source = new Readable({ read() {} })
    const port = await start(
      wrap(() => {
        useResponse().setHeader('x-other', 'kept back').setHeader('x-a', BAD).setCookie('s', '1')
        return source
      }),
    )
    const res = await rawRequest(port, 'GET', '/x')
    expect(res.status).toBe(500)
    expect(res.headers.map(([name]) => name.toLowerCase()).toSorted()).toEqual([
      'cache-control',
      'connection',
      'content-length',
      'content-type',
      'date',
    ])
    expect(JSON.parse(res.body.toString())).toEqual({
      statusCode: 500,
      message: 'Internal Server Error',
      error: 'Internal Server Error',
    })
    expect(source.destroyed).toBe(true)
  })

  it('cancels the body of a fetch Response it cannot send', async () => {
    const cancel = vi.fn()
    const port = await start(
      wrap(() => {
        useResponse().setHeader('x-a', BAD)
        return new Response(new ReadableStream({ cancel }), { headers: { 'x-upstream': '1' } })
      }),
    )
    const res = await rawRequest(port, 'GET', '/x')
    expect(res.status).toBe(500)
    expect(headerValues(res, 'x-upstream')).toEqual([])
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it('answers when the compressed body cannot be written', async () => {
    const port = await start(
      wrap(() => {
        useResponse().setHeader('x-a', BAD)
        return bigText
      }),
      true,
    )
    const res = await rawRequest(port, 'GET', '/x', { 'accept-encoding': 'gzip' })
    expect(res.status).toBe(500)
    expect(headerValues(res, 'content-encoding')).toEqual([])
  })

  it('closes the connection when headers are already out', async () => {
    const source = new Readable({ read() {} })
    const port = await start(
      wrap(() => {
        const raw = useResponse().getRawRes(true)
        raw.writeHead(200, { 'content-type': 'text/plain' })
        raw.write('partial')
        return source
      }),
    )
    const answer = fetch(`http://127.0.0.1:${port}/x`).then((res) => res.text())
    await expect(answer).rejects.toThrow()
    expect(source.destroyed).toBe(true)
  })

  it('sends no body in answer to HEAD', async () => {
    const port = await start(
      wrap(() => {
        useResponse().setHeader('x-a', BAD)
        return 'ok'
      }),
    )
    const res = await rawRequest(port, 'HEAD', '/x')
    expect(res.status).toBe(500)
    expect(res.body.length).toBe(0)
  })
})

describe('a stream of a missing file that is not sent', () => {
  const missing = () => createReadStream('/no/such/file')

  it.each<[string, string, Record<string, string>, () => unknown, number]>([
    ['HEAD', 'HEAD', {}, missing, 200],
    [
      '304',
      'GET',
      { 'if-none-match': '"1"' },
      () => {
        useResponse().setHeader('etag', '"1"')
        return missing()
      },
      304,
    ],
    [
      'an error thrown while it is the body',
      'GET',
      {},
      () => {
        useResponse().setBody(missing())
        throw new HttpError(400)
      },
      400,
    ],
    [
      'an invalid header',
      'GET',
      {},
      () => {
        useResponse().setHeader('x-a', BAD)
        return missing()
      },
      500,
    ],
  ])('%s', async (_name, method, headers, handler, status) => {
    const port = await start(handler)
    expect((await rawRequest(port, method, '/x', headers)).status).toBe(status)
    await settle()
  })

  it('the client has gone', async () => {
    const received = Promise.withResolvers<void>()
    const gone = Promise.withResolvers<void>()
    const port = await start(async () => {
      useResponse().onClose(() => gone.resolve())
      received.resolve()
      await gone.promise
      return missing()
    })
    const ac = new AbortController()
    const answer = fetch(`http://127.0.0.1:${port}/x`, { signal: ac.signal })
    await received.promise
    ac.abort()
    await expect(answer).rejects.toThrow()
    await settle()
  })

  it('an in-process fetch() that is rejected', async () => {
    let source: Readable | undefined
    await start(() => {
      useResponse().setHeader('x-a', BAD)
      source = missing()
      return source
    })
    await expect(app.request('/x')).rejects.toThrow()
    await settle()
    expect(source!.destroyed).toBe(true)
  })
})

it('still sends a valid response after a send() that failed', async () => {
  const port = await start(() => {
    const response = useResponse()
    try {
      response.setBody({ id: 10n }).send()
    } catch {
      return 'recovered'
    }
  })
  const res = await rawRequest(port, 'GET', '/x')
  expect(res.status).toBe(200)
  expect(res.body.toString()).toBe('recovered')
})

it('rejects an in-process fetch() that cannot be rendered', async () => {
  await start(() => {
    useResponse().setCookie('bad name', '1')
    return 'ok'
  })
  await expect(app.request('/x')).rejects.toThrow('Invalid cookie name')
})
