import { current, EventContext, key, useLogger, useRouteParams } from '@wooksjs/event-core'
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

describe('the default onError', () => {
  it.each([
    ['an Error', new Error('boom')],
    ['a text', 'boom'],
  ])('prints %s and exits with 1', async (_name, thrown) => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never)
    const print = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const app = createCliApp({ logger: quiet as never }, new Wooks())
    app.cli('fail', () => {
      throw thrown
    })
    await app.run(['fail'])
    expect(exit).toHaveBeenCalledWith(1)
    expect(print.mock.calls.flat().join(' ')).toContain('boom')
  })
})

describe('an alias', () => {
  it.each([
    ['show/:id?', ['s'], { id: undefined }],
    ['show/:id?', ['s', '7'], { id: '7' }],
    ['add/*', ['s', 'x', 'y'], { '*': 'x/y' }],
    ['get :a :b', ['s', '1', '2'], { a: '1', b: '2' }],
    ['num/:id(\\d+)', ['s', '7'], { id: '7' }],
    ['with\\:colon :id', ['s', '7'], { id: '7' }],
  ])('of %s takes the same arguments: %j', async (path, argv, params) => {
    const onUnknownCommand = vi.fn()
    const app = createCliApp({ onUnknownCommand }, new Wooks())
    let seen: Record<string, unknown> | undefined
    app.cli(path, {
      aliases: ['s'],
      handler: () => void (seen = { ...useRouteParams().params }),
    })
    await app.run(argv)
    expect(onUnknownCommand).not.toHaveBeenCalled()
    for (const [name, value] of Object.entries(params)) {
      expect(seen?.[name] || undefined).toBe(value)
    }
  })

  it('that is computed takes the arguments in the order of the command', async () => {
    const app = createCliApp(undefined, new Wooks())
    let seen: unknown
    app.cli('build front :name :env?', {
      args: { env: 'Environment', name: 'Project' },
      handler: () => void (seen = { ...useRouteParams().params }),
    })
    const paths = Object.keys(
      (
        app as unknown as { cliHelp: { getComputedAliases(): object } }
      ).cliHelp.getComputedAliases(),
    )
    for (const alias of paths) {
      seen = undefined
      await app.run([...alias.split(' '), 'shop'])
      expect(seen).toMatchObject({ name: 'shop' })
    }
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
