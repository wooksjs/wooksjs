import { prepareTestHttpContext, useAuthorization } from '@wooksjs/event-http'
import { current } from '@wooksjs/event-core'
import { describe, expect, it, vi } from 'vitest'

import { prepareTestMcpContext, useMcpCall } from '..'

describe('prepareTestMcpContext', () => {
  it('runs a function as a call of a tool', () => {
    const progress = vi.fn()
    const run = prepareTestMcpContext({ tool: 'find', input: { name: 'Rex' }, progress })
    run(() => {
      const call = useMcpCall<{ name: string }>()
      expect(call.tool).toBe('find')
      expect(call.input.name).toBe('Rex')
      expect(call.signal.aborted).toBe(false)
      expect(call.clientInfo).toBeUndefined()
      call.progress(1, 2)
    })
    expect(progress).toHaveBeenCalledWith(1, 2)
  })

  it('runs a function as a prompt', () => {
    prepareTestMcpContext({ prompt: 'ingest' })(() => {
      expect(useMcpCall()).toMatchObject({ prompt: 'ingest', tool: '', input: {} })
    })
  })

  it('takes an HTTP request as the parent', () => {
    const http = prepareTestHttpContext({ url: '/mcp', headers: { authorization: 'Bearer ada' } })
    const parentCtx = http(() => current())
    prepareTestMcpContext({ tool: 'find', parentCtx })(() => {
      expect(useMcpCall().input).toEqual({})
      expect(useAuthorization().credentials()).toBe('ada')
    })
  })
})

describe('useMcpCall', () => {
  it('fails outside a call, also when it failed in the request before', () => {
    const http = prepareTestHttpContext({ url: '/mcp' })
    http(() => expect(() => useMcpCall()).toThrow('mcp.call'))
    const parentCtx = http(() => current())
    prepareTestMcpContext({ tool: 'find', parentCtx })(() => {
      expect(useMcpCall().tool).toBe('find')
    })
  })
})
