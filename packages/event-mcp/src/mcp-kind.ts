import { defineEventKind, slot } from '@wooksjs/event-core'

import type { TMcpCall } from './types'

/** Event kind of one call of a tool or a prompt. Its parent is the HTTP request that carries it. */
export const mcpKind = defineEventKind('mcp', {
  call: slot<TMcpCall>(),
})
