import { current, defineWook } from '@wooksjs/event-core'
import type { EventContext } from '@wooksjs/event-core'

import { wsConnectionKey } from './state'

/**
 * Returns the connection `EventContext` from either connection-level or message-level handlers.
 *
 * - In `onConnect` / `onDisconnect`: the current context.
 * - In `onMessage`: the parent of the current (message) context.
 */
export function currentConnection(ctx?: EventContext): EventContext {
  return (ctx ?? current()).get(wsConnectionKey).ctx
}

/**
 * Provides access to the current WebSocket connection (id, send, close).
 * Works in both connection and message contexts via parent chain traversal.
 */
export const useWsConnection = defineWook((ctx: EventContext) => {
  const connection = ctx.get(wsConnectionKey)

  return {
    /** Unique connection ID. */
    id: connection.id,
    /** Send a push message to this connection. */
    send(event: string, path: string, data?: unknown, params?: Record<string, string>): void {
      connection.send(event, path, data, params)
    },
    /** Close the connection. A reason longer than 123 bytes (the protocol limit) is cut. */
    close(code?: number, reason?: string): void {
      connection.close(code, reason)
    },
    /** The connection EventContext (for advanced use). */
    context: connection.ctx,
  }
})
