import {
  createMcpHandler,
  ProtocolError,
  ProtocolErrorCode,
  Server,
} from '@modelcontextprotocol/server'
import type { CallToolResult, ServerContext, Tool } from '@modelcontextprotocol/server'
import type { TConsoleBase } from '@prostojs/logger'
import { current, getContextInjector, run } from '@wooksjs/event-core'
import type { EventContext, EventContextOptions } from '@wooksjs/event-core'
import { HttpError, useRequest, useResponse } from '@wooksjs/event-http'
import type { IncomingHttpHeaders } from 'http'
import { WooksAdapterBase } from 'wooks'
import type { TWooksHandler, Wooks } from 'wooks'

import { createMcpContext } from './event-mcp'
import { expectedErrorTexts } from './mcp-error'
import { textResult, toCallToolResult } from './mcp-result'
import type { TMcpCall, TMcpToolOptions, TWooksMcpOptions } from './types'

/** The names every client accepts, as the protocol recommends them. */
const TOOL_NAME = /^[\w.-]{1,128}$/

/** All the assistant reads about an unexpected error. */
const UNEXPECTED = 'Internal error'

/** A message of the protocol, not checked yet. */
interface TMessage {
  method?: unknown
  params?: { name?: unknown }
}

interface TRegisteredTool {
  description: Tool
  visible: TMcpToolOptions['visible']
  authorize: TMcpToolOptions['authorize']
  handler: TWooksHandler
}

/** MCP adapter for Wooks: offers functions of the app to AI assistants as tools. */
export class WooksMcp extends WooksAdapterBase {
  protected logger: TConsoleBase
  protected eventContextOptions: EventContextOptions
  private readonly tools = new Map<string, TRegisteredTool>()
  private readonly allowedOrigins: Set<string>

  constructor(
    protected opts: TWooksMcpOptions,
    wooks?: Wooks | WooksAdapterBase,
  ) {
    super(wooks, opts.logger)
    this.logger = opts.logger || this.getLogger(`${__DYE_CYAN_BRIGHT__}[wooks-mcp]`)
    this.eventContextOptions = this.getEventContextOptions()
    const origins = opts.allowedOrigins === '*' ? ['*'] : opts.allowedOrigins
    this.allowedOrigins = new Set(origins?.map((origin) => origin.toLowerCase()))
  }

  /**
   * Registers a tool. The handler takes no arguments, `useMcpCall()` has the input. A plain object
   * that it returns is sent as data and as JSON text, a string as text.
   */
  tool<ResType = unknown>(
    name: string,
    options: TMcpToolOptions,
    handler: TWooksHandler<ResType>,
  ): void {
    const { visible, authorize, ...description } = options
    if (!TOOL_NAME.test(name)) {
      throw new Error(
        `[event-mcp] "${name}" is not a name for a tool: use 1 to 128 of A-Z a-z 0-9 _ - .`,
      )
    }
    if (this.tools.has(name)) {
      throw new Error(`[event-mcp] The tool "${name}" is already registered`)
    }
    assertObjectSchema(name, 'inputSchema', description.inputSchema)
    if (description.outputSchema) {
      assertObjectSchema(name, 'outputSchema', description.outputSchema)
    }
    this.tools.set(name, {
      description: { name, ...description } as Tool,
      visible,
      authorize,
      handler,
    })
  }

  /** The tools that the current HTTP request can see, in the order they were registered. */
  async listTools(): Promise<Tool[]> {
    const tools = [...this.tools.values()]
    const visible = await Promise.all(tools.map((tool) => this.isVisible(tool)))
    return tools.filter((_, i) => visible[i]).map((tool) => tool.description)
  }

  private isAllowedOrigin(origin: string | undefined): boolean {
    return (
      origin === undefined ||
      this.allowedOrigins.has('*') ||
      this.allowedOrigins.has(origin.toLowerCase())
    )
  }

  /**
   * Answers the current HTTP request. Call it in a route for all methods, so that a client learns
   * that only POST is served: `http.all('/mcp', () => mcp.handle())`.
   */
  async handle(): Promise<Response> {
    const ctx = current()
    const { method, headers, rawBody } = useRequest(ctx)
    const response = useResponse(ctx)
    if (method !== 'POST') {
      response.setHeader('allow', 'POST')
      throw new HttpError(405)
    }
    if (!this.isAllowedOrigin(headers.origin)) {
      throw new HttpError(403, 'This Origin is not allowed')
    }
    const abort = new AbortController()
    response.onClose(({ finished }) => {
      if (!finished) {
        abort.abort()
      }
    })

    const body = (await rawBody()).toString()
    const message = parseMessage(body)
    if (!message) {
      return refuseMessage()
    }
    const tool = await this.findTool(message)
    // Before the protocol answers, so that an error can still decide the status of the response
    await tool?.authorize?.()
    const server = this.createServer(ctx, abort.signal, tool, await this.getInstructions(message))
    let failure: Error | undefined
    const answer = await createMcpHandler(() => server, {
      // the list of tools does not change, so there is nothing to subscribe to
      maxSubscriptions: 0,
      logger: this.logger,
      onerror: (error) => {
        failure = error
        this.logger.debug('MCP request refused', error)
      },
    }).fetch(
      new Request('http://localhost/', {
        method,
        headers: toWebHeaders(headers),
        body,
        signal: abort.signal,
      }),
      // so it cannot understand the body in another way than the checks above
      { parsedBody: message },
    )
    if (answer.status >= 500) {
      this.logger.error('MCP request failed', failure)
    }
    // the status belongs to the protocol: a tool may have run code that sets one
    response.setStatus(answer.status)
    return answer
  }

  /** The tool that the message calls, if the user can see it. */
  private async findTool({ method, params }: TMessage): Promise<TRegisteredTool | undefined> {
    const tool = method === 'tools/call' ? this.tools.get(params?.name as string) : undefined
    return tool && (await this.isVisible(tool)) ? tool : undefined
  }

  /** Only the message that opens a connection carries them, so only it asks for them. */
  private getInstructions({ method }: TMessage): string | undefined | Promise<string | undefined> {
    const { instructions } = this.opts
    if (typeof instructions !== 'function') {
      return instructions
    }
    return method === 'initialize' || method === 'server/discover' ? instructions() : undefined
  }

  /** The protocol's own server, one for each HTTP request. It runs `tool` and no other one. */
  private createServer(
    ctx: EventContext,
    signal: AbortSignal,
    tool: TRegisteredTool | undefined,
    instructions: string | undefined,
  ): Server {
    const { name, version = '1.0.0' } = this.opts
    const server = new Server({ name, version }, { capabilities: { tools: {} }, instructions })
    server.setRequestHandler('tools/list', async () => ({
      tools: await run(ctx, () => this.listTools()),
    }))
    server.setRequestHandler('tools/call', async ({ params }, { mcpReq }) => {
      if (tool?.description.name !== params.name) {
        throw new ProtocolError(
          ProtocolErrorCode.InvalidParams,
          `There is no tool "${params.name}"`,
        )
      }
      return this.callTool(ctx, tool, {
        tool: params.name,
        input: params.arguments ?? {},
        clientInfo: server.getClientVersion(),
        signal,
        progress: this.createProgress(mcpReq, signal),
      })
    })
    return server
  }

  private createProgress(
    mcpReq: ServerContext['mcpReq'],
    signal: AbortSignal,
  ): TMcpCall['progress'] {
    const progressToken = mcpReq._meta?.progressToken
    return (progress, total, message) => {
      if (progressToken === undefined || signal.aborted) {
        return
      }
      mcpReq
        .notify({
          method: 'notifications/progress',
          params: { progressToken, progress, total, message },
        })
        .catch((error: unknown) => this.logger.debug('MCP progress not sent', error))
    }
  }

  private async isVisible({ visible, description }: TRegisteredTool): Promise<boolean> {
    try {
      return visible ? await visible() : true
    } catch (error) {
      if (!expectedErrorTexts(error)) {
        this.logger.error(`Tool "${description.name}" is hidden, visible() failed`, error)
      }
      return false
    }
  }

  private callTool(
    parent: EventContext,
    { handler }: TRegisteredTool,
    call: TMcpCall,
  ): Promise<CallToolResult> {
    return createMcpContext({ ...this.eventContextOptions, parent }, { call }, async () => {
      getContextInjector()?.hook('MCP', 'Handler:routed', call.tool)
      try {
        const result = await handler()
        // as for any other event, an error that the handler returns counts like one that it throws
        return result instanceof Error ? this.errorResult(result, call) : toCallToolResult(result)
      } catch (error) {
        return this.errorResult(error, call)
      }
    })
  }

  private errorResult(error: unknown, { tool, signal }: TMcpCall): CallToolResult {
    let texts: string[] | undefined
    try {
      const text = this.opts.errorText?.(error)
      texts = text === undefined ? expectedErrorTexts(error) : [text]
    } catch (error_) {
      this.logger.error(`No text for an error of the tool "${tool}"`, error_)
    }
    if (!texts) {
      // a handler that stops because the client is gone did nothing wrong
      const stopped = signal.aborted && (error as Error | undefined)?.name === 'AbortError'
      this.logger[stopped ? 'debug' : 'error'](`Uncaught error in the tool "${tool}"`, error)
    }
    return { ...textResult(texts ?? [UNEXPECTED]), isError: true }
  }
}

function assertObjectSchema(tool: string, option: string, schema: object | undefined): void {
  if ((schema as { type?: unknown } | undefined)?.type !== 'object') {
    throw new Error(
      `[event-mcp] The tool "${tool}": ${option} must be a JSON Schema with type "object"`,
    )
  }
}

/** `undefined` for anything but one message: the current protocol has no batches. */
function parseMessage(text: string): TMessage | undefined {
  try {
    const message: unknown = JSON.parse(text)
    return typeof message === 'object' && !Array.isArray(message)
      ? ((message as TMessage | null) ?? undefined)
      : undefined
  } catch {
    return undefined
  }
}

function refuseMessage(): Response {
  const error = {
    code: ProtocolErrorCode.InvalidRequest,
    message: 'The body must be one JSON-RPC message',
  }
  return Response.json({ jsonrpc: '2.0', id: null, error }, { status: 400 })
}

function toWebHeaders(headers: IncomingHttpHeaders): Headers {
  const result = new Headers()
  for (const [name, value] of Object.entries(headers)) {
    // HTTP/2 adds names like ":path"
    if (value !== undefined && !name.startsWith(':')) {
      result.set(name, Array.isArray(value) ? value.join(', ') : value)
    }
  }
  return result
}

/**
 * Creates a new WooksMcp adapter.
 *
 * @example
 * ```ts
 * const http = createHttpApp()
 * const mcp = createMcpApp({ name: 'Vet practice' }, http)
 *
 * mcp.tool('find_animals', { description: 'Finds animals by name.', inputSchema }, () => {
 *   const { input } = useMcpCall<{ name: string }>()
 *   return { animals: findAnimals(input.name) }
 * })
 *
 * http.all('/mcp', () => mcp.handle())
 * http.listen(3000)
 * ```
 */
export function createMcpApp(opts: TWooksMcpOptions, wooks?: Wooks | WooksAdapterBase): WooksMcp {
  return new WooksMcp(opts, wooks)
}
