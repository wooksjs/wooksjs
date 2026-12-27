import {
  HttpError,
  useAuthorization,
  useRequest,
  useResponse,
  useRouteParams,
} from '@wooksjs/event-http'
import { current, eventTypeKey, key, useLogger } from '@wooksjs/event-core'
import { describe, expect, it, vi } from 'vitest'

import { McpToolError, mcpResult, useMcpCall } from '..'
import { clients, LEGACY, MODERN, NO_INPUT, startServer } from './server'

const text = (value: string) => [{ type: 'text', text: value }]

/** Asks the user for one more right, as OAuth describes it. */
function needsWrite() {
  if (useAuthorization().credentials() !== 'write') {
    useResponse().setHeader(
      'www-authenticate',
      'Bearer error="insufficient_scope", scope="animals:write"',
    )
    throw new HttpError(403)
  }
}

describe.each(clients)('$name', ({ connect, protocol }) => {
  it('names the app and its instructions, which may depend on the request', async () => {
    const instructions = vi.fn(async () => `For ${useAuthorization().credentials()}`)
    const { url } = await startServer((mcp) => mcp.tool('a', { inputSchema: NO_INPUT }, () => ''), {
      instructions,
    })

    const client = await connect(url, { headers: { authorization: 'Bearer ada' } })

    expect(client.protocol).toBe(protocol)
    expect(client.getServerVersion()).toMatchObject({ name: 'Test app', version: '1.2.3' })
    expect(client.getInstructions()).toBe('For ada')

    instructions.mockClear()
    await client.callTool({ name: 'a' })
    expect(instructions).not.toHaveBeenCalled()
  })

  it('lists a tool as it was described', async () => {
    const tool = {
      title: 'Find animals',
      description: 'Finds animals by name.',
      inputSchema: {
        type: 'object' as const,
        properties: { name: { type: 'string', description: 'A part of it' } },
        required: ['name'],
      },
      outputSchema: { type: 'object' as const, properties: { found: { type: 'number' } } },
      annotations: { readOnlyHint: true },
      _meta: { 'example.com/group': 'animals' },
    }
    const { url } = await startServer((mcp) =>
      mcp.tool('find_animals', { ...tool, visible: () => true }, () => ({ found: 0 })),
    )

    const { tools } = await (await connect(url)).listTools()

    expect(tools).toHaveLength(1)
    expect(tools[0]).toMatchObject({ name: 'find_animals', ...tool })
    expect(tools[0]).not.toHaveProperty('visible')
  })

  it('passes the input as sent, always as an object', async () => {
    const inputs: unknown[] = []
    const { url } = await startServer((mcp) =>
      mcp.tool('save', { inputSchema: { type: 'object', required: ['name'] } }, () => {
        const { tool, input } = useMcpCall<{ name: string }>()
        inputs.push([tool, input])
      }),
    )
    const client = await connect(url)

    await client.callTool({ name: 'save', arguments: { name: 5, list: [{ a: null }] } })
    await client.callTool({ name: 'save' })

    expect(inputs).toEqual([
      ['save', { name: 5, list: [{ a: null }] }],
      ['save', {}],
    ])
  })

  it('answers with what the handler returns', async () => {
    class Animal {
      name = 'Rex'
      born = new Date(0)
    }
    const { url } = await startServer((mcp) => {
      const add = (name: string, result: unknown) =>
        mcp.tool(name, { inputSchema: NO_INPUT }, () => result)
      add('object', { total: 1, at: new Date(0) })
      add('instance', new Animal())
      add('own_json', { secret: 1, toJSON: () => ({ total: 3 }) })
      add('tagged', { total: 4, [Symbol('source')]: 'cache' })
      add('async', Promise.resolve({ total: 2 }))
      add('string', 'Saved')
      add('nothing', undefined)
      add('null', null)
      add('array', [1, 2])
      add('number', 7)
      add('ready', mcpResult({ content: [{ type: 'image', data: 'AAAA', mimeType: 'image/png' }] }))
    })
    const client = await connect(url)
    const call = async (name: string) => {
      const { content, structuredContent, isError } = await client.callTool({ name })
      expect(isError).toBeFalsy()
      return { content, structuredContent }
    }

    expect(await call('object')).toEqual({
      content: text('{"total":1,"at":"1970-01-01T00:00:00.000Z"}'),
      structuredContent: { total: 1, at: '1970-01-01T00:00:00.000Z' },
    })
    expect((await call('instance')).structuredContent).toEqual({
      name: 'Rex',
      born: '1970-01-01T00:00:00.000Z',
    })
    // WHY: a plain object is sent without a copy, but not one that has its own JSON
    expect(await call('own_json')).toEqual({
      content: text('{"total":3}'),
      structuredContent: { total: 3 },
    })
    expect((await call('tagged')).structuredContent).toEqual({ total: 4 })
    expect(await call('async')).toEqual({
      content: text('{"total":2}'),
      structuredContent: { total: 2 },
    })
    expect(await call('string')).toEqual({ content: text('Saved') })
    expect(await call('nothing')).toEqual({ content: text('') })
    expect(await call('null')).toEqual({ content: text('null') })
    expect(await call('array')).toEqual({ content: text('[1,2]') })
    expect(await call('number')).toEqual({ content: text('7') })
    expect(await call('ready')).toEqual({
      content: [{ type: 'image', data: 'AAAA', mimeType: 'image/png' }],
    })
  })

  it('tells the assistant about an expected error, and logs nothing', async () => {
    const { url, log } = await startServer((mcp) => {
      const add = (name: string, handler: () => unknown) =>
        mcp.tool(name, { inputSchema: NO_INPUT }, handler)
      add('plain', () => {
        throw new McpToolError('The day is full')
      })
      add('full', () => {
        throw new McpToolError('The day is full', { code: 'DAY_FULL', data: { next: 'Monday' } })
      })
      add('http', async () => {
        throw new HttpError(404, 'No such animal')
      })
      add('http-code', () => {
        throw new HttpError(409, { message: 'Name taken', code: 'NAME_TAKEN' })
      })
      add('http-empty', () => {
        throw new HttpError(403)
      })
      add('returned', () => new HttpError(400, 'Not a day'))
    })
    const client = await connect(url)
    const call = async (name: string) => {
      const { content, isError } = await client.callTool({ name })
      expect(isError).toBe(true)
      return content
    }

    expect(await call('plain')).toEqual(text('The day is full'))
    expect(await call('full')).toEqual([
      ...text('DAY_FULL: The day is full'),
      ...text('{"next":"Monday"}'),
    ])
    expect(await call('http')).toEqual(text('No such animal'))
    expect(await call('http-code')).toEqual(text('NAME_TAKEN: Name taken'))
    expect(await call('http-empty')).toEqual(text('Forbidden'))
    expect(await call('returned')).toEqual(text('Not a day'))
    expect(log.error).not.toHaveBeenCalled()
  })

  it('keeps an unexpected error in the log', async () => {
    const secret = new Error('password=hunter2')
    const circular: Record<string, unknown> = { password: 'hunter2' }
    circular.self = circular
    const { url, log } = await startServer((mcp) => {
      const add = (name: string, handler: () => unknown) =>
        mcp.tool(name, { inputSchema: NO_INPUT }, handler)
      add('throws', () => {
        throw secret
      })
      add('http-500', () => {
        throw new HttpError(503, 'db1.internal is down: hunter2')
      })
      add('not-an-error', () => {
        throw 'hunter2'
      })
      add('no-json', () => circular)
      add('bad-result', () => mcpResult({ content: [{ type: 'hunter2' }] } as any))
    })
    const client = await connect(url)

    for (const name of ['throws', 'http-500', 'not-an-error', 'no-json', 'bad-result']) {
      log.error.mockClear()
      const result = await client.callTool({ name })
      expect(result.isError).toBe(true)
      expect(result.content).toEqual(text('Internal error'))
      expect(log.error).toHaveBeenCalledTimes(1)
      expect(log.error.mock.calls[0][0]).toContain(name)
    }
    log.error.mockClear()
    await client.callTool({ name: 'throws' })
    expect(log.error.mock.calls[0][1]).toBe(secret)
  })

  it('asks errorText first, in the context of the call', async () => {
    class Refusal extends Error {}
    const { url, log } = await startServer(
      (mcp) => {
        mcp.tool('refuse', { inputSchema: NO_INPUT }, () => {
          throw new Refusal('no')
        })
        mcp.tool('fail', { inputSchema: NO_INPUT }, () => {
          throw new Error('hunter2')
        })
        mcp.tool('broken-map', { inputSchema: NO_INPUT }, () => {
          throw new RangeError('hunter2')
        })
      },
      {
        errorText: (error) => {
          if (error instanceof RangeError) {
            throw new TypeError('hunter3')
          }
          return error instanceof Refusal ? `Refused in ${useMcpCall().tool}` : undefined
        },
      },
    )
    const client = await connect(url)

    const refused = await client.callTool({ name: 'refuse' })
    expect(refused).toMatchObject({ isError: true, content: text('Refused in refuse') })
    expect(log.error).not.toHaveBeenCalled()
    for (const name of ['fail', 'broken-map']) {
      expect((await client.callTool({ name })).content).toEqual(text('Internal error'))
    }
  })

  it('hands an unexpected error to logError in place of the log, in the context of the call', async () => {
    const lines: string[] = []
    const { url, log } = await startServer(
      (mcp) => {
        mcp.tool('fail', { inputSchema: NO_INPUT }, () => {
          throw new RangeError('hunter2')
        })
        mcp.tool('refuse', { inputSchema: NO_INPUT }, () => {
          throw new McpToolError('no')
        })
        const visible = () => {
          throw new SyntaxError('hunter2')
        }
        mcp.tool('broken', { inputSchema: NO_INPUT, visible }, () => 'x')
        mcp.tool('unsaved', { inputSchema: NO_INPUT }, () => {
          throw new Error('unsaved')
        })
        mcp.tool('unlogged', { inputSchema: NO_INPUT }, () => {
          throw new Error('unlogged')
        })
      },
      {
        logError: (error, message) => {
          if ((error as Error).message === 'unlogged') {
            throw new Error('hunter3')
          }
          if ((error as Error).message === 'unsaved') {
            return Promise.reject(new Error('no database'))
          }
          const agent = useRequest().headers['x-user'] as string
          lines.push(`${message}: ${(error as Error).name} (${agent})`)
        },
      },
    )
    const client = await connect(url, { headers: { 'x-user': 'ada' } })

    expect((await client.callTool({ name: 'fail' })).content).toEqual(text('Internal error'))
    expect(lines).toEqual(['Uncaught error in the tool "fail": RangeError (ada)'])
    await client.callTool({ name: 'refuse' })
    expect(lines).toHaveLength(1)
    await client.listTools()
    expect(lines[1]).toBe('The tool "broken" is hidden, visible() failed: SyntaxError (ada)')
    expect(log.error).not.toHaveBeenCalled()

    // a mistake in logError itself is no answer for the assistant, and is not lost
    expect((await client.callTool({ name: 'unlogged' })).content).toEqual(text('Internal error'))
    expect(log.error).toHaveBeenCalledTimes(1)
    expect(log.error.mock.calls[0][0]).toContain('logError')
    expect((await client.callTool({ name: 'unsaved' })).content).toEqual(text('Internal error'))
    expect(log.error).toHaveBeenCalledTimes(2)
  })

  it('hides a tool from the list and from calls', async () => {
    const secret = vi.fn(() => 'secret')
    const admin = async () => useAuthorization().credentials() === 'admin'
    const { url, log } = await startServer((mcp) => {
      mcp.tool('open', { inputSchema: NO_INPUT }, () => 'open')
      mcp.tool('hidden', { inputSchema: NO_INPUT, visible: admin }, secret)
      mcp.tool(
        'refused',
        {
          inputSchema: NO_INPUT,
          visible: () => {
            throw new HttpError(403)
          },
        },
        secret,
      )
      mcp.tool(
        'broken',
        {
          inputSchema: NO_INPUT,
          visible: () => {
            throw new Error('hunter2')
          },
        },
        secret,
      )
    })
    const names = async (user: string) => {
      const client = await connect(url, { headers: { authorization: `Bearer ${user}` } })
      return (await client.listTools()).tools.map((tool) => tool.name)
    }

    expect(await names('admin')).toEqual(['open', 'hidden'])
    expect(await names('ada')).toEqual(['open'])
    // the broken check of each of the two lists; a refusal is not worth a line in the log
    expect(log.error).toHaveBeenCalledTimes(2)

    const client = await connect(url, { headers: { authorization: 'Bearer ada' } })
    const failures: string[] = []
    for (const name of ['hidden', 'refused', 'broken', 'missing']) {
      const error = await client.callTool({ name }).catch((error_) => error_)
      expect(error).toMatchObject({ code: -32602 })
      failures.push(error.message.replace(name, '?'))
    }
    expect(new Set(failures).size).toBe(1)
    expect(secret).not.toHaveBeenCalled()
  })

  it('refuses the request itself when authorize throws', async () => {
    const handler = vi.fn(() => 'saved')
    const { url } = await startServer((mcp) => {
      mcp.tool('read', { inputSchema: NO_INPUT }, () => 'read')
      mcp.tool('save', { inputSchema: NO_INPUT, authorize: needsWrite }, handler)
    })
    const reader = await connect(url, { headers: { authorization: 'Bearer read' } })
    const writer = await connect(url, { headers: { authorization: 'Bearer write' } })

    expect((await reader.listTools()).tools.map((tool) => tool.name)).toEqual(['read', 'save'])
    expect((await reader.callTool({ name: 'read' })).content).toEqual(text('read'))
    // client 2.x reads the scope from the header; with a login of its own it would ask the user for it
    await expect(reader.callTool({ name: 'save' })).rejects.toThrow(/insufficient scope|forbidden/i)
    expect(handler).not.toHaveBeenCalled()
    expect((await writer.callTool({ name: 'save' })).content).toEqual(text('saved'))
  })

  it('runs each call as an event of its own, a child of the request', async () => {
    const ownKey = key<string>('own')
    let waiting = 0
    let release!: () => void
    const everybody = new Promise<void>((resolve) => {
      release = resolve
    })
    const { url } = await startServer((mcp) =>
      mcp.tool('who', { inputSchema: NO_INPUT }, async () => {
        const { input } = useMcpCall<{ id: string }>()
        current().set(ownKey, input.id)
        if (++waiting === 4) {
          release()
        }
        await everybody
        useLogger().debug('still here')
        return {
          id: useMcpCall<{ id: string }>().input.id,
          own: current().get(ownKey),
          user: useAuthorization().credentials(),
          kind: current().get(eventTypeKey),
          parent: current().parent?.get(eventTypeKey),
          params: useRouteParams().params,
        }
      }),
    )
    const ada = await connect(url, { headers: { authorization: 'Bearer ada' } })
    const bob = await connect(url, { headers: { authorization: 'Bearer bob' } })
    const call = async (client: typeof ada, id: string) =>
      (await client.callTool({ name: 'who', arguments: { id } })).structuredContent

    const results = await Promise.all([
      call(ada, '1'),
      call(bob, '2'),
      call(ada, '3'),
      call(bob, '4'),
    ])

    const common = { kind: 'mcp', parent: 'http', params: {} }
    expect(results).toEqual([
      { id: '1', own: '1', user: 'ada', ...common },
      { id: '2', own: '2', user: 'bob', ...common },
      { id: '3', own: '3', user: 'ada', ...common },
      { id: '4', own: '4', user: 'bob', ...common },
    ])
  })

  it('keeps the status of the answer, whatever the tool sets', async () => {
    const { url } = await startServer((mcp) =>
      mcp.tool('missing', { inputSchema: NO_INPUT }, () => {
        useResponse().setStatus(404)
        return 'none'
      }),
    )
    const { content } = await (await connect(url)).callTool({ name: 'missing' })
    expect(content).toEqual(text('none'))
  })

  it('reports progress to a client that asked for it', async () => {
    const { url } = await startServer((mcp) =>
      mcp.tool('long', { inputSchema: NO_INPUT }, async () => {
        const { progress } = useMcpCall()
        progress(1, 3)
        await new Promise((resolve) => setTimeout(resolve, 10))
        progress(2, 3, 'Almost')
        progress(2.5)
        return 'done'
      }),
    )
    const client = await connect(url)
    const seen: unknown[] = []

    const result = await client.callTool({ name: 'long' }, {
      onprogress: (progress: unknown) => seen.push(progress),
    } as any)

    expect(result.content).toEqual(text('done'))
    expect(seen).toEqual([
      { progress: 1, total: 3 },
      { progress: 2, total: 3, message: 'Almost' },
      { progress: 2.5 },
    ])
    expect((await client.callTool({ name: 'long' })).content).toEqual(text('done'))
  })

  it('aborts the signal of the call when the client gives up', async () => {
    const aborted = vi.fn()
    const started = vi.fn()
    const { url, log } = await startServer((mcp) =>
      mcp.tool('forever', { inputSchema: NO_INPUT }, () => {
        const { signal, progress } = useMcpCall()
        started()
        return new Promise((_, reject) => {
          signal.addEventListener('abort', () => {
            aborted()
            progress(1)
            reject(signal.reason)
          })
        })
      }),
    )
    const client = await connect(url)
    const stop = new AbortController()

    const call = client.callTool({ name: 'forever' }, { signal: stop.signal } as any)
    call.catch(() => undefined)
    await vi.waitFor(() => expect(started).toHaveBeenCalled())
    expect(aborted).not.toHaveBeenCalled()
    stop.abort()

    await expect(call).rejects.toThrow()
    if (protocol === LEGACY) {
      // it cancels with a message of its own, which a server without sessions cannot match to the
      // call: only the end of the connection stops it
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(aborted).not.toHaveBeenCalled()
      await client.close()
    }
    await vi.waitFor(() => expect(aborted).toHaveBeenCalledTimes(1))
    expect(log.error).not.toHaveBeenCalled()
  })
})

describe('clientInfo', () => {
  it.each(clients)('$name', async ({ connect, protocol }) => {
    const { url } = await startServer((mcp) =>
      mcp.tool('who', { inputSchema: NO_INPUT }, () => ({ client: useMcpCall().clientInfo })),
    )
    const { structuredContent } = await (await connect(url)).callTool({ name: 'who' })
    // the older protocol names the client only when it connects
    expect(structuredContent).toEqual(
      protocol === MODERN ? { client: { name: 'test-client', version: '9.9.9' } } : {},
    )
  })
})
