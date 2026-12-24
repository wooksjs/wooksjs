import type { TConsoleBase } from '@prostojs/logger'
import { expect, it, vi } from 'vitest'

import { Wooks } from './index'

const plain = () =>
  ({ log: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) as TConsoleBase

it('getLogger() uses createTopic() of any logger that has it, and else the logger itself', () => {
  const child = plain()
  const createTopic = vi.fn(() => child)
  const own = Object.assign(plain(), { createTopic })
  expect(new Wooks({ logger: own }).getLogger('orders')).toBe(child)
  expect(createTopic).toHaveBeenCalledWith('orders')

  const without = plain()
  expect(new Wooks({ logger: without }).getLogger('orders')).toBe(without)
})
