import { useEffect, useRef, useState } from 'react'
import type { Account } from '../archive.js'
import type { HubCall, MergeResult, RefreshMode, RefreshProgress } from '../bridge.js'

export type RefreshSource = 'miyoushe' | 'client'

export interface RefreshTarget {
  account: Account
  mode: RefreshMode
  source: RefreshSource
  gamePath: string | undefined
}

interface ActiveRefresh extends RefreshTarget {
  requestId: string
  progress?: RefreshProgress
  cancelPending?: boolean
  cancelError?: unknown
}

export type RefreshOutcome = { result: MergeResult } | { error: unknown }

function newRequestId(): string {
  // DSH Web can run over plain HTTP on a non-loopback address.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const view = new DataView(bytes.buffer)
  view.setUint8(6, (view.getUint8(6) & 0x0f) | 0x40)
  view.setUint8(8, (view.getUint8(8) & 0x3f) | 0x80)
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const authorizing: RefreshProgress = { stage: 'authorizing' }
const cancelling: RefreshProgress = { stage: 'cancelling' }

function sameProgress(before: RefreshProgress | undefined, next: RefreshProgress) {
  return next.stage === 'fetching'
    ? before?.stage === 'fetching' && before.pool === next.pool && before.page === next.page
    : before?.stage === next.stage
}

export function useRefresh(
  call: HubCall,
  onFinish: (target: RefreshTarget, outcome: RefreshOutcome) => void,
) {
  const [active, setActive] = useState<ActiveRefresh>()
  const request = useRef<{ id: string; controller: AbortController }>(undefined)
  useEffect(() => () => request.current?.controller.abort(), [])

  const progress = active?.cancelPending ? cancelling : (active?.progress ?? authorizing)
  const canCancel =
    active?.progress !== undefined &&
    (progress.stage === 'authorizing' || progress.stage === 'fetching')

  function update(id: string, change: (before: ActiveRefresh) => ActiveRefresh) {
    setActive((before) => (before?.requestId === id ? change(before) : before))
  }

  async function start(target: RefreshTarget) {
    if (request.current) return
    const { account, mode, source, gamePath } = target
    const requestId = newRequestId()
    const controller = new AbortController()
    const { signal } = controller
    request.current = { id: requestId, controller }
    setActive({ ...target, requestId })
    let timer: ReturnType<typeof setTimeout> | undefined

    async function poll() {
      if (signal.aborted) return
      const next = await call('refresh-progress', { requestId }, signal).catch(() => null)
      if (signal.aborted) return
      if (next) {
        update(requestId, (before) =>
          before.progress?.stage === 'saving' ||
          before.progress?.stage === 'cancelling' ||
          sameProgress(before.progress, next)
            ? before
            : { ...before, progress: next },
        )
      }
      if (next?.stage !== 'saving' && next?.stage !== 'cancelling') {
        timer = setTimeout(() => void poll(), 500)
      }
    }

    let outcome: RefreshOutcome
    try {
      // Check Host support before starting a refresh that the Client could not monitor.
      await call('refresh-progress', { requestId }, signal)
      signal.throwIfAborted()
      const input = { id: account.id, mode, requestId }
      const result =
        source === 'client'
          ? call('refresh-client', { ...input, ...(gamePath && { gamePath }) }, signal)
          : call('refresh', input, signal)
      void poll()
      outcome = { result: await result }
    } catch (error) {
      outcome = { error }
    }

    clearTimeout(timer)
    if (signal.aborted) return
    controller.abort()
    request.current = undefined
    setActive(undefined)
    onFinish(target, outcome)
  }

  async function cancel() {
    const current = request.current
    if (!active || !canCancel || current?.id !== active.requestId) return
    const { id, controller } = current
    const { signal } = controller
    update(id, (before) => ({ ...before, cancelPending: true, cancelError: undefined }))
    try {
      const next = await call('refresh-progress', { requestId: id, cancel: true }, signal)
      if (!signal.aborted) {
        update(id, (before) => ({
          ...before,
          ...(next && { progress: next }),
          cancelPending: false,
        }))
      }
    } catch (cancelError) {
      if (!signal.aborted)
        update(id, (before) => ({ ...before, cancelPending: false, cancelError }))
    }
  }

  return { active, progress, canCancel, start, cancel }
}
