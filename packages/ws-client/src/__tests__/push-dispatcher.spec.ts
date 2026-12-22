import { describe, expect, it, vi } from 'vitest'

import { PushDispatcher } from '../push-dispatcher'
import type { WsClientPushEvent } from '../types'

describe('PushDispatcher', () => {
  describe('exact match', () => {
    it('must dispatch to exact path listener', () => {
      const dispatcher = new PushDispatcher()
      const handler = vi.fn()

      dispatcher.on('message', '/chat/lobby', handler)
      dispatcher.dispatch({ event: 'message', path: '/chat/lobby', data: { text: 'hi' } })

      expect(handler).toHaveBeenCalledOnce()
      expect(handler).toHaveBeenCalledWith({
        event: 'message',
        path: '/chat/lobby',
        params: {},
        data: { text: 'hi' },
      })
    })

    it('must not dispatch to non-matching path', () => {
      const dispatcher = new PushDispatcher()
      const handler = vi.fn()

      dispatcher.on('message', '/chat/lobby', handler)
      dispatcher.dispatch({ event: 'message', path: '/chat/other' })

      expect(handler).not.toHaveBeenCalled()
    })

    it('must not dispatch to non-matching event', () => {
      const dispatcher = new PushDispatcher()
      const handler = vi.fn()

      dispatcher.on('message', '/chat/lobby', handler)
      dispatcher.dispatch({ event: 'update', path: '/chat/lobby' })

      expect(handler).not.toHaveBeenCalled()
    })

    it('must support multiple handlers for same event:path', () => {
      const dispatcher = new PushDispatcher()
      const h1 = vi.fn()
      const h2 = vi.fn()

      dispatcher.on('message', '/chat/lobby', h1)
      dispatcher.on('message', '/chat/lobby', h2)
      dispatcher.dispatch({ event: 'message', path: '/chat/lobby' })

      expect(h1).toHaveBeenCalledOnce()
      expect(h2).toHaveBeenCalledOnce()
    })

    it('must unregister exact handler', () => {
      const dispatcher = new PushDispatcher()
      const handler = vi.fn()

      const off = dispatcher.on('message', '/chat/lobby', handler)
      off()
      dispatcher.dispatch({ event: 'message', path: '/chat/lobby' })

      expect(handler).not.toHaveBeenCalled()
    })
  })

  describe('wildcard match', () => {
    it('must dispatch to wildcard listener', () => {
      const dispatcher = new PushDispatcher()
      const handler = vi.fn()

      dispatcher.on('message', '/chat/*', handler)
      dispatcher.dispatch({ event: 'message', path: '/chat/lobby', params: { room: 'lobby' } })

      expect(handler).toHaveBeenCalledOnce()
      expect(handler).toHaveBeenCalledWith({
        event: 'message',
        path: '/chat/lobby',
        params: { room: 'lobby' },
        data: undefined,
      })
    })

    it('must match nested paths with wildcard', () => {
      const dispatcher = new PushDispatcher()
      const handler = vi.fn()

      dispatcher.on('update', '/api/*', handler)
      dispatcher.dispatch({ event: 'update', path: '/api/users/123/profile' })

      expect(handler).toHaveBeenCalledOnce()
    })

    it('must not match wrong event with wildcard', () => {
      const dispatcher = new PushDispatcher()
      const handler = vi.fn()

      dispatcher.on('message', '/chat/*', handler)
      dispatcher.dispatch({ event: 'update', path: '/chat/lobby' })

      expect(handler).not.toHaveBeenCalled()
    })

    it('must unregister wildcard handler', () => {
      const dispatcher = new PushDispatcher()
      const handler = vi.fn()

      const off = dispatcher.on('message', '/chat/*', handler)
      off()
      dispatcher.dispatch({ event: 'message', path: '/chat/lobby' })

      expect(handler).not.toHaveBeenCalled()
    })
  })

  describe('mixed exact + wildcard', () => {
    it('must dispatch to both exact and wildcard listeners', () => {
      const dispatcher = new PushDispatcher()
      const exact = vi.fn()
      const wildcard = vi.fn()

      dispatcher.on('message', '/chat/lobby', exact)
      dispatcher.on('message', '/chat/*', wildcard)
      dispatcher.dispatch({ event: 'message', path: '/chat/lobby' })

      expect(exact).toHaveBeenCalledOnce()
      expect(wildcard).toHaveBeenCalledOnce()
    })
  })

  describe.each(['/chat/*', '/chat/lobby'])('listeners changing during a dispatch (%s)', (path) => {
    const push = { event: 'message', path: '/chat/lobby' }

    it('must call the next listener after one removed itself', () => {
      const dispatcher = new PushDispatcher()
      const calls: string[] = []
      const off = dispatcher.on('message', path, () => {
        calls.push('once')
        off()
      })
      dispatcher.on('message', path, () => calls.push('b'))
      dispatcher.on('message', path, () => calls.push('c'))

      dispatcher.dispatch(push)
      dispatcher.dispatch(push)

      expect(calls).toEqual(['once', 'b', 'c', 'b', 'c'])
    })

    it('must not remove a newer listener when an unregister function is called again', () => {
      const dispatcher = new PushDispatcher()
      const handler = vi.fn()
      const off = dispatcher.on('message', path, handler)
      off()
      const offNewer = dispatcher.on('message', path, handler)
      off()

      dispatcher.dispatch(push)
      expect(handler).toHaveBeenCalledOnce()
      offNewer()
      dispatcher.dispatch(push)
      expect(handler).toHaveBeenCalledOnce()
    })

    it('must count one function registered twice as two listeners', () => {
      const dispatcher = new PushDispatcher()
      const handler = vi.fn()
      const off = dispatcher.on('message', path, handler)
      dispatcher.on('message', path, handler)

      dispatcher.dispatch(push)
      expect(handler).toHaveBeenCalledTimes(2)
      off()
      dispatcher.dispatch(push)
      expect(handler).toHaveBeenCalledTimes(3)
    })

    it('must not call a listener another one removed', () => {
      const dispatcher = new PushDispatcher()
      const removed = vi.fn()
      dispatcher.on('message', path, () => {
        off()
      })
      const off = dispatcher.on('message', path, removed)

      dispatcher.dispatch(push)

      expect(removed).not.toHaveBeenCalled()
    })

    it('must call a listener that registers itself again once per push', () => {
      const dispatcher = new PushDispatcher()
      dispatcher.on('message', path, () => {})
      let calls = 0
      const handler = () => {
        off()
        // guards the test against an endless dispatch
        if (++calls < 10) {
          off = dispatcher.on('message', path, handler)
        }
      }
      let off = dispatcher.on('message', path, handler)

      dispatcher.dispatch(push)
      expect(calls).toBe(1)
      dispatcher.dispatch(push)
      expect(calls).toBe(2)
    })
  })

  it('must clear all listeners', () => {
    const dispatcher = new PushDispatcher()
    const h1 = vi.fn()
    const h2 = vi.fn()

    dispatcher.on('message', '/chat/lobby', h1)
    dispatcher.on('message', '/chat/*', h2)
    dispatcher.clear()
    dispatcher.dispatch({ event: 'message', path: '/chat/lobby' })

    expect(h1).not.toHaveBeenCalled()
    expect(h2).not.toHaveBeenCalled()
  })

  it('must pass params from server', () => {
    const dispatcher = new PushDispatcher()
    let received: WsClientPushEvent | undefined

    dispatcher.on('message', '/chat/lobby', (ev) => {
      received = ev
    })
    dispatcher.dispatch({
      event: 'message',
      path: '/chat/lobby',
      params: { room: 'lobby' },
      data: { text: 'hello' },
    })

    expect(received).toEqual({
      event: 'message',
      path: '/chat/lobby',
      params: { room: 'lobby' },
      data: { text: 'hello' },
    })
  })
})
