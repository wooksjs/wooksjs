import { describe, expect, it } from 'vitest'

import { currentConnection, useWsConnection } from '../composables/connection'
import { useWsMessage } from '../composables/message'
import { prepareTestWsConnectionContext, prepareTestWsMessageContext } from '../testing'
import { current, EventContext } from '@wooksjs/event-core'

describe('currentConnection()', () => {
  it('must return connection context from connection handler', () => {
    const runInCtx = prepareTestWsConnectionContext({ id: 'conn-1' })
    runInCtx(() => {
      const ctx = currentConnection()
      expect(ctx).toBeInstanceOf(EventContext)
      // In connection context, parent is undefined — returns current()
      expect(ctx.parent).toBeUndefined()
    })
  })

  it('must return connection context from message handler', () => {
    const runInCtx = prepareTestWsMessageContext({
      id: 'conn-1',
      event: 'test',
      path: '/test',
    })
    runInCtx(() => {
      const ctx = currentConnection()
      expect(ctx).toBeInstanceOf(EventContext)
      // In message context, returns parent (connection ctx)
      expect(ctx.parent).toBeUndefined()
    })
  })
})

describe('useWsConnection()', () => {
  it('must return connection id and methods', () => {
    const runInCtx = prepareTestWsConnectionContext({ id: 'conn-42' })
    runInCtx(() => {
      const { id, send, close, context } = useWsConnection()
      expect(id).toBe('conn-42')
      expect(() => {
        send('event', '/path')
      }).not.toThrow()
      expect(typeof close).toBe('function')
      expect(context).toBe(current())
    })
  })

  it('must return the connection context under an HTTP parent', () => {
    const httpCtx = new EventContext({ logger: console as any })
    const runInCtx = prepareTestWsConnectionContext({ parentCtx: httpCtx })
    runInCtx(() => {
      expect(currentConnection()).toBe(current())
      expect(useWsConnection().context).toBe(current())
    })
  })
})

describe('useWsMessage()', () => {
  it('must return message data from message context', () => {
    const runInCtx = prepareTestWsMessageContext({
      event: 'message',
      path: '/chat/lobby',
      data: { text: 'hello' },
      messageId: 42,
    })
    runInCtx(() => {
      const { data, path, event, id, raw } = useWsMessage<{ text: string }>()
      expect(data).toEqual({ text: 'hello' })
      expect(path).toBe('/chat/lobby')
      expect(event).toBe('message')
      expect(id).toBe(42)
      expect(raw).toBeDefined()
    })
  })
})

describe('parent context chain', () => {
  it('must traverse parent chain from message to connection to HTTP context', () => {
    // Simulate an HTTP parent context (as event-http would create during upgrade)
    const httpCtx = new EventContext({ logger: console as any })
    const runInCtx = prepareTestWsMessageContext({
      event: 'test',
      path: '/test',
      parentCtx: httpCtx,
    })
    runInCtx(() => {
      const connCtx = currentConnection()
      expect(connCtx).toBeInstanceOf(EventContext)
      // Connection context's parent should be the HTTP context
      expect(connCtx.parent).toBe(httpCtx)
    })
  })
})
