import type { TConsoleBase } from '@prostojs/logger'

import { WsConnection } from './ws-connection'
import type { WsBroadcastTransport } from './types'

/** Manages room → connections mapping with optional distributed broadcast transport. */
export class WsRoomManager {
  private readonly rooms = new Map<string, Set<WsConnection>>()

  constructor(
    private readonly transport?: WsBroadcastTransport,
    private readonly logger: Pick<TConsoleBase, 'error'> = console,
  ) {}

  /** Add a connection to a room. A connection that is no longer open is not added. */
  join(connection: WsConnection, room: string): void {
    if (!connection.isOpen) {
      return
    }
    connection.rooms.add(room)
    let set = this.rooms.get(room)
    if (!set) {
      set = new Set()
      this.rooms.set(room, set)
      // First local connection in this room — subscribe via transport
      this.callTransport('subscribe', (transport) =>
        transport.subscribe(`ws:room:${room}`, (payload) => {
          this.onTransportMessage(room, payload)
        }),
      )
    }
    set.add(connection)
  }

  /** Remove a connection from a room. */
  leave(connection: WsConnection, room: string): void {
    connection.rooms.delete(room)
    const set = this.rooms.get(room)
    if (!set) {
      return
    }
    set.delete(connection)
    if (set.size === 0) {
      this.rooms.delete(room)
      // Last local connection left — unsubscribe via transport
      this.unsubscribe(room)
    }
  }

  /** Remove a connection from ALL rooms (called on disconnect). */
  leaveAll(connection: WsConnection): void {
    for (const room of connection.rooms) {
      const set = this.rooms.get(room)
      if (set) {
        set.delete(connection)
        if (set.size === 0) {
          this.rooms.delete(room)
          this.unsubscribe(room)
        }
      }
    }
    connection.rooms.clear()
  }

  /** Get all connections in a room. */
  connections(room: string): Set<WsConnection> {
    return this.rooms.get(room) ?? new Set()
  }

  /** Broadcast to all connections in a room. */
  broadcast(
    room: string,
    event: string,
    path: string,
    data?: unknown,
    params?: Record<string, string>,
    exclude?: WsConnection,
  ): void {
    // Send to local connections
    const set = this.rooms.get(room)
    if (set) {
      WsConnection.sendPushToMany(
        set,
        exclude && ((conn) => conn === exclude),
        event,
        path,
        data,
        params,
      )
    }

    // Publish to transport for other instances
    if (this.transport) {
      const payload = JSON.stringify({ event, path, data, params, excludeId: exclude?.id })
      this.callTransport('publish', (transport) => transport.publish(`ws:room:${room}`, payload))
    }
  }

  private unsubscribe(room: string): void {
    this.callTransport('unsubscribe', (transport) => transport.unsubscribe(`ws:room:${room}`))
  }

  /** A failing transport only costs cross-instance delivery: it is logged, never thrown. */
  private callTransport(
    method: keyof WsBroadcastTransport,
    call: (transport: WsBroadcastTransport) => void | Promise<void>,
  ): void {
    if (!this.transport) {
      return
    }
    const onError = (error: unknown) => {
      this.logger.error(`WS broadcast transport ${method}() failed:`, error)
    }
    try {
      const result = call(this.transport)
      if (result !== undefined) {
        Promise.resolve(result).catch(onError)
      }
    } catch (error) {
      onError(error)
    }
  }

  /** Handle inbound message from broadcast transport (other instances). */
  private onTransportMessage(room: string, payload: string): void {
    const set = this.rooms.get(room)
    if (!set || set.size === 0) {
      return
    }

    try {
      const { event, path, data, params, excludeId } = JSON.parse(payload) as {
        event: string
        path: string
        data?: unknown
        params?: Record<string, string>
        excludeId?: string
      }
      WsConnection.sendPushToMany(
        set,
        excludeId === undefined ? undefined : (conn) => conn.id === excludeId,
        event,
        path,
        data,
        params,
      )
    } catch {
      // Silently ignore malformed transport messages
    }
  }
}
