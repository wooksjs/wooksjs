import { afterEach, describe, expect, it } from 'vitest'

import { useResponse } from '../composables/response'
import { HttpError } from '../errors'
import { createHttpApp } from '../http-adapter'

const app = createHttpApp()
afterEach(() => app.close())

let n = 0
async function answer(...handlers: Array<() => unknown>) {
  const path = `/x${n++}`
  for (const handler of handlers) {
    app.get(path, handler)
  }
  const res = await app.fetch(new Request(`http://localhost${path}`))
  return [res!.status, await res!.text()]
}

describe('a body set on the response', () => {
  it.each<[string, () => unknown]>([
    ['by a handler that returns nothing', () => void useResponse().setBody({ a: 1 })],
    [
      'by an async handler that returns nothing',
      async () => {
        const response = useResponse()
        await Promise.resolve()
        response.body = { a: 1 }
      },
    ],
    ['by a handler that returns the response', () => useResponse().setBody({ a: 1 })],
  ])('is sent when set %s', async (_, handler) => {
    expect(await answer(handler)).toEqual([200, '{"a":1}'])
  })

  it('gives way to the value that the handler returns', async () => {
    const setAnd = (value: unknown) => () => {
      useResponse().setBody('set')
      return value
    }
    expect(await answer(setAnd('returned'))).toEqual([200, 'returned'])
    expect(await answer(setAnd(null))).toEqual([204, ''])
  })

  it('gives way to the error that the handler throws', async () => {
    const [status, text] = await answer(() => {
      useResponse().setBody('set')
      throw new HttpError(409, 'Taken')
    })
    expect(status).toBe(409)
    expect(text).toContain('Taken')
    expect(text).not.toContain('set')
  })

  it('is absent when nothing set or returned one', async () => {
    expect(await answer(() => undefined)).toEqual([204, ''])
  })

  it('of a handler that failed is not the answer of the next one', async () => {
    const failed = () => {
      useResponse().setBody('set')
      throw new Error('next, please')
    }
    expect(await answer(failed, () => undefined)).toEqual([204, ''])
    expect(
      await answer(
        async () => failed(),
        () => undefined,
      ),
    ).toEqual([204, ''])
  })
})
