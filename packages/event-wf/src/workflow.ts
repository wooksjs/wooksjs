import type { Step, TFlowOutput, TWorkflowSpy } from '@prostojs/wf'
import { Workflow } from '@prostojs/wf'
import { current } from '@wooksjs/event-core'
import type { Wooks } from 'wooks'

import { wfKind } from './wf-kind'

/** Workflow engine that resolves steps via Wooks router lookup. */
export class WooksWorkflow<T, IR> extends Workflow<T, IR> {
  constructor(protected wooks: Wooks) {
    super([])
  }

  /**
   * `start()` with the position array of the run: the engine keeps it up to date, so
   * `useWfState().indexes()` reads the live position.
   */
  async startAt<I>(
    indexes: number[],
    run: { schemaId: string; context: T; input?: I; spy?: TWorkflowSpy<T, I, IR> },
  ): Promise<TFlowOutput<T, unknown, IR>> {
    const schema = this.schemas[run.schemaId]
    if (!schema) {
      throw new Error(`Workflow schema id "${run.schemaId}" does not exist.`)
    }
    return this.convertToOutput(
      await this.loopInto('workflow', { ...run, schema, indexes }),
      run.spy,
    )
  }

  protected resolveStep<I, IR2>(stepId: string): Step<T, I, IR2> {
    const stepIdNorm = `/${stepId}`.replace(/\/{2,}/gu, '/')
    try {
      const ctx = current()
      const found = this.wooks.lookup('WF_STEP' as 'GET', stepIdNorm)
      if (found.handlers?.length) {
        ctx.set(wfKind.keys.stepId, stepIdNorm)
        return found.handlers[0]() as Step<T, I, IR2>
      }
    } catch {
      const router = this.wooks.getRouter()
      const found = router.lookup('WF_STEP' as 'GET', stepIdNorm)
      if (found?.route?.handlers.length) {
        return found.route.handlers[0]() as Step<T, I, IR2>
      }
    }
    throw new Error(`Step "${stepIdNorm}" not found.`)
  }
}
