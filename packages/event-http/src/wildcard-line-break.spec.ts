import { describe, expect, it } from 'vitest'

import { useRouteParams } from '@wooksjs/event-core'
import { createHttpApp } from './http-adapter'
import { Wooks } from 'wooks'

describe('a wildcard and an encoded line break', () => {
  it('the route answers, and the more specific one before it', async () => {
    const app = createHttpApp({}, new Wooks())
    app.get('/files/*', () => ({ any: useRouteParams().get('*') }))
    app.get('/files/private/*', () => ({ private: useRouteParams().get('*') }))
    const ask = async (path: string) => (await app.request(path))?.json()
    expect(await ask('/files/a%0Ab/c')).toEqual({ any: 'a\nb/c' })
    expect(await ask('/files/private/a%E2%80%A8b')).toEqual({ private: 'a\u2028b' })
  })
})
