import { current } from '@wooksjs/event-core'
import type { EventContext } from '@wooksjs/event-core'

import { mcpKind } from '../mcp-kind'
import type { TMcpCall } from '../types'

/**
 * The current call of a tool or a prompt: its name, its input, the program of the assistant, a
 * signal and `progress()`.
 *
 * @example
 * ```ts
 * const { input, signal, progress } = useMcpCall<{ city: string }>()
 * ```
 */
export function useMcpCall<T = Record<string, unknown>>(
  ctx: EventContext = current(),
): TMcpCall<T> {
  return ctx.get(mcpKind.keys.call) as TMcpCall<T>
}
