import { WsConnection } from '../ws-connection'
import { getAdapterState } from './state'

/**
 * Provides server-wide operations. Available in any context.
 * Not a `defineWook` — reads directly from the adapter state: of the connection's adapter inside a
 * WS handler, of the adapter constructed last elsewhere.
 */
export function useWsServer() {
  const state = getAdapterState()

  return {
    /** All active connections. */
    connections(): Map<string, WsConnection> {
      return state.connections
    },

    /** Broadcast to ALL connections (not room-scoped). */
    broadcast(event: string, path: string, data?: unknown, params?: Record<string, string>): void {
      WsConnection.sendPushToMany(state.connections.values(), undefined, event, path, data, params)
    },

    /** Get a specific connection by ID. */
    getConnection(id: string): WsConnection | undefined {
      return state.connections.get(id)
    },

    /** Get all connections in a room. */
    roomConnections(room: string): Set<WsConnection> {
      return state.roomManager.connections(room)
    },
  }
}
