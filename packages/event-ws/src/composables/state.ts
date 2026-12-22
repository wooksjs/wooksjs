import { key, tryGetCurrent } from '@wooksjs/event-core'
import type { EventContext } from '@wooksjs/event-core'

import type { WsConnection } from '../ws-connection'
import type { WsRoomManager } from '../ws-room-manager'
import type { WsPushMessage, WsReplyMessage } from '../types'
import type { Wooks } from 'wooks'

/** The `WsConnection` a connection context belongs to; message contexts read it from their parent. */
export const wsConnectionKey = key<WsConnection>('ws:connection-instance')

/** Adapter state accessible by composables. */
export interface WsAdapterState {
  connections: Map<string, WsConnection>
  roomManager: WsRoomManager
  serializer: (msg: WsReplyMessage | WsPushMessage) => string | Buffer
  wooks: Wooks
}

/** State of the adapter a connection context belongs to. */
export const wsAdapterStateKey = key<WsAdapterState>('ws:adapter-state')

/** State of the adapter constructed last, for callers outside a WS connection. */
let state: WsAdapterState | undefined

/** Called by the WooksWs adapter to expose state to composables. */
export function setAdapterState(s: WsAdapterState): void {
  state = s
}

/**
 * Called by composables to access adapter state: inside a WS handler that of the connection's own
 * adapter, elsewhere that of the adapter constructed last. Throws if there is none.
 */
export function getAdapterState(ctx: EventContext | undefined = tryGetCurrent()): WsAdapterState {
  const found = ctx?.has(wsAdapterStateKey) ? ctx.get(wsAdapterStateKey) : state
  if (!found) {
    throw new Error('[event-ws] No active WooksWs adapter')
  }
  return found
}
