import type { EventContext } from '@wooksjs/event-core'

import type { WsPushMessage, WsReplyMessage, WsSocket } from './types'

type TWsSerializer = (msg: WsReplyMessage | WsPushMessage) => string | Buffer

function pushMessage(
  event: string,
  path: string,
  data?: unknown,
  params?: Record<string, string>,
): WsPushMessage {
  const msg: WsPushMessage = { event, path }
  if (params) {
    msg.params = params
  }
  if (data !== undefined) {
    msg.data = data
  }
  return msg
}

/** Longest close reason a WebSocket close frame can carry (RFC 6455: 125 minus the 2-byte code). */
const MAX_CLOSE_REASON_BYTES = 123

/** Cuts a close reason to what the frame can carry, never inside a UTF-8 character. */
function fitCloseReason(reason: string): string {
  const bytes = Buffer.from(reason)
  if (bytes.length <= MAX_CLOSE_REASON_BYTES) {
    return reason
  }
  let end = MAX_CLOSE_REASON_BYTES
  while ((bytes[end] & 0xc0) === 0x80) {
    end--
  }
  return bytes.toString('utf8', 0, end)
}

/** Internal class representing a connected WebSocket client. */
export class WsConnection {
  readonly rooms = new Set<string>()
  alive = true
  /**
   * `connecting` until `onConnect` settles, `open` once accepted, `closed` for good after that.
   * @internal
   */
  phase: 'connecting' | 'open' | 'closed' = 'connecting'
  /**
   * Messages received while `connecting`.
   * @internal
   */
  held?: { messages: Array<Buffer | string>; bytes: number }

  constructor(
    readonly id: string,
    readonly ws: WsSocket,
    readonly ctx: EventContext,
    private readonly serializer: TWsSerializer,
  ) {}

  /** The socket is open: neither side has closed it or started to. */
  get isOpen(): boolean {
    return this.ws.readyState === 1
  }

  /** Send a push message to this connection. */
  send(event: string, path: string, data?: unknown, params?: Record<string, string>): void {
    if (!this.isOpen) {
      return
    }
    this.ws.send(this.serializer(pushMessage(event, path, data, params)))
  }

  /**
   * Send an already serialized frame (e.g. one push message serialized once for many recipients).
   * Skipped when the socket is not open, like `send()`.
   */
  sendSerialized(payload: string | Buffer): void {
    if (!this.isOpen) {
      return
    }
    this.ws.send(payload)
  }

  /** Send a reply to a client request. */
  reply(id: string | number, data?: unknown): void {
    if (!this.isOpen) {
      return
    }
    const msg: WsReplyMessage = { id }
    if (data !== undefined) {
      msg.data = data
    }
    this.ws.send(this.serializer(msg))
  }

  /** Send an error reply to a client request. */
  replyError(id: string | number, code: number, message: string): void {
    if (!this.isOpen) {
      return
    }
    const msg: WsReplyMessage = { id, error: { code, message } }
    this.ws.send(this.serializer(msg))
  }

  /**
   * Sends one push message to many connections, serializing it once per distinct serializer
   * (connections of one adapter share one) and only when an open recipient exists.
   * @internal
   */
  static sendPushToMany(
    connections: Iterable<WsConnection>,
    skip: ((conn: WsConnection) => boolean) | undefined,
    event: string,
    path: string,
    data?: unknown,
    params?: Record<string, string>,
  ): void {
    let msg: WsPushMessage | undefined
    let serializer: TWsSerializer | undefined
    let payload: string | Buffer = ''
    for (const conn of connections) {
      if (!conn.isOpen || (skip && skip(conn))) {
        continue
      }
      if (conn.serializer !== serializer) {
        serializer = conn.serializer
        payload = serializer((msg ??= pushMessage(event, path, data, params)))
      }
      conn.sendSerialized(payload)
    }
  }

  /** Close the connection. A reason longer than 123 bytes (the protocol limit) is cut. */
  close(code?: number, reason?: string): void {
    this.ws.close(code, reason && fitCloseReason(reason))
  }
}
