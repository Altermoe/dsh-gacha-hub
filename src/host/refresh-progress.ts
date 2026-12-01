import { z } from 'zod'
import { GachaError, type RefreshProgress } from '../bridge.js'

export const refreshRequestIdSchema = z.uuid()
export const refreshProgressSchema = z.object({
  requestId: refreshRequestIdSchema,
  cancel: z.literal(true).optional(),
})

export function createRefreshProgress() {
  const active = new Map<string, { controller: AbortController; progress: RefreshProgress }>()

  return {
    open(id: string, signal: AbortSignal) {
      if (active.has(id)) throw new GachaError('invalid-request')
      const controller = new AbortController()
      const task: { controller: AbortController; progress: RefreshProgress } = {
        controller,
        progress: { stage: 'authorizing' },
      }
      active.set(id, task)
      return {
        signal: AbortSignal.any([signal, controller.signal]),
        report(progress: RefreshProgress) {
          task.progress = progress
        },
        close() {
          active.delete(id)
        },
      }
    },
    control(id: string, cancel: boolean): RefreshProgress | null {
      const task = active.get(id)
      if (!task) return null
      if (cancel && (task.progress.stage === 'authorizing' || task.progress.stage === 'fetching')) {
        task.progress = { stage: 'cancelling' }
        task.controller.abort(new GachaError('refresh-cancelled'))
      }
      return task.progress
    },
  }
}

export type TrackRefresh = ReturnType<typeof createRefreshProgress>['open']
