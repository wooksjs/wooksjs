import { useRouteParams } from '@wooksjs/event-core'
import { describe, expect, it, vi } from 'vitest'

import { createCliApp } from './cli-adapter'
import { useCliOptions } from './composables'

type TSpy = (flags: Record<string, string | boolean> | unknown) => void
const cmd1 = vi.fn() as TSpy
const cmd2 = vi.fn() as TSpy
const cmd3 = vi.fn() as TSpy

const app = createCliApp()
app.cli('cmd1', {
  handler: () => {
    cmd1(useCliOptions())
  },
})
app.cli('cmd2 test', {
  handler: () => {
    cmd2(useCliOptions())
  },
})
app.cli('cmd3/:v?', {
  handler: () => {
    cmd3(useRouteParams().get('v'))
  },
})

describe('event-cli', () => {
  it('must run simple commands', async () => {
    vi.clearAllMocks()
    await app.run('cmd1 -c test'.split(' '))
    expect(cmd1).toBeCalledTimes(1)
    expect(cmd1).toBeCalledWith({ _: ['cmd1'], c: 'test' })
    expect(cmd2).toBeCalledTimes(0)
    await app.run('cmd2 -cA test'.split(' '), { boolean: ['A'] })
    expect(cmd1).toBeCalledTimes(1)
    expect(cmd2).toBeCalledTimes(1)
    expect(cmd2).toBeCalledWith({ _: ['cmd2', 'test'], c: true, A: true })
  })
  it('must run commands with --no-flag', async () => {
    vi.clearAllMocks()
    await app.run('cmd1 --no-test'.split(' '), { boolean: ['test'] })
    expect(cmd1).toBeCalledTimes(1)
    expect(cmd1).toBeCalledWith({ _: ['cmd1'], test: false })
  })
  it('must run commands with optional var', async () => {
    vi.clearAllMocks()
    await app.run(['cmd3'])
    expect(cmd3).toBeCalledTimes(1)
    expect(cmd3).toBeCalledWith(undefined)
    vi.clearAllMocks()
    await app.run(['cmd3', 'test'])
    expect(cmd3).toBeCalledTimes(1)
    expect(cmd3).toBeCalledWith('test')
  })

  it.each([
    'https://x.dev/y?z=1&k=2',
    'what is this? really',
    'a#b',
    '100%',
    '100%25',
    '%3F',
    '007',
    '1e3',
    '0x10',
    '12345678901234567890',
  ])('must pass the positional argument "%s" as typed', async (arg) => {
    vi.clearAllMocks()
    await app.run(['cmd3', arg])
    expect(cmd3).toBeCalledTimes(1)
    expect(cmd3).toBeCalledWith(arg)
  })
  it.each([{ string: 'id' }, { string: ['id'] }])(
    'must keep the string options of the caller (%o)',
    async (opts) => {
      vi.clearAllMocks()
      await app.run(['cmd2', 'test', '--id=007', '--n=007'], opts)
      expect(cmd2).toBeCalledWith({ _: ['cmd2', 'test'], id: '007', n: 7 })
    },
  )
  it('must give string pathParams to onUnknownCommand', async () => {
    const onUnknownCommand = vi.fn()
    await createCliApp({ onUnknownCommand }).run(['nope', '007'])
    expect(onUnknownCommand.mock.calls[0][0]).toEqual(['nope', '007'])
  })
})
