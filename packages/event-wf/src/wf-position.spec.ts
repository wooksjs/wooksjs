import { clearGlobalWooks } from 'wooks'
import { beforeEach, describe, expect, it } from 'vitest'

import { useWfState } from './composables'
import { createWfApp } from './wf-adapter'

beforeEach(() => clearGlobalWooks())

describe('the position of a run', () => {
  it('is live in every step, at a start and at a resume', async () => {
    const seen: string[] = []
    const app = createWfApp<{ rounds: number }>()
    const see = () => seen.push(JSON.stringify(useWfState().indexes()))
    app.step('see', { handler: () => void see() })
    app.step('ask', {
      handler: () => {
        see()
        return useWfState().input() ? undefined : { inputRequired: 'name' }
      },
    })
    app.flow('main', ['see', { while: () => seen.length < 3, steps: ['see'] }, 'ask', 'see'])

    // One variable for all answers: the next input has nothing to do with the type of this one
    let result = await app.start('main', { rounds: 0 }, { input: 1 })
    expect(seen).toEqual(['[0]', '[1,0]', '[1,0]', '[2]'])
    expect(result.state.indexes).toEqual([2])

    seen.length = 0
    result = await app.resume(result.state, { input: 'Ann' })
    expect(seen).toEqual(['[2]', '[3]'])
    expect(result.finished).toBe(true)
  })

  it('belongs to one run', async () => {
    const app = createWfApp<{ n?: number }>()
    app.step('ask', { handler: () => ({ inputRequired: true }) })
    app.flow('main', ['ask'])
    const [a, b] = await Promise.all([app.start('main', {}), app.start('main', {})])
    expect(a.state.indexes).toEqual([0])
    expect(a.state.indexes).not.toBe(b.state.indexes)
  })
})
