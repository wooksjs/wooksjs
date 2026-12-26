import { defineEventKind, slot } from '@wooksjs/event-core'

import type { TMcpCall } from './types'

/** Event kind of one call of a tool. Its parent is the HTTP request that carries the call. */
export const mcpKind = defineEventKind('mcp', {
  call: slot<TMcpCall>(),
})
