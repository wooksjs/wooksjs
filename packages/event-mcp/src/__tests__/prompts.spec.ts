import { HttpError, useAuthorization } from '@wooksjs/event-http'
import { current, eventTypeKey } from '@wooksjs/event-core'
import { describe, expect, it, vi } from 'vitest'

import { McpToolError, mcpResult, useMcpCall } from '..'
import { clients, NO_INPUT, post, startServer } from './server'

const message = (text: string) => ({ role: 'user', content: { type: 'text', text } })

const INVALID_PARAMS = -32602
const INTERNAL_ERROR = -32603

describe.each(clients)('prompts, $name', ({ connect }) => {
  it('lists a prompt as it was described, and answers with its text', async () => {
    const { url } = await startServer((mcp) => {
      mcp.prompt(
        'check_up',
        { title: 'Yearly check-up', description: 'Plans it.', visible: () => true },
        async () => 'Ask for the name of the animal.',
      )
      mcp.prompt('plain', {}, () => '')
    })
    const client = await connect(url)

    expect(client.getServerCapabilities()?.prompts).toEqual({})
    expect((await client.listPrompts()).prompts).toEqual([
      { name: 'check_up', title: 'Yearly check-up', description: 'Plans it.' },
      { name: 'plain' },
    ])
    expect((await client.getPrompt({ name: 'check_up' })).messages).toEqual([
      message('Ask for the name of the animal.'),
    ])
    expect((await client.getPrompt({ name: 'plain' })).messages).toEqual([message('')])
  })

  it('offers no prompts when there are none', async () => {
    const { url } = await startServer((mcp) => mcp.tool('a', { inputSchema: NO_INPUT }, () => ''))
    const client = await connect(url)
    expect(client.getServerCapabilities()).toEqual({ tools: {} })
    for (const method of ['prompts/list', 'prompts/get']) {
      const response = await post(url, { jsonrpc: '2.0', id: 1, method, params: { name: 'a' } })
      expect(await response.text()).toContain('-32601')
    }
  })

  it('hides a prompt from the list, and answers as if there were none', async () => {
    const secret = vi.fn(() => 'secret')
    const { url, log } = await startServer((mcp) => {
      mcp.prompt('open', {}, () => 'open')
      mcp.prompt(
        'hidden',
        { visible: async () => useAuthorization().credentials() === 'admin' },
        secret,
      )
      mcp.prompt(
        'broken',
        {
          visible: () => {
            throw new Error('hunter2')
          },
        },
        secret,
      )
    })
    const admin = await connect(url, { headers: { authorization: 'Bearer admin' } })
    const ada = await connect(url, { headers: { authorization: 'Bearer ada' } })
    const names = async (client: typeof ada) =>
      (await client.listPrompts()).prompts.map((prompt) => prompt.name)

    expect(await names(admin)).toEqual(['open', 'hidden'])
    expect(await names(ada)).toEqual(['open'])
    expect(log.error).toHaveBeenCalledTimes(2)
    expect(log.error.mock.calls[0][0]).toContain('prompt "broken"')

    const failures: string[] = []
    for (const name of ['hidden', 'broken', 'missing']) {
      const error = await ada.getPrompt({ name }).catch((error_) => error_)
      expect(error).toMatchObject({ code: INVALID_PARAMS })
      failures.push(error.message.replace(name, '?'))
    }
    expect(new Set(failures).size).toBe(1)
    expect(secret).not.toHaveBeenCalled()
    expect((await admin.getPrompt({ name: 'hidden' })).messages).toEqual([message('secret')])
  })

  it('tells about an expected error, and logs nothing', async () => {
    const { url, log } = await startServer(
      (mcp) => {
        mcp.prompt('full', {}, () => {
          throw new McpToolError('The day is full', { code: 'DAY_FULL', data: { next: 'Monday' } })
        })
        mcp.prompt('refused', {}, async () => {
          throw new HttpError(403, 'Not for you')
        })
        mcp.prompt('returned', {}, () => new HttpError(404, 'No such animal'))
        mcp.prompt('own', {}, () => {
          throw new RangeError('hunter2')
        })
      },
      {
        errorText: (error) =>
          error instanceof RangeError ? `Refused in ${useMcpCall().prompt}` : undefined,
      },
    )
    const client = await connect(url)
    const texts = {
      full: 'DAY_FULL: The day is full\n{"next":"Monday"}',
      refused: 'Not for you',
      returned: 'No such animal',
      own: 'Refused in own',
    }
    for (const [name, text] of Object.entries(texts)) {
      const error = await client.getPrompt({ name }).catch((error_) => error_)
      expect(error.code).toBe(INVALID_PARAMS)
      expect(error.message).toContain(text)
    }
    expect(log.error).not.toHaveBeenCalled()
  })

  it('keeps an unexpected error in the log, and a result that is no text', async () => {
    const secret = new Error('password=hunter2')
    const { url, log } = await startServer((mcp) => {
      const results = {
        object: { password: 'hunter2' },
        nothing: undefined,
        ready: mcpResult({ content: [{ type: 'text', text: 'hunter2' }] }),
      }
      for (const [name, result] of Object.entries(results)) {
        mcp.prompt(name, {}, () => result)
      }
      mcp.prompt('throws', {}, () => {
        throw secret
      })
    })
    const client = await connect(url)
    for (const name of ['object', 'nothing', 'ready', 'throws']) {
      log.error.mockClear()
      const error = await client.getPrompt({ name }).catch((error_) => error_)
      expect(error.code).toBe(INTERNAL_ERROR)
      expect(error.message).toContain('Internal error')
      expect(error.message).not.toContain('hunter2')
      expect(log.error).toHaveBeenCalledTimes(1)
      expect(log.error.mock.calls[0][0]).toContain(`prompt "${name}"`)
    }
    expect(log.error.mock.calls[0][1]).toBe(secret)
  })

  it('is an event of its own, apart from a tool of the same name', async () => {
    const seen: unknown[] = []
    const see = () => {
      const { tool, prompt, input } = useMcpCall()
      seen.push({ tool, prompt, input })
      return [current().get(eventTypeKey), current().parent?.get(eventTypeKey)].join(' in ')
    }
    const { url } = await startServer((mcp) => {
      mcp.tool('same', { inputSchema: NO_INPUT }, see)
      mcp.prompt('same', {}, see)
    })
    const client = await connect(url)

    expect((await client.getPrompt({ name: 'same' })).messages).toEqual([message('mcp in http')])
    expect((await client.callTool({ name: 'same' })).content).toEqual([
      { type: 'text', text: 'mcp in http' },
    ])
    expect(seen).toEqual([
      { tool: '', prompt: 'same', input: {} },
      { tool: 'same', prompt: undefined, input: {} },
    ])
  })
})
