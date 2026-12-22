import { describe, expect, it } from 'vitest'

import { prepareTestHttpContext } from '../../testing'
import { useAuthorization } from '../header-authorization'

const basic = (credentials: string) =>
  prepareTestHttpContext({
    url: '',
    headers: { authorization: `Basic ${Buffer.from(credentials).toString('base64')}` },
  })(() => useAuthorization().basicCredentials())

describe('basicCredentials', () => {
  it.each([
    ['bob:secret', 'bob', 'secret'],
    ['bob:pa:ss:', 'bob', 'pa:ss:'],
    ['bøb:pässwörd', 'bøb', 'pässwörd'],
    ['bob:', 'bob', ''],
    ['bob', 'bob', ''],
  ])('decodes %s', (credentials, username, password) => {
    expect(basic(credentials)).toEqual({ username, password })
  })
})
