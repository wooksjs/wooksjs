import type { AddressInfo } from 'net'

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { Client as OldClient } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport as OldTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { createHttpApp } from '@wooksjs/event-http'
import type { TWooksHttpOptions, WooksHttp } from '@wooksjs/event-http'
import { afterEach, vi } from 'vitest'
import type { Mock } from 'vitest'
import { Wooks } from 'wooks'

import { createMcpApp } from '../mcp-adapter'
import type { WooksMcp } from '../mcp-adapter'
import type { TWooksMcpOptions } from '../types'

export const NO_INPUT = { type: 'object' as const }

const cleanups: Array<() => unknown> = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) {
    await cleanup()
  }
})

type TLevel = 'fatal' | 'error' | 'warn' | 'log' | 'info' | 'debug' | 'trace'

function createTestLogger(): Record<TLevel, Mock> {
  return {
    fatal: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    log: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    trace: vi.fn(),
  }
}

export interface TTestServer {
  url: string
  http: WooksHttp
  mcp: WooksMcp
  log: Record<TLevel, Mock>
}

/** A real HTTP server on a free port, with the MCP endpoint at `/mcp`. */
export async function startServer(
  setup: (mcp: WooksMcp, http: WooksHttp) => void,
  opts?: Partial<TWooksMcpOptions>,
  handle?: (mcp: WooksMcp) => unknown,
  httpOpts: TWooksHttpOptions = {},
): Promise<TTestServer> {
  const log = createTestLogger()
  const wooks = new Wooks({ logger: log })
  const http = createHttpApp(httpOpts, wooks)
  const mcp = createMcpApp({ name: 'Test app', version: '1.2.3', ...opts }, http)
  setup(mcp, http)
  http.all('/mcp', () => (handle ? handle(mcp) : mcp.handle()))
  await http.listen({ port: 0, host: '127.0.0.1' })
  const server = http.getServer()!
  cleanups.push(() => {
    server.closeAllConnections()
    return http.close()
  })
  const { port } = server.address() as AddressInfo
  return { url: `http://127.0.0.1:${port}/mcp`, http, mcp, log }
}

/** The part of the clients of both packages that the tests use. */
export interface TTestClient {
  callTool: Client['callTool']
  listTools: Client['listTools']
  getPrompt: Client['getPrompt']
  listPrompts: Client['listPrompts']
  close: () => Promise<void>
  getInstructions: () => string | undefined
  getServerCapabilities: Client['getServerCapabilities']
  getServerVersion: () => { name: string; version: string } | undefined
  protocol: string | undefined
}

export interface TTestClientOptions {
  headers?: Record<string, string>
}

type TConnect = (url: string, opts?: TTestClientOptions) => Promise<TTestClient>

function connectOfficial(mode: 'legacy' | { pin: string }): TConnect {
  return async (url, opts) => {
    const client = new Client(
      { name: 'test-client', version: '9.9.9' },
      { versionNegotiation: { mode } },
    )
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: opts?.headers } }),
    )
    cleanups.push(() => client.close())
    return Object.assign(client, { protocol: client.getNegotiatedProtocolVersion() })
  }
}

const connectOld: TConnect = async (url, opts) => {
  const client = new OldClient({ name: 'test-client', version: '9.9.9' })
  const transport = new OldTransport(new URL(url), { requestInit: { headers: opts?.headers } })
  await client.connect(transport as any)
  cleanups.push(() => client.close())
  return {
    // here the options are the third argument
    callTool: (params: any, options: any) => client.callTool(params, undefined, options),
    listTools: () => client.listTools(),
    getPrompt: (params: any, options: any) => client.getPrompt(params, options),
    listPrompts: () => client.listPrompts(),
    close: () => client.close(),
    getInstructions: () => client.getInstructions(),
    getServerCapabilities: () => client.getServerCapabilities(),
    getServerVersion: () => client.getServerVersion(),
    protocol: transport.protocolVersion,
  } as unknown as TTestClient
}

export const MODERN = '2026-07-28'
export const LEGACY = '2025-11-25'

export const connectModern = connectOfficial({ pin: MODERN })

/** Every client an assistant may use: official 2.x in both protocol eras, and official 1.x. */
export const clients: Array<{ name: string; protocol: string; connect: TConnect }> = [
  { name: 'client 2.x, 2026-07-28', protocol: MODERN, connect: connectModern },
  { name: 'client 2.x, 2025-11-25', protocol: LEGACY, connect: connectOfficial('legacy') },
  { name: 'sdk 1.x', protocol: LEGACY, connect: connectOld },
]

/** A request of the 2025-11-25 era, written by hand. */
export function post(url: string, body: unknown, init?: RequestInit): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    ...init,
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(init?.headers as Record<string, string>),
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

export const callOf = (name: string, args?: unknown, _meta?: unknown) => ({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/call',
  params: { name, arguments: args, _meta },
})
