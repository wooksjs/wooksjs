import { createEventContext } from '@wooksjs/event-core'
import type { EventContextOptions, EventKindSeeds } from '@wooksjs/event-core'

import { mcpKind } from './mcp-kind'

/** Creates the event context of one call of a tool or a prompt and runs `fn` inside it. */
export function createMcpContext<R>(
  options: EventContextOptions,
  seeds: EventKindSeeds<typeof mcpKind>,
  fn: () => R,
): R {
  return createEventContext(options, mcpKind, seeds, fn)
}
