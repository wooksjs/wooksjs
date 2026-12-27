import { request as httpRequest } from 'http'

import { HttpError, useRequest, useResponse, useRouteParams } from '@wooksjs/event-http'
import { replaceContextInjector, resetContextInjector, ContextInjector } from '@wooksjs/event-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useMcpCall } from '..'
import type { WooksMcp } from '..'
import { callOf, connectModern, NO_INPUT, post, startServer } from './server'

const echo = (mcp: WooksMcp) =>
  mcp.tool('echo', { inputSchema: NO_INPUT }, () => useMcpCall().input)

/** The messages of an answer, whether it is JSON or an event stream. */
async function messagesOf(response: Response): Promise<any[]> {
  const body = await response.text()
  if (response.headers.get('content-type')?.includes('text/event-stream')) {
    return body
      .split('\n')
      .filter((line) => line.startsWith('data: '))
      .map((line) => JSON.parse(line.slice(6)))
  }
  return [JSON.parse(body)]
}

describe('HTTP', () => {
  it.each(['GET', 'DELETE', 'PUT', 'OPTIONS'])('refuses %s', async (method) => {
    const { url } = await startServer(echo)
    const response = await fetch(url, { method, headers: { accept: 'text/event-stream' } })
    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('POST')
    expect(await response.text()).toContain('Send JSON-RPC messages with POST')
  })

  it('refuses the Origin of a page that is not allowed', async () => {
    const { url } = await startServer(echo, { allowedOrigins: ['https://Chat.example.com'] })
    const statusFor = async (origin?: string) =>
      (await post(url, callOf('echo'), { headers: origin ? { origin } : {} })).status

    expect(await statusFor()).toBe(200)
    expect(await statusFor('https://chat.example.com')).toBe(200)
    expect(await statusFor('http://chat.example.com')).toBe(403)
    expect(await statusFor('https://chat.example.com.evil.com')).toBe(403)
    expect(await statusFor('null')).toBe(403)
  })

  it.each<[string, '*' | string[]]>([
    ['*', '*'],
    ['a list with *', ['*']],
  ])('takes every Origin for %s', async (_what, allowedOrigins) => {
    const { url } = await startServer(echo, { allowedOrigins })
    for (const origin of ['https://chat.example.com', 'null']) {
      const response = await post(url, callOf('echo'), { headers: { origin } })
      expect(response.status).toBe(200)
    }
  })

  it('refuses every Origin without allowedOrigins', async () => {
    const { url } = await startServer(echo)
    const { origin } = new URL(url)
    const response = await post(url, callOf('echo'), { headers: { origin } })
    expect(response.status).toBe(403)
  })

  it('keeps the cache-control that the app has by default', async () => {
    const { url } = await startServer(echo, {}, undefined, {
      defaultHeaders: { 'cache-control': 'no-store' },
    })
    const response = await post(url, callOf('echo'))
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('applies the body limits of the request', async () => {
    const { url } = await startServer(echo, {}, (mcp) => {
      useRequest().setMaxInflated(1000)
      return mcp.handle()
    })
    expect((await post(url, callOf('echo', { a: 'x'.repeat(100) }))).status).toBe(200)
    expect((await post(url, callOf('echo', { a: 'x'.repeat(2000) }))).status).toBe(413)
  })

  it('has no smaller limit of its own', async () => {
    const { url } = await startServer(
      (mcp) =>
        mcp.tool('size', { inputSchema: NO_INPUT }, () =>
          String(useMcpCall<{ a: string }>().input.a.length),
        ),
      {},
    )
    const response = await post(url, callOf('size', { a: 'x'.repeat(5_000_000) }))
    const [message] = await messagesOf(response)
    expect(message.result.content[0].text).toBe('5000000')
  })

  it('leaves malformed requests to the protocol', async () => {
    const { url, log } = await startServer(echo)
    expect((await post(url, '{"jsonrpc":')).status).toBe(400)
    expect((await post(url, '')).status).toBe(400)
    const xml = { headers: { 'content-type': 'text/xml' } }
    expect((await post(url, callOf('echo'), xml)).status).toBe(415)
    const [noObject] = await messagesOf(await post(url, callOf('echo', [1])))
    expect(noObject.error.code).toBe(-32602)
    expect(log.error).not.toHaveBeenCalled()
    expect(log.warn).not.toHaveBeenCalled()
  })

  it('refuses a subscription at once: the list of tools does not change', async () => {
    const { url } = await startServer(echo)
    const response = await post(
      url,
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'subscriptions/listen',
        params: {
          notifications: { toolsListChanged: true },
          _meta: {
            'io.modelcontextprotocol/protocolVersion': '2026-07-28',
            'io.modelcontextprotocol/clientInfo': { name: 'c', version: '1' },
            'io.modelcontextprotocol/clientCapabilities': {},
          },
        },
      },
      {
        headers: {
          'mcp-protocol-version': '2026-07-28',
          'mcp-method': 'subscriptions/listen',
        },
      },
    )
    const [message] = await messagesOf(response)
    expect(message.error.message).toMatch(/limit/i)
  })

  it('lets the route refuse the request, and its headers stay', async () => {
    const { url } = await startServer(echo, {}, (mcp) => {
      if (!useRequest().headers.authorization) {
        useResponse().setHeader('www-authenticate', 'Bearer')
        throw new HttpError(401)
      }
      useResponse().setHeader('x-app', 'yes')
      return mcp.handle()
    })
    const refused = await post(url, callOf('echo'))
    expect(refused.status).toBe(401)
    expect(refused.headers.get('www-authenticate')).toBe('Bearer')
    const accepted = await post(url, callOf('echo'), { headers: { authorization: 'Bearer a' } })
    expect(accepted.status).toBe(200)
    expect(accepted.headers.get('x-app')).toBe('yes')
  })

  describe('authorize', () => {
    const challenge = 'Bearer error="insufficient_scope", scope="write"'
    const refuse = vi.fn(async () => {
      useResponse().setHeader('www-authenticate', challenge)
      throw new HttpError(403, 'More rights needed')
    })
    const handler = vi.fn(() => 'saved')
    const setup = (mcp: WooksMcp) => {
      echo(mcp)
      mcp.tool('save', { inputSchema: NO_INPUT, authorize: refuse }, handler)
      mcp.tool(
        'hidden',
        { inputSchema: NO_INPUT, visible: () => false, authorize: refuse },
        handler,
      )
      mcp.tool(
        'broken',
        {
          inputSchema: NO_INPUT,
          authorize: () => {
            throw new Error('hunter2')
          },
        },
        handler,
      )
    }

    beforeEach(() => vi.clearAllMocks())

    it('answers the request with its error', async () => {
      const { url } = await startServer(setup)
      const response = await post(url, callOf('save'))
      expect(response.status).toBe(403)
      expect(response.headers.get('www-authenticate')).toBe(challenge)
      expect(await response.json()).toMatchObject({ message: 'More rights needed' })
      expect(handler).not.toHaveBeenCalled()
    })

    // the protocol's own server is more tolerant: it must never run what was not checked here
    it.each([
      ['a byte order mark', `\uFEFF${JSON.stringify(callOf('save'))}`],
      ['a batch', JSON.stringify([callOf('save')])],
      ['no JSON', '{"jsonrpc":"2.0",'],
      ['no message', '"tools/call"'],
      ['nothing', ''],
    ])('cannot be passed by: %s', async (_, body) => {
      let status: number | undefined
      const { url } = await startServer(setup, {}, async (mcp) => {
        const answer = await mcp.handle()
        status = useResponse().status
        return answer
      })
      const response = await post(url, body)
      expect(response.status).toBe(400)
      // code around it, such as an access log, sees the refusal too
      expect(status).toBe(400)
      expect(await response.json()).toMatchObject({ jsonrpc: '2.0', id: null, error: {} })
      expect(handler).not.toHaveBeenCalled()
    })

    it('cannot be passed by a visible() that fails once', async () => {
      const visible = vi
        .fn(() => true)
        .mockImplementationOnce(() => {
          throw new HttpError(503)
        })
      const { url } = await startServer((mcp) => {
        mcp.tool('save', { inputSchema: NO_INPUT, visible, authorize: refuse }, handler)
      })
      const [message] = await messagesOf(await post(url, callOf('save')))
      expect(message).toMatchObject({ error: { message: 'There is no tool "save"' } })
      expect((await post(url, callOf('save'))).status).toBe(403)
      expect(visible).toHaveBeenCalledTimes(2)
      expect(handler).not.toHaveBeenCalled()
    })

    it('is asked only for a call of a tool that the user can see', async () => {
      const { url } = await startServer(setup)
      const list = { jsonrpc: '2.0', id: 1, method: 'tools/list' }
      for (const message of [list, callOf('hidden'), callOf('missing'), callOf('echo')]) {
        expect((await post(url, message)).status).toBe(200)
      }
      expect(refuse).not.toHaveBeenCalled()
    })

    it('hides an unexpected error', async () => {
      const { url, log } = await startServer(setup)
      const response = await post(url, callOf('broken'))
      expect(response.status).toBe(500)
      expect(await response.text()).not.toContain('hunter2')
      expect(log.error).toHaveBeenCalled()
      expect(handler).not.toHaveBeenCalled()
    })
  })

  it('answers with JSON, or with a stream as soon as there is progress', async () => {
    const { url } = await startServer((mcp) => {
      echo(mcp)
      mcp.tool('long', { inputSchema: NO_INPUT }, () => {
        useMcpCall().progress(1)
        return 'done'
      })
    })
    const types: Array<string | null> = []
    const client = await connectModern(url, {})
    const transport = (client as any).transport
    const original = transport._fetch ?? fetch
    transport._fetch = async (...args: Parameters<typeof fetch>) => {
      const response = await original(...args)
      types.push(response.headers.get('content-type'))
      return response
    }
    await client.callTool({ name: 'echo' })
    await client.callTool({ name: 'long' }, { onprogress: () => undefined } as any)
    expect(types[0]).toContain('application/json')
    expect(types[1]).toContain('text/event-stream')
  })

  it('sends progress while the tool still runs', async () => {
    let finish!: () => void
    const { url } = await startServer((mcp) =>
      mcp.tool('long', { inputSchema: NO_INPUT }, async () => {
        useMcpCall().progress(1, 2)
        await new Promise<void>((resolve) => {
          finish = resolve
        })
        return 'done'
      }),
    )
    const response = await post(url, callOf('long', {}, { progressToken: 'p' }))
    const reader = response.body!.getReader()
    const decoder = new TextDecoder()
    let received = ''
    while (!received.includes('notifications/progress')) {
      received += decoder.decode((await reader.read()).value)
    }
    expect(received).not.toContain('done')
    finish()
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      received += decoder.decode(part.value)
    }
    expect(received).toContain('done')
  })

  it('aborts the signal when the connection ends', async () => {
    const reasons: unknown[] = []
    const started = vi.fn()
    const { url, log } = await startServer((mcp) =>
      mcp.tool('forever', { inputSchema: NO_INPUT }, () => {
        const { signal } = useMcpCall()
        started()
        return new Promise((_, reject) => {
          signal.addEventListener('abort', () => {
            reasons.push(signal.reason.name)
            reject(signal.reason)
          })
        })
      }),
    )
    const req = httpRequest(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
    })
    req.on('error', () => undefined)
    req.end(JSON.stringify(callOf('forever')))
    await vi.waitFor(() => expect(started).toHaveBeenCalled())
    req.destroy()
    await vi.waitFor(() => expect(reasons).toEqual(['AbortError']))
    expect(log.error).not.toHaveBeenCalled()
  })

  it('does not abort the signal of a call that finished', async () => {
    let signal!: AbortSignal
    const { url } = await startServer((mcp) =>
      mcp.tool('quick', { inputSchema: NO_INPUT }, () => {
        signal = useMcpCall().signal
        return 'ok'
      }),
    )
    await (await post(url, callOf('quick'))).text()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(signal.aborted).toBe(false)
  })

  it('works through an in-process fetch', async () => {
    const { http } = await startServer(echo)
    const response = await http.fetch(
      new Request('http://localhost/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify(callOf('echo', { a: 1 })),
      }),
    )
    const [message] = await messagesOf(response!)
    expect(message.result.structuredContent).toEqual({ a: 1 })
  })

  it('reads the params of the route in a tool', async () => {
    const { url } = await startServer((mcp, http) => {
      mcp.tool('tenant', { inputSchema: NO_INPUT }, () => useRouteParams().params)
      http.post('/mcp/:tenant', () => mcp.handle())
    })
    const [message] = await messagesOf(await post(`${url}/acme`, callOf('tenant')))
    expect(message.result.structuredContent).toEqual({ tenant: 'acme' })
  })
})

describe('registration', () => {
  it('refuses what an assistant could not use', async () => {
    const { mcp } = await startServer(echo)
    const add = (name: string, inputSchema: any, more?: object) => () =>
      mcp.tool(name, { inputSchema, ...more }, () => '')
    expect(add('echo', NO_INPUT)).toThrow(/"echo" is already registered/)
    expect(add('a', { type: 'array' })).toThrow(/"a".*inputSchema.*object/)
    expect(add('a', undefined)).toThrow(/inputSchema/)
    expect(add('a', NO_INPUT, { outputSchema: { type: 'string' } })).toThrow(/outputSchema/)
    expect(add('two words', NO_INPUT)).toThrow(/name/)
    expect(add('', NO_INPUT)).toThrow(/name/)
    expect(add('a', NO_INPUT)).not.toThrow()
  })

  it('checks the names of prompts apart from those of tools', async () => {
    const { mcp } = await startServer(echo)
    const add = (name: string) => () => mcp.prompt(name, {}, () => '')
    expect(add('echo')).not.toThrow()
    expect(add('echo')).toThrow(/prompt "echo" is already registered/)
    expect(add('two words')).toThrow(/"two words" is not a name for a prompt/)
  })

  it('refuses to handle anything but an HTTP request', async () => {
    const { mcp } = await startServer(echo)
    await expect(mcp.handle()).rejects.toThrow('No active event context')
  })
})

describe('observability', () => {
  afterEach(() => resetContextInjector())

  it('starts an event of the kind "mcp" and names the tool', async () => {
    const seen: unknown[] = []
    class Spy extends ContextInjector<string> {
      override with(name: string, attributes: any, cb?: any) {
        seen.push([name, attributes])
        return (cb ?? attributes)()
      }

      override hook(...args: unknown[]) {
        seen.push(args)
      }
    }
    const { url } = await startServer(echo)
    replaceContextInjector(new Spy())
    await (await post(url, callOf('echo'))).text()
    expect(seen).toEqual([
      ['Event:start', { eventType: 'http' }],
      ['POST', 'Handler:routed', '/mcp'],
      ['Event:start', { eventType: 'mcp' }],
      ['MCP', 'Handler:routed', 'echo'],
    ])

    seen.length = 0
    const { url: other } = await startServer((mcp) => mcp.prompt('echo', {}, () => 'text'))
    await (await post(other, { ...callOf('echo'), method: 'prompts/get' })).text()
    // not the route of the tool with the same name
    expect(seen.slice(2)).toEqual([
      ['Event:start', { eventType: 'mcp' }],
      ['MCP', 'Handler:routed', 'prompt:echo'],
    ])
  })
})
