import type {
  WsClientMessage,
  WsClientOptions,
  WsPushHandler,
  WsPushMessage,
  WsReplyMessage,
  WsFrame,
} from './types'
import { WsClientError } from './ws-client-error'
import { addListener, eachListener } from './listeners'
import { RpcTracker } from './rpc-tracker'
import { PushDispatcher } from './push-dispatcher'
import { MessageQueue } from './message-queue'
import { ReconnectController, normalizeReconnectConfig } from './reconnect'

const DEFAULT_RPC_TIMEOUT = 10_000

interface Subscription {
  /** Data of the latest confirmed `subscribe()`, sent again on reconnect. */
  data: unknown
  /** `subscribe()` calls not yet unsubscribed; the last one out unsubscribes on the server. */
  count: number
  /** The server confirmed at least one of them. */
  confirmed: boolean
}

type WsConstructor = new (url: string, protocols?: string | string[]) => WebSocket

function getWebSocketImpl(override?: WsConstructor): WsConstructor {
  if (override) {
    return override
  }
  if (typeof WebSocket !== 'undefined') {
    return WebSocket
  }
  throw new TypeError(
    '@wooksjs/ws-client: No WebSocket implementation found. ' +
      'Install the "ws" package for Node.js < 22 or use a polyfill.',
  )
}

/** WebSocket client with RPC, subscriptions, reconnection, and push listeners. */
export class WsClient {
  private ws: WebSocket | null = null
  private readonly url: string
  private readonly protocols: string | string[] | undefined
  private readonly rpcTimeout: number
  private readonly serializer: (msg: WsClientMessage) => WsFrame
  private readonly parser: (raw: string | ArrayBuffer) => WsReplyMessage | WsPushMessage
  private readonly WsImpl: WsConstructor

  private readonly rpc: RpcTracker
  private readonly dispatcher: PushDispatcher
  private readonly queue: MessageQueue
  private readonly reconnector: ReconnectController

  /** Active subscriptions by path, for auto-resubscribe. */
  private readonly subscriptions = new Map<string, Subscription>()

  private readonly openHandlers = new Set<{ listener: () => void }>()
  private readonly closeHandlers = new Set<{ listener: (code: number, reason: string) => void }>()
  private readonly errorHandlers = new Set<{ listener: (error: Event) => void }>()
  private readonly reconnectHandlers = new Set<{ listener: (attempt: number) => void }>()

  private closed = false

  constructor(url: string, options?: WsClientOptions) {
    this.url = url
    this.protocols = options?.protocols
    this.rpcTimeout = options?.rpcTimeout ?? DEFAULT_RPC_TIMEOUT
    this.serializer = options?.messageSerializer ?? JSON.stringify
    this.parser =
      options?.messageParser ??
      (JSON.parse as (raw: string | ArrayBuffer) => WsReplyMessage | WsPushMessage)
    this.WsImpl = getWebSocketImpl(options?._WebSocket as WsConstructor | undefined)

    this.rpc = new RpcTracker()
    this.dispatcher = new PushDispatcher()
    this.queue = new MessageQueue()
    this.reconnector = new ReconnectController(normalizeReconnectConfig(options?.reconnect))

    this.connect()
  }

  // ── Public API ──────────────────────────────────────────

  /** Fire-and-forget. Queued when disconnected with reconnect enabled. */
  send(event: string, path: string, data?: unknown): void {
    const msg: WsClientMessage = { event, path }
    if (data !== undefined) {
      msg.data = data
    }
    const serialized = this.serializer(msg)

    if (this.isOpen()) {
      this.ws!.send(serialized as string)
    } else if (this.reconnector.enabled) {
      this.queue.enqueue(serialized)
    }
  }

  /**
   * RPC with auto-generated correlation ID. Rejects when not connected, and with the serializer's
   * error when `data` cannot be serialized.
   */
  call<T = unknown>(event: string, path: string, data?: unknown): Promise<T> {
    if (!this.isOpen()) {
      return Promise.reject(new WsClientError(503, 'Not connected'))
    }

    const id = this.rpc.generateId()
    const msg: WsClientMessage = { event, path, id }
    if (data !== undefined) {
      msg.data = data
    }
    try {
      this.ws!.send(this.serializer(msg) as string)
    } catch (error) {
      return Promise.reject(error as Error)
    }

    return this.rpc.track(id, this.rpcTimeout) as Promise<T>
  }

  /**
   * Subscribe to a path. Returns an unsubscribe function. Auto-resubscribes on reconnect.
   * A path can be subscribed to several times: the server is told to unsubscribe when the last
   * subscriber leaves.
   */
  async subscribe(path: string, data?: unknown): Promise<() => void> {
    let subscription = this.subscriptions.get(path)
    if (!subscription) {
      subscription = { data, count: 0, confirmed: false }
      this.subscriptions.set(path, subscription)
    }
    // Counted before the reply, so that another subscriber leaving meanwhile does not end this one
    subscription.count++
    try {
      await this.call('subscribe', path, data)
    } catch (error) {
      this.release(path, subscription)
      throw error
    }
    subscription.data = data
    subscription.confirmed = true

    let active = true
    return () => {
      if (active) {
        active = false
        this.release(path, subscription)
      }
    }
  }

  /** Register a client-side push listener. Returns an unregister function. */
  on<T = unknown>(event: string, pathPattern: string, handler: WsPushHandler<T>): () => void {
    return this.dispatcher.on(event, pathPattern, handler)
  }

  /** Close the connection. Disables reconnect. Rejects pending RPCs. */
  close(): void {
    this.closed = true
    this.reconnector.stop()
    this.rpc.rejectAll(503, 'Connection closed')
    this.queue.clear()
    if (this.ws) {
      this.ws.close(1000, 'Client closed')
      this.ws = null
    }
  }

  // ── Lifecycle Events ────────────────────────────────────

  /** Register a handler called when the WebSocket connection opens. Returns an unregister function. */
  onOpen(handler: () => void): () => void {
    return addListener(this.openHandlers, handler)
  }

  /** Register a handler called when the WebSocket connection closes. Returns an unregister function. */
  onClose(handler: (code: number, reason: string) => void): () => void {
    return addListener(this.closeHandlers, handler)
  }

  /** Register a handler called on WebSocket errors. Returns an unregister function. */
  onError(handler: (error: Event) => void): () => void {
    return addListener(this.errorHandlers, handler)
  }

  /** Register a handler called before each reconnection attempt. Returns an unregister function. */
  onReconnect(handler: (attempt: number) => void): () => void {
    return addListener(this.reconnectHandlers, handler)
  }

  // ── Private ─────────────────────────────────────────────

  private release(path: string, subscription: Subscription): void {
    subscription.count--
    if (subscription.count > 0) {
      return
    }
    this.subscriptions.delete(path)
    if (subscription.confirmed && this.isOpen()) {
      this.send('unsubscribe', path)
    }
  }

  private isOpen(): boolean {
    return this.ws !== null && this.ws.readyState === 1 // WebSocket.OPEN
  }

  private connect(): void {
    if (this.closed) {
      return
    }

    const ws = new this.WsImpl(this.url, this.protocols)
    // a binary frame reaches a custom `messageParser` as bytes, not as a Blob
    ws.binaryType = 'arraybuffer'
    this.ws = ws

    ws.addEventListener('open', () => {
      this.reconnector.reset()
      this.queue.flush((data) => ws.send(data as string))
      this.resubscribe()
      eachListener(this.openHandlers, ({ listener }) => {
        listener()
      })
    })

    ws.addEventListener('close', (ev: CloseEvent) => {
      this.rpc.rejectAll(503, 'Connection lost')
      eachListener(this.closeHandlers, ({ listener }) => {
        listener(ev.code, ev.reason ?? '')
      })

      if (!this.closed && this.reconnector.enabled) {
        this.reconnector.schedule(() => {
          eachListener(this.reconnectHandlers, ({ listener }) => {
            listener(this.reconnector.currentAttempt)
          })
          this.connect()
        })
      }
    })

    ws.addEventListener('error', (ev: Event) => {
      eachListener(this.errorHandlers, ({ listener }) => {
        listener(ev)
      })
    })

    ws.addEventListener('message', (ev: MessageEvent) => {
      this.handleMessage(ev.data as string | ArrayBuffer)
    })
  }

  private handleMessage(raw: string | ArrayBuffer): void {
    let msg: WsReplyMessage | WsPushMessage
    try {
      msg = this.parser(raw)
    } catch {
      return
    }

    if ('id' in msg && (msg as WsReplyMessage).id !== undefined) {
      this.rpc.resolve(msg as WsReplyMessage)
      return
    }

    if ('event' in msg && 'path' in msg) {
      this.dispatcher.dispatch(msg as WsPushMessage)
    }
  }

  private resubscribe(): void {
    for (const [path, { data, confirmed }] of this.subscriptions) {
      if (confirmed) {
        this.call('subscribe', path, data).catch(() => {
          // Swallow — will retry on next reconnect
        })
      }
    }
  }
}

/**
 * Creates a new WebSocket client.
 *
 * @example
 * ```ts
 * const client = createWsClient('wss://api.example.com', { reconnect: true })
 *
 * client.on('message', '/chat/*', ({ data }) => console.log(data))
 * await client.subscribe('/chat/rooms/lobby')
 * client.send('message', '/chat/rooms/lobby', { text: 'hello' })
 *
 * const me = await client.call('rpc', '/users/me')
 * ```
 */
export function createWsClient(url: string, options?: WsClientOptions): WsClient {
  return new WsClient(url, options)
}
