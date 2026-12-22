import { EventContext, routeParamsKey, useRouteParams } from '@wooksjs/event-core'
import type { Logger } from '@wooksjs/event-core'
import { describe, expect, it } from 'vitest'

import { Wooks } from './wooks'

const logger = console as unknown as Logger

describe('route params of a child context', () => {
  it('stay on the child: the parent and its other children keep theirs', () => {
    const wooks = new Wooks()
    wooks.on('message', '/rooms/:id', () => {})
    const parent = new EventContext({ logger })
    parent.set(routeParamsKey, { tenant: 'acme' })
    const first = new EventContext({ logger, parent })
    const second = new EventContext({ logger, parent })
    const unmatched = new EventContext({ logger, parent })

    wooks.lookupHandlers('message', '/rooms/1', first)
    wooks.lookupHandlers('message', '/rooms/2', second)
    wooks.lookupHandlers('message', '/nowhere', unmatched)

    expect(useRouteParams(first).params).toEqual({ id: '1' })
    expect(useRouteParams(second).params).toEqual({ id: '2' })
    expect(useRouteParams(unmatched).params).toEqual({})
    expect(useRouteParams(parent).params).toEqual({ tenant: 'acme' })
  })
})
