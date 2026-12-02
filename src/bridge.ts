import type { Account, AccountEdit, AccountId, PlayerId, UserProfile } from './archive.js'
import type { DiagnosticLogSnapshot } from './diagnostics.js'
import type { LoginMethod, LoginProgress, LoginRequest } from './login.js'
import type { Game } from './preferences.js'

export const channel = '/gacha-hub'
export const linkLimit = 8192

export const errorCodes = [
  'unavailable',
  'invalid-request',
  'invalid-link',
  'wrong-game',
  'expired-link',
  'no-account',
  'user-not-found',
  'user-name-taken',
  'user-in-use',
  'rate-limit',
  'sync-failed',
  'refresh-cancelled',
  'client-refresh-unavailable',
  'client-path-not-found',
  'client-history-not-found',
  'login-host-outdated',
  'login-unavailable',
  'login-failed',
  'login-expired',
  'login-account-mismatch',
  'invalid-credentials',
  'credential-conflict',
  'invalid-file',
  'no-game-in-file',
  'storage',
] as const

export type ErrorCode = (typeof errorCodes)[number]

export class GachaError extends Error {
  constructor(
    readonly code: ErrorCode,
    options?: ErrorOptions,
  ) {
    super(code, options)
  }
}

interface ImportSelection {
  uid: string
  player: PlayerId
  knownUser?: true | undefined
}

export interface ImportRow {
  uid: string
  account?: Pick<Account, 'uid' | 'alias' | 'player'> | undefined
  added: number
  duplicates: number
  invalid: number
  canImport: boolean
}

export interface MergeResult {
  added: number
  duplicates: number
}

export const refreshModes = ['incremental', 'full'] as const
export type RefreshMode = (typeof refreshModes)[number]

export type RefreshProgress =
  | { stage: 'authorizing' }
  | { stage: 'fetching'; pool: string; page: number; completedPools: number; totalPools: number }
  | { stage: 'saving' }
  | { stage: 'cancelling' }

export interface AccountStatus {
  state: 'valid' | 'missing' | 'expired' | 'unavailable' | 'error'
  avatarUrl?: string
  errorCode?: ErrorCode
  requestError?:
    | { kind: 'http' | 'retcode'; code: number }
    | { kind: 'transport' | 'invalid-response' }
}

export interface HubEndpoints {
  'diagnostic-log': { input: null; output: DiagnosticLogSnapshot }
  archive: { input: null; output: readonly Account[] }
  users: { input: null; output: readonly UserProfile[] }
  'save-user': { input: { id?: string | undefined; name: string }; output: UserProfile }
  'delete-user': { input: { id: string }; output: null }
  'assign-account': { input: { id: AccountId; player: PlayerId }; output: Account }
  'account-avatars': {
    input: { ids: AccountId[]; includeMissing?: true | undefined }
    // Null confirms no usable binding or avatar. An omitted ID has no reliable result.
    output: Partial<Record<AccountId, string | null>>
  }
  'account-status': {
    input: { ids: AccountId[]; includeAvatar?: false | undefined }
    output: Partial<Record<AccountId, AccountStatus>>
  }
  'refresh-accounts': { input: null; output: readonly AccountId[] }
  refresh: {
    input: { id: AccountId; mode: RefreshMode; requestId?: string | undefined }
    output: MergeResult
  }
  'refresh-client': {
    input: HubEndpoints['refresh']['input'] & { gamePath?: string | undefined }
    output: MergeResult
  }
  'refresh-progress': {
    input: { requestId: string; cancel?: true }
    output: RefreshProgress | null
  }
  'preview-import': {
    input: { game: Game; contents: string }
    output: { rows: ImportRow[]; otherGame: boolean }
  }
  import: {
    input: { game: Game; contents: string; selection: ImportSelection[] }
    output: MergeResult
  }
  export: { input: { game: Game; ids: AccountId[] }; output: string }
  'save-account': { input: AccountEdit; output: Account }
  'delete-account': { input: { id: AccountId }; output: null }
  'login-methods': { input: null; output: readonly LoginMethod[] }
  login: { input: LoginRequest; output: LoginProgress }
}

export type HubCall = <K extends keyof HubEndpoints>(
  endpoint: K,
  payload: HubEndpoints[K]['input'],
  signal?: AbortSignal,
) => Promise<HubEndpoints[K]['output']>
