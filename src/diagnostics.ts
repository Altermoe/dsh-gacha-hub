import type { LoginRequest } from './login.js'
import type { Game } from './preferences.js'

export interface DiagnosticOperationContext {
  game?: Game
  mode?: 'incremental' | 'full'
  action?: LoginRequest['action']
  method?: Extract<LoginRequest, { action: 'start' }>['method']
}

export type DiagnosticOutcome = 'pending' | 'success' | 'error' | 'cancelled'

interface DiagnosticEntryBase {
  id: string
  operationId: string
  startedAt: string
  durationMs?: number
  outcome: DiagnosticOutcome
  errorCode?: string
}

export interface DiagnosticOperation extends DiagnosticEntryBase {
  kind: 'operation'
  operation: string
  context?: DiagnosticOperationContext
}

export interface DiagnosticRequest extends DiagnosticEntryBase {
  kind: 'request'
  endpoint: string
  method: string
  httpStatus?: number
  retcode?: number
}

export type DiagnosticEntry = DiagnosticOperation | DiagnosticRequest

export interface DiagnosticLogSnapshot {
  version: 1
  limit: number
  entries: readonly DiagnosticEntry[]
}
