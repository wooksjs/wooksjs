import {
  createMcpHandler,
  ProtocolError,
  ProtocolErrorCode,
  Server,
} from '@modelcontextprotocol/server'
import type {
  CallToolResult,
  GetPromptResult,
  Prompt,
  ServerContext,
  Tool,
} from '@modelcontextprotocol/server'
import type { TConsoleBase } from '@prostojs/logger'
import { current, getContextInjector, run } from '@wooksjs/event-core'
import type { EventContext, EventContextOptions } from '@wooksjs/event-core'
import { HttpError, useRequest, useResponse } from '@wooksjs/event-http'
import type { IncomingHttpHeaders } from 'http'
import { WooksAdapterBase } from 'wooks'
import type { TWooksHandler, Wooks } from 'wooks'

import { createMcpContext } from './event-mcp'
import { expectedErrorTexts } from './mcp-error'
import { textResult, toCallToolResult, toPromptResult } from './mcp-result'
import type { TMcpCall, TMcpPromptOptions, TMcpToolOptions, TWooksMcpOptions } from './types'

/** The names every client accepts, as the protocol recommends them. */
const NAME = /^[\w.-]{1,128}$/

/** All the assistant reads about an unexpected error. */
const UNEXPECTED = 'Internal error'

/** A message of the protocol, not checked yet. */
interface TMessage {
  method?: unknown
  params?: { name?: unknown }
}

interface TRegistered<T extends Tool | Prompt> {
  /** For messages: `tool "find_animals"`. */
  label: string
  description: T
  visible: TMcpToolOptions['visible']
  handler: TWooksHandler
}

interface TRegisteredTool extends TRegistered<Tool> {
  authorize: TMcpToolOptions['authorize']
}

/** MCP adapter for Wooks: offers functions of the app to AI assistants as tools and prompts. */
export class WooksMcp extends WooksAdapterBase {
  protected logger: TConsoleBase
  protected eventContextOptions: EventContextOptions
  private readonly tools = new Map<string, TRegisteredTool>()
  private readonly prompts = new Map<string, TRegistered<Prompt>>()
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
    assertName('tool', name, this.tools)
    assertObjectSchema(name, 'inputSchema', description.inputSchema)
    if (description.outputSchema) {
      assertObjectSchema(name, 'outputSchema', description.outputSchema)
    }
    this.tools.set(name, {
      label: `tool "${name}"`,
      description: { name, ...description } as Tool,
      visible,
      authorize,
      handler,
    })
  }

  /**
   * Registers a prompt: a ready-made text that a person picks in the program of the assistant. The
   * handler takes no arguments and returns the text, which is sent as a message of the user.
   */
  prompt<ResType = unknown>(
    name: string,
    options: TMcpPromptOptions,
    handler: TWooksHandler<ResType>,
  ): void {
    const { visible, ...description } = options
    assertName('prompt', name, this.prompts)
    this.prompts.set(name, {
      label: `prompt "${name}"`,
      description: { name, ...description },
      visible,
      handler,
    })
  }

  /** The tools that the current HTTP request can see, in the order they were registered. */
  listTools(): Promise<Tool[]> {
    return this.listVisible(this.tools)
  }

  private async listVisible<T extends Tool | Prompt>(
    registered: Map<string, TRegistered<T>>,
  ): Promise<T[]> {
    const all = [...registered.values()]
    const visible = await Promise.all(all.map((one) => this.isVisible(one)))
    return all.filter((_, i) => visible[i]).map((one) => one.description)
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
      throw new HttpError(405, 'Send JSON-RPC messages with POST')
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

    const message = parseMessage((await rawBody()).toString())
    if (!message) {
      response.setStatus(400)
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
        headers: toHeaderList(headers),
        signal: abort.signal,
      }),
      // instead of the body, so it cannot be understood in another way than by the checks above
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
    const hasPrompts = this.prompts.size > 0
    const capabilities = { tools: {}, ...(hasPrompts && { prompts: {} }) }
    const server = new Server({ name, version }, { capabilities, instructions })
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
    if (hasPrompts) {
      server.setRequestHandler('prompts/list', async () => ({
        prompts: await run(ctx, () => this.listVisible(this.prompts)),
      }))
      server.setRequestHandler('prompts/get', async ({ params }, { mcpReq }) => {
        const prompt = this.prompts.get(params.name)
        if (!prompt || !(await run(ctx, () => this.isVisible(prompt)))) {
          throw new ProtocolError(
            ProtocolErrorCode.InvalidParams,
            `There is no prompt "${params.name}"`,
          )
        }
        return this.getPrompt(ctx, prompt, {
          tool: '',
          prompt: params.name,
          input: {},
          clientInfo: server.getClientVersion(),
          signal,
          progress: this.createProgress(mcpReq, signal),
        })
      })
    }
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

  private async isVisible({ visible, label }: TRegistered<Tool | Prompt>): Promise<boolean> {
    try {
      return visible ? await visible() : true
    } catch (error) {
      if (!expectedErrorTexts(error)) {
        this.logError(error, `The ${label} is hidden, visible() failed`)
      }
      return false
    }
  }

  private callTool(
    parent: EventContext,
    { label, handler }: TRegisteredTool,
    call: TMcpCall,
  ): Promise<CallToolResult> {
    return this.runCall(parent, call, async () => {
      try {
        return toCallToolResult(await resultOf(handler))
      } catch (error) {
        const texts = this.errorTexts(error, label, call.signal)
        return { ...textResult(texts ?? [UNEXPECTED]), isError: true }
      }
    })
  }

  /** The protocol has no result for a prompt that failed, so an error answers the request. */
  private getPrompt(
    parent: EventContext,
    { label, handler }: TRegistered<Prompt>,
    call: TMcpCall,
  ): Promise<GetPromptResult> {
    return this.runCall(parent, call, async () => {
      try {
        return toPromptResult(await resultOf(handler))
      } catch (error) {
        const texts = this.errorTexts(error, label, call.signal)
        throw texts
          ? new ProtocolError(ProtocolErrorCode.InvalidParams, texts.join('\n'))
          : new ProtocolError(ProtocolErrorCode.InternalError, UNEXPECTED)
      }
    })
  }

  /** Runs `fn` as an event of its own, a child of the HTTP request. */
  private runCall<T>(parent: EventContext, call: TMcpCall, fn: () => Promise<T>): Promise<T> {
    return createMcpContext({ ...this.eventContextOptions, parent }, { call }, () => {
      // a tool may have the same name: no name has a colon
      const route = call.prompt === undefined ? call.tool : `prompt:${call.prompt}`
      getContextInjector()?.hook('MCP', 'Handler:routed', route)
      return fn()
    })
  }

  /** What the client may read about an error. `undefined` for an unexpected one: it is logged. */
  private errorTexts(error: unknown, label: string, signal: AbortSignal): string[] | undefined {
    let texts: string[] | undefined
    try {
      const text = this.opts.errorText?.(error)
      texts = text === undefined ? expectedErrorTexts(error) : [text]
    } catch (error_) {
      this.logError(error_, `No text for an error of the ${label}`)
    }
    if (!texts) {
      // a handler that stops because the client is gone did nothing wrong
      const stopped = signal.aborted && (error as Error | undefined)?.name === 'AbortError'
      const message = `Uncaught error in the ${label}`
      if (stopped) {
        this.logger.debug(message, error)
      } else {
        this.logError(error, message)
      }
    }
    return texts
  }

  /** Never rejects, so nobody has to wait for it. */
  private async logError(error: unknown, message: string): Promise<void> {
    const { logError } = this.opts
    if (!logError) {
      this.logger.error(message, error)
      return
    }
    try {
      await logError(error, message)
    } catch (error_) {
      this.logger.error(`logError failed. ${message}`, error_)
    }
  }
}

/** As for any other event, an error that the handler returns counts like one that it throws. */
async function resultOf(handler: TWooksHandler): Promise<unknown> {
  const result = await handler()
  if (result instanceof Error) {
    throw result
  }
  return result
}

function assertName(kind: 'tool' | 'prompt', name: string, registered: Map<string, unknown>): void {
  if (!NAME.test(name)) {
    throw new Error(
      `[event-mcp] "${name}" is not a name for a ${kind}: use 1 to 128 of A-Z a-z 0-9 _ - .`,
    )
  }
  if (registered.has(name)) {
    throw new Error(`[event-mcp] The ${kind} "${name}" is already registered`)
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

function toHeaderList(headers: IncomingHttpHeaders): Array<[string, string]> {
  const list: Array<[string, string]> = []
  for (const [name, value] of Object.entries(headers)) {
    // HTTP/2 adds names like ":path"
    if (value !== undefined && !name.startsWith(':')) {
      list.push([name, Array.isArray(value) ? value.join(', ') : value])
    }
  }
  return list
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
