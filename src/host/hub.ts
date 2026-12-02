import { GachaError, type ErrorCode } from '../bridge.js'
import type { DiagnosticOperationContext } from '../diagnostics.js'
import type { ArchiveStore } from './archive-store.js'
import { createDiagnosticLog } from './diagnostics.js'
import type { LoginProvider } from './login-provider.js'
import { createLoginHandler } from './login.js'
import { operations, type LoginHandler, type OperationEndpoint } from './operations.js'
import {
  createRefreshProgress,
  refreshProgressSchema,
  type TrackRefresh,
} from './refresh-progress.js'

export type Handler = (
  endpoint: string,
  payload: unknown,
  signal: AbortSignal,
  peer: { principal: { kind: string } },
) => Promise<
  | { ok: true; value: unknown }
  | { ok: false; error: { code: string; message: string; details: object } }
>

function failure(code: ErrorCode) {
  return { ok: false as const, error: { code, message: code, details: {} } }
}

function invoke<K extends OperationEndpoint>(
  endpoint: K,
  payload: unknown,
  store: ArchiveStore,
  signal: AbortSignal,
  login: LoginHandler,
  trackRefresh: TrackRefresh,
  setContext: (context: DiagnosticOperationContext) => void,
) {
  const handle = operations[endpoint]
  const parsed = handle.schema.safeParse(payload)
  if (!parsed.success) throw new GachaError('invalid-request')
  if (handle.context) setContext(handle.context(parsed.data))
  return handle.invoke(parsed.data, store, signal, login, trackRefresh)
}

export interface OnlineSession {
  login: LoginHandler
  signal: AbortSignal
}

export function createHubHandler(
  archive: Promise<ArchiveStore>,
  lifetime: AbortSignal,
  getSession?: () => OnlineSession | undefined,
  provider = Promise.resolve<LoginProvider | undefined>(undefined),
): Handler {
  const diagnostics = createDiagnosticLog()
  const refreshProgress = createRefreshProgress()
  const withoutCredentials = createLoginHandler(provider, lifetime)
  return async (endpoint, payload, transport, peer) => {
    if (peer.principal.kind !== 'owner') return failure('unavailable')
    if (endpoint === 'diagnostic-log') {
      if (transport.aborted || lifetime.aborted) return failure('unavailable')
      if (payload !== null) return failure('invalid-request')
      return { ok: true, value: diagnostics.snapshot() }
    }
    if (endpoint === 'refresh-progress') {
      if (transport.aborted || lifetime.aborted) return failure('unavailable')
      const parsed = refreshProgressSchema.safeParse(payload)
      if (!parsed.success) return failure('invalid-request')
      const { requestId, cancel } = parsed.data
      return { ok: true, value: refreshProgress.control(requestId, cancel === true) }
    }
    if (!Object.hasOwn(operations, endpoint)) return failure('invalid-request')
    const key = endpoint as OperationEndpoint
    const session = operations[key].authenticated ? getSession?.() : undefined
    const signal = AbortSignal.any(
      session ? [transport, lifetime, session.signal] : [transport, lifetime],
    )
    try {
      const value = await diagnostics.runOperation(
        endpoint,
        async (setContext) => {
          signal.throwIfAborted()
          const store = await archive
          signal.throwIfAborted()
          const result = await invoke(
            key,
            payload,
            store,
            signal,
            session?.login ?? withoutCredentials,
            refreshProgress.open,
            setContext,
          )
          signal.throwIfAborted()
          return result
        },
        signal,
      )
      return { ok: true, value }
    } catch (error) {
      if (signal.aborted) return failure('unavailable')
      return failure(error instanceof GachaError ? error.code : 'storage')
    }
  }
}
