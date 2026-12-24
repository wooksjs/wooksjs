import { current, EventContext, key, useLogger } from '@wooksjs/event-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Wooks } from 'wooks'

import { createCliApp } from './cli-adapter'
import { useCliOption, useCommandLookupHelp } from './composables'

const quiet = { log() {}, info() {}, warn() {}, error() {}, debug() {} }

afterEach(() => {
  vi.restoreAllMocks()
})

describe('an unknown command', () => {
  it.each([
    ['sync', () => useCommandLookupHelp()],
    ['async', async () => useCommandLookupHelp()],
  ])('a suggestion thrown in onUnknownCommand reaches onError: %s', async (_name, lookup) => {
    const onError = vi.fn()
    const app = createCliApp({ onError, onUnknownCommand: lookup }, new Wooks())
    app.cli('build all', () => 'ok')
    const result = await app.run(['build'])
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0].message).toContain('did you mean')
    expect(result).toBe(onError.mock.calls[0][0])
  })
})

describe('eventOptions', () => {
  it('apply to the context of every command', async () => {
    const tenant = key<string>('tenant')
    const parent = new EventContext({ logger: quiet })
    parent.set(tenant, 'acme')
    const seen: unknown[] = []
    const app = createCliApp({ eventOptions: { parent } }, new Wooks())
    app.cli('tenant', () => {
      seen.push(current().get(tenant), typeof useLogger().info)
    })
    await app.run(['tenant'])
    expect(seen).toEqual(['acme', 'function'])
  })
})

describe('useCliOption', () => {
  const read = async (argv: string[], boolean?: string[]) => {
    let value: unknown
    const app = createCliApp(undefined, new Wooks())
    app.cli('cmd', {
      options: [{ keys: ['count', 'c'], description: '' }],
      handler: () => {
        value = useCliOption('count')
      },
    })
    await app.run(['cmd', ...argv], { boolean })
    return value
  }

  it('keeps a falsy value given through a synonym', async () => {
    expect(await read(['-c', '0'])).toBe(0)
    expect(await read(['-c='])).toBe('')
    expect(await read(['--count', '3'])).toBe(3)
    expect(await read([])).toBeUndefined()
  })

  it('a boolean flag typed as synonym is true', async () => {
    expect(await read(['-c'], ['count', 'c'])).toBe(true)
    expect(await read([], ['count', 'c'])).toBe(false)
  })
})
