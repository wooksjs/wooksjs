import type { TConsoleBase } from '@prostojs/logger'
import { current, key, run } from '@wooksjs/event-core'
import type { EventContext, EventContextOptions } from '@wooksjs/event-core'
import http from 'http'
import type { IncomingMessage, Server } from 'http'
import type { Duplex } from 'stream'
import type { TWooksHandler, Wooks, WooksUpgradeHandler } from 'wooks'
import { WooksAdapterBase } from 'wooks'

import { createDefaultWsServerAdapter } from './adapters/ws-adapter-default'
import { setAdapterState, wsAdapterStateKey, wsConnectionKey } from './composables/state'
import type { WsAdapterState } from './composables/state'
import { createWsConnectionContext, createWsMessageContext } from './event-ws'
import type {
  TWooksWsOptions,
  WsClientMessage,
  WsPushMessage,
  WsReplyMessage,
  WsServerInstance,
} from './types'
import { WsConnection } from './ws-connection'
import { WsError } from './ws-error'
import { WsRoomManager } from './ws-room-manager'

const DEFAULT_HEARTBEAT_INTERVAL = 30_000
/** How long `close()` waits for clients to answer before it drops them. */
const CLOSE_TIMEOUT = 2000
const DEFAULT_MAX_MESSAGE_SIZE = 1024 * 1024 // 1 MB

/**
 * How much a client may send before `onConnect` accepts it. The bytes limit is
 * `maxMessageSize` when that is larger.
 */
const MAX_HELD_MESSAGES = 1000
const MAX_HELD_BYTES = 1024 * 1024 // 1 MB

/**
 * Events registered with `onMessage()` and the method each has in the router, per Wooks instance:
 * every WS adapter of the instance serves them. The router is shared with HTTP, CLI and workflow
 * routes, so a client's `event` is looked up in it only when it is one of these.
 */
const messageEvents = new WeakMap<Wooks, Map<string, string>>()

function messageEventsOf(wooks: Wooks): Map<string, string> {
  let events = messageEvents.get(wooks)
  if (!events) {
    events = new Map()
    messageEvents.set(wooks, events)
  }
  return events
}

/** Names under which other events are routed: a message event of this name gets a route of its own. */
const OTHER_METHODS =
  /^(?:\*|GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS|CONNECT|TRACE|UPGRADE|CLI|WF_STEP|WF_FLOW)$/u

/** The method a message event is registered under in the shared router. */
function routeMethod(event: string): string {
  return OTHER_METHODS.test(event) ? `WS:${event}` : event
}

// WS-owned context keys for upgrade data (set by HTTP adapter via the contract)
const upgradeReqKey = key<IncomingMessage>('ws:upgrade-req')
const upgradeSocketKey = key<Duplex>('ws:upgrade-socket')
const upgradeHeadKey = key<Buffer>('ws:upgrade-head')

/** WebSocket adapter for Wooks. Implements WooksUpgradeHandler for HTTP integration. */
export class WooksWs extends WooksAdapterBase implements WooksUpgradeHandler {
  protected logger: TConsoleBase
  protected eventContextOptions: EventContextOptions
  private readonly connections = new Map<string, WsConnection>()
  /** Every connection whose socket is not closed yet: also the pending and the refused ones. */
  private readonly sockets = new Set<WsConnection>()
  private terminateTimer?: ReturnType<typeof setTimeout>
  private readonly roomManager: WsRoomManager
  private readonly wsServer: WsServerInstance
  private readonly opts: TWooksWsOptions
  private readonly serializer: (msg: WsReplyMessage | WsPushMessage) => string | Buffer
  private readonly parser: (raw: Buffer | string) => WsClientMessage
  private readonly maxMessageSize: number
  private readonly events: Map<string, string>
  private readonly state: WsAdapterState

  private onConnectHandler?: TWooksHandler
  private onDisconnectHandler?: TWooksHandler
  private heartbeatTimer?: ReturnType<typeof setInterval>
  private server?: Server

  // ── WooksUpgradeHandler contract ────────────────────────────────

  readonly reqKey = upgradeReqKey
  readonly socketKey = upgradeSocketKey
  readonly headKey = upgradeHeadKey

  constructor(wooksOrOpts?: Wooks | WooksAdapterBase | TWooksWsOptions, opts?: TWooksWsOptions) {
    const isWooks =
      wooksOrOpts instanceof WooksAdapterBase || (wooksOrOpts && 'getRouter' in wooksOrOpts)
    const wooks = isWooks ? (wooksOrOpts as Wooks | WooksAdapterBase) : undefined
    const resolvedOpts = isWooks ? (opts ?? {}) : ((wooksOrOpts as TWooksWsOptions) ?? {})

    super(wooks, resolvedOpts.logger, undefined)

    // Auto-register as upgrade handler when created with an HTTP adapter
    if (wooksOrOpts && typeof (wooksOrOpts as Record<string, unknown>).ws === 'function') {
      ;(wooksOrOpts as { ws(handler: WooksUpgradeHandler): void }).ws(this)
    }

    this.opts = resolvedOpts
    this.logger = resolvedOpts.logger || this.getLogger(`${__DYE_CYAN_BRIGHT__}[wooks-ws]`)
    this.eventContextOptions = this.getEventContextOptions()
    this.serializer = resolvedOpts.messageSerializer ?? JSON.stringify
    this.parser = resolvedOpts.messageParser ?? defaultParser
    this.maxMessageSize = resolvedOpts.maxMessageSize ?? DEFAULT_MAX_MESSAGE_SIZE
    this.events = messageEventsOf(this.wooks)
    this.roomManager = new WsRoomManager(resolvedOpts.broadcastTransport, this.logger)

    const adapter = resolvedOpts.wsServerAdapter ?? createDefaultWsServerAdapter()
    this.wsServer = adapter.create({ maxPayload: this.maxMessageSize })

    // Expose adapter state to composables
    this.state = {
      connections: this.connections,
      roomManager: this.roomManager,
      serializer: this.serializer,
      wooks: this.wooks as unknown as Wooks,
    }
    setAdapterState(this.state)
  }

  /** Register a handler that runs when a new WebSocket connection is established. */
  onConnect(handler: TWooksHandler): void {
    this.onConnectHandler = handler
  }

  /** Register a handler that runs when a WebSocket connection closes. */
  onDisconnect(handler: TWooksHandler): void {
    this.onDisconnectHandler = handler
  }

  /**
   * Register a routed message handler. Uses the standard Wooks router internally.
   * Clients can only reach events registered here, not other routes of a shared router.
   */
  onMessage<ResType = unknown, ParamsType = Record<string, string | string[]>>(
    event: string,
    path: string,
    handler: TWooksHandler<ResType>,
  ) {
    const method = routeMethod(event)
    this.events.set(event, method)
    return this.on<ResType, ParamsType>(method, path, handler)
  }

  /**
   * Complete the WebSocket handshake from inside an UPGRADE route handler.
   * Reads req/socket/head from the current HTTP context (set by the HTTP adapter).
   * The HTTP context becomes the parent of the WS connection context.
   */
  upgrade(): void {
    const httpCtx = current()
    const req = httpCtx.get(upgradeReqKey)
    const socket = httpCtx.get(upgradeSocketKey)
    const head = httpCtx.get(upgradeHeadKey)
    this.doUpgrade(req, socket, head, httpCtx)
  }

  /**
   * Called by the HTTP adapter when the app has no UPGRADE route at all: every path is accepted.
   * Also used internally for standalone mode.
   */
  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    this.doUpgrade(req, socket, head)
  }

  /** Start a standalone server (without event-http). */
  async listen(port: number, hostname?: string): Promise<void> {
    const server = (this.server = http.createServer((_req, res) => {
      // only WebSockets here
      res.writeHead(426, { connection: 'Upgrade', upgrade: 'websocket', 'content-length': 0 }).end()
    }))
    server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      this.doUpgrade(req, socket, head)
    })
    this.startHeartbeat()
    return new Promise((resolve, reject) => {
      server.once('listening', resolve)
      server.once('error', reject)
      if (hostname) {
        server.listen(port, hostname)
      } else {
        server.listen(port)
      }
    })
  }

  /**
   * Stop the server and clean up: also the HTTP server that `listen()` made, not one of
   * `event-http`. Clients that have not closed after 2 seconds are dropped, so that a silent one
   * does not keep the HTTP server from stopping.
   */
  close(): void {
    this.stopHeartbeat()
    this.server?.close()
    this.wsServer.close()
    for (const conn of this.sockets) {
      if (conn.phase === 'connecting') {
        this.endConnection(conn)
      }
      conn.close(1001, 'Server shutting down')
    }
    this.connections.clear()
    if (this.sockets.size > 0 && !this.terminateTimer) {
      this.terminateTimer = setTimeout(() => {
        this.terminateTimer = undefined
        for (const conn of this.sockets) {
          conn.ws.terminate?.()
        }
      }, CLOSE_TIMEOUT)
      this.terminateTimer.unref?.()
    }
  }

  /** Returns the underlying HTTP server (if any). */
  getServer(): Server | undefined {
    return this.server
  }

  // ── Core upgrade logic ────────────────────────────────────────────

  private doUpgrade(
    req: IncomingMessage,
    socket: Duplex,
    head: Buffer,
    parentCtx?: EventContext,
  ): void {
    const ctxOptions = parentCtx
      ? { ...this.eventContextOptions, parent: parentCtx }
      : this.eventContextOptions
    this.wsServer.handleUpgrade(req, socket, head, (ws) => {
      const id = crypto.randomUUID()

      createWsConnectionContext(ctxOptions, { id, ws }, () => {
        const connectionCtx = current()
        const connection = new WsConnection(id, ws, connectionCtx, this.serializer)

        connectionCtx.setOwn(wsConnectionKey, connection)
        connectionCtx.setOwn(wsAdapterStateKey, this.state)
        this.sockets.add(connection)
        this.attachListeners(connection)

        let result: unknown
        try {
          result = this.onConnectHandler?.()
        } catch (error) {
          this.rejectConnection(connection, error)
          return
        }
        if (
          result !== null &&
          result !== undefined &&
          typeof (result as Promise<unknown>).then === 'function'
        ) {
          return (result as Promise<unknown>).then(
            () => this.acceptConnection(connection),
            (error) => this.rejectConnection(connection, error),
          )
        }
        this.acceptConnection(connection)
      })
    })
  }

  /**
   * Runs right after the handshake, before `onConnect`: a bad frame on a socket without an
   * 'error' listener ends the process, and what the client does while `onConnect` is pending
   * (a message, leaving) must not go unnoticed.
   */
  private attachListeners(connection: WsConnection): void {
    const ws = connection.ws

    ws.on('message', (raw: Buffer | string) => {
      if (!connection.isOpen) {
        // Closed by the server: a client may ignore the close frame and go on sending
        return
      }
      if (connection.phase === 'open') {
        this.handleMessage(connection, raw)
      } else if (connection.phase === 'connecting') {
        this.holdMessage(connection, raw)
      }
    })

    ws.on('close', () => {
      this.sockets.delete(connection)
      if (this.sockets.size === 0) {
        clearTimeout(this.terminateTimer)
        this.terminateTimer = undefined
      }
      const accepted = connection.phase === 'open'
      this.endConnection(connection)
      if (accepted) {
        this.handleClose(connection)
      }
    })

    ws.on('error', (err: Error & { code?: unknown }) => {
      // `ws` marks what the client's frames caused (invalid, too large): not a server problem, and
      // at error level any client could fill the log
      const byClient = typeof err.code === 'string' && err.code.startsWith('WS_ERR_')
      this.logger[byClient ? 'debug' : 'error'](`WS error [${connection.id}]:`, err)
    })

    ws.on('pong', () => {
      connection.alive = true
    })
  }

  /** Keeps a message that arrived before `onConnect` settled; closes a client that sends too much. */
  private holdMessage(connection: WsConnection, raw: Buffer | string): void {
    const held = (connection.held ??= { messages: [], bytes: 0 })
    held.messages.push(raw)
    held.bytes += messageSize(raw)
    if (
      held.messages.length > MAX_HELD_MESSAGES ||
      held.bytes > Math.max(MAX_HELD_BYTES, this.maxMessageSize)
    ) {
      this.logger.debug(`WS closed: too many messages before onConnect settled [${connection.id}]`)
      this.endConnection(connection)
      connection.close(1008, 'Too many messages before the connection was accepted')
    }
  }

  private endConnection(connection: WsConnection): void {
    connection.phase = 'closed'
    connection.held = undefined
  }

  private acceptConnection(connection: WsConnection): void {
    if (connection.phase === 'closed' || !connection.isOpen) {
      // The client left, or `onConnect` itself called `close()`: never listed and its messages are
      // not handled, but `onDisconnect` still runs, so that it can undo what `onConnect` set up
      this.endConnection(connection)
      this.handleClose(connection)
      return
    }
    connection.phase = 'open'
    this.connections.set(connection.id, connection)
    this.logger.debug(`WS connected: ${connection.id}`)

    const held = connection.held
    if (held) {
      connection.held = undefined
      for (const raw of held.messages) {
        if (!connection.isOpen) {
          return // a handler closed the connection
        }
        this.handleMessage(connection, raw)
      }
    }
  }

  private rejectConnection(connection: WsConnection, error: unknown): void {
    const code = error instanceof WsError ? error.code : 500
    const message = error instanceof WsError ? error.message : 'Internal Error'
    if (error instanceof WsError) {
      this.logger.debug(`WS rejected: ${message}`)
    } else {
      this.logger.error('Uncaught WS handler error:', error)
    }
    const wsCloseCode = code === 401 || code === 403 ? 1008 : 1011
    this.endConnection(connection)
    connection.close(wsCloseCode, message)
  }

  // ── Message handler ──────────────────────────────────────────────

  private handleMessage(connection: WsConnection, raw: Buffer | string): void {
    // The default `ws` server refuses it while reading the frame; this covers a custom server
    // adapter that ignores `maxPayload`
    const size = messageSize(raw)
    if (size > this.maxMessageSize) {
      this.logger.debug(`WS message too large (${size} > ${this.maxMessageSize}), closing`)
      connection.close(1009, 'Message too large')
      return
    }

    let msg: WsClientMessage
    try {
      msg = this.parser(raw)
      if (typeof msg.event !== 'string' || typeof msg.path !== 'string') {
        throw new TypeError('Invalid WS message: missing event or path')
      }
    } catch {
      this.logger.debug('WS message parse failed, dropping')
      return
    }

    const { event, path, data, id: messageId } = msg

    createWsMessageContext(
      { ...this.eventContextOptions, parent: connection.ctx },
      { data, rawMessage: raw, messageId, messagePath: path, messageEvent: event },
      () => {
        const msgCtx = current()
        let handlers: TWooksHandler[] | null
        try {
          const method = this.events.get(event)
          const match = method === undefined ? null : this.wooks.matchRoute(method, path)
          handlers = this.wooks.applyRoute(event, match, msgCtx)
        } catch (error) {
          // Thrown from the socket's listener it would end the process
          this.handleHandlerError(error, connection, messageId)
          return
        }

        if (!handlers) {
          if (messageId !== undefined) {
            connection.replyError(messageId, 404, 'Not found')
          }
          return
        }

        const result = this.processHandlers(handlers, connection, messageId)
        if (result !== null && result !== undefined && typeof (result as any).then === 'function') {
          ;(result as Promise<unknown>).catch((error) => {
            this.handleHandlerError(error, connection, messageId)
          })
        }
        return result
      },
    )
  }

  private processHandlers(
    handlers: TWooksHandler[],
    connection: WsConnection,
    messageId: string | number | undefined,
  ): void | Promise<unknown> {
    for (let i = 0; i < handlers.length; i++) {
      const handler = handlers[i]
      const isLast = i === handlers.length - 1
      try {
        const result = handler()
        if (result !== null && result !== undefined && typeof (result as any).then === 'function') {
          return this.processAsyncResult(
            result as Promise<unknown>,
            handlers,
            i,
            connection,
            messageId,
          )
        }
        this.sendReply(connection, messageId, result)
        return
      } catch (error) {
        if (isLast) {
          this.handleHandlerError(error, connection, messageId)
          return
        }
      }
    }
  }

  private async processAsyncResult(
    promise: Promise<unknown>,
    handlers: TWooksHandler[],
    startIndex: number,
    connection: WsConnection,
    messageId: string | number | undefined,
  ): Promise<void> {
    try {
      const result = await promise
      this.sendReply(connection, messageId, result)
      return
    } catch (error) {
      if (startIndex === handlers.length - 1) {
        this.handleHandlerError(error, connection, messageId)
        return
      }
    }
    for (let i = startIndex + 1; i < handlers.length; i++) {
      const isLast = i === handlers.length - 1
      try {
        const result = await (handlers[i]() as Promise<unknown>)
        this.sendReply(connection, messageId, result)
        return
      } catch (error) {
        if (isLast) {
          this.handleHandlerError(error, connection, messageId)
          return
        }
      }
    }
  }

  private sendReply(
    connection: WsConnection,
    messageId: string | number | undefined,
    data: unknown,
  ): void {
    if (messageId === undefined) {
      return
    }
    connection.reply(messageId, data ?? null)
  }

  private handleHandlerError(
    error: unknown,
    connection: WsConnection,
    messageId: string | number | undefined,
  ): void {
    const code = error instanceof WsError ? error.code : 500
    const message = error instanceof WsError ? error.message : 'Internal Error'

    if (messageId !== undefined) {
      connection.replyError(messageId, code, message)
    }

    if (!(error instanceof WsError)) {
      this.logger.error('Uncaught WS handler error:', error)
    }
  }

  // ── Close handler ────────────────────────────────────────────────

  private handleClose(connection: WsConnection): void {
    this.logger.debug(`WS disconnected: ${connection.id}`)

    if (this.onDisconnectHandler) {
      try {
        const result = run(connection.ctx, this.onDisconnectHandler)
        if (result !== null && result !== undefined && typeof (result as any).then === 'function') {
          ;(result as Promise<unknown>).catch((error) => {
            this.logger.error('onDisconnect error:', error)
          })
        }
      } catch (error) {
        this.logger.error('onDisconnect error:', error)
      }
    }

    this.roomManager.leaveAll(connection)
    this.connections.delete(connection.id)
  }

  // ── Heartbeat ────────────────────────────────────────────────────

  private startHeartbeat(): void {
    const interval = this.opts.heartbeatInterval ?? DEFAULT_HEARTBEAT_INTERVAL
    if (interval === 0) {
      return
    }

    this.heartbeatTimer = setInterval(() => {
      for (const conn of this.connections.values()) {
        if (!conn.alive) {
          this.logger.debug(`WS heartbeat timeout: ${conn.id}`)
          conn.ws.close(1001, 'Heartbeat timeout')
          continue
        }
        conn.alive = false
        conn.ws.ping()
      }
    }, interval)

    if (this.heartbeatTimer.unref) {
      this.heartbeatTimer.unref()
    }
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = undefined
    }
  }
}

// ── Message helpers ────────────────────────────────────────────────

function defaultParser(raw: Buffer | string): WsClientMessage {
  return JSON.parse(typeof raw === 'string' ? raw : raw.toString('utf8')) as WsClientMessage
}

function messageSize(raw: Buffer | string): number {
  return typeof raw === 'string' ? Buffer.byteLength(raw) : raw.length
}

// ── Factory ────────────────────────────────────────────────────────

/**
 * Creates a new WooksWs WebSocket adapter.
 *
 * @example Integrated with HTTP (recommended):
 * ```ts
 * const http = createHttpApp()
 * const ws = createWsApp(http) // auto-registers upgrade contract
 * http.upgrade('/ws', () => ws.upgrade())
 * http.listen(3000)
 * ```
 *
 * @example Standalone:
 * ```ts
 * const ws = createWsApp({ heartbeatInterval: 30_000 })
 * ws.listen(3000)
 * ```
 */
export function createWsApp(
  wooksOrOpts?: Wooks | WooksAdapterBase | TWooksWsOptions,
  opts?: TWooksWsOptions,
): WooksWs {
  return new WooksWs(wooksOrOpts, opts)
}
