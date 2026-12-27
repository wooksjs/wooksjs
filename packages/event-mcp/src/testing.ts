import { EventContext, run } from '@wooksjs/event-core'

import { mcpKind } from './mcp-kind'
import type { TMcpCall } from './types'

/** Options for creating a test context of a call: the name of the `tool` or of the `prompt`. */
export interface TTestMcpContext extends Partial<TMcpCall> {
  /** The HTTP request the call belongs to, for example from `prepareTestHttpContext()`. */
  parentCtx?: EventContext
}

/**
 * Creates the event context of a call for testing. Returns a runner function that executes
 * callbacks inside the context scope.
 *
 * @example
 * ```ts
 * const runInCall = prepareTestMcpContext({ tool: 'find_animals', input: { name: 'Rex' } })
 * const result = await runInCall(() => findAnimals())
 * ```
 */
export function prepareTestMcpContext(options: TTestMcpContext) {
  const { parentCtx, ...call } = options
  const ctx = new EventContext({ logger: console, parent: parentCtx })
  ctx.seed(mcpKind, {
    call: {
      tool: '',
      input: {},
      signal: new AbortController().signal,
      progress: () => {},
      ...call,
    },
  })
  return <T>(cb: () => T) => run(ctx, cb)
}
