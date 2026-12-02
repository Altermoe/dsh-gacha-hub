import { readFile } from 'node:fs/promises'
import type { Account } from '../archive.js'
import { GachaError, type ErrorCode } from '../bridge.js'
import type { LoginContinuation, LoginRole, LoginStart, LoginState } from '../login.js'
import { createMihoyoService, type MiyousheSession } from './mihoyo.js'
import { observePrivateFetch } from './request-diagnostics.js'

export type ProviderStep =
  | {
      view: Exclude<LoginState, { status: 'roles' }>
      resume(input: LoginContinuation, signal: AbortSignal): Promise<ProviderStep>
    }
  | { view: Extract<LoginState, { status: 'roles' }>; session?: MiyousheSession }

export type HistoryPageReader = (
  pool: string,
  endId: string,
  page: number,
  signal: AbortSignal,
) => Promise<Record<string, unknown>>

export interface ClientHistoryAccess {
  getPage: HistoryPageReader
  market: 'cn' | 'global'
  lang: string
  region?: string | null
}

export interface LoginProvider {
  start(input: LoginStart, signal: AbortSignal): Promise<ProviderStep>
  listRoles?(session: MiyousheSession, signal: AbortSignal): Promise<readonly LoginRole[]>
  openHistory?(
    session: MiyousheSession,
    role: LoginRole,
    signal: AbortSignal,
  ): Promise<HistoryPageReader>
  openClientHistory?(
    account: Pick<Account, 'game' | 'uid'>,
    gamePath: string | undefined,
    signal: AbortSignal,
  ): Promise<ClientHistoryAccess>
}

export type ProviderError = Extract<
  ErrorCode,
  | 'login-failed'
  | 'login-expired'
  | 'invalid-credentials'
  | 'rate-limit'
  | 'no-account'
  | 'expired-link'
  | 'sync-failed'
  | 'client-path-not-found'
  | 'client-history-not-found'
  | 'login-account-mismatch'
>

interface ProviderModule {
  createLoginProvider(options: {
    fetch: typeof fetch
    createMihoyoService: typeof createMihoyoService
    fail: (code: ProviderError, options?: ErrorOptions) => GachaError
  }): LoginProvider
}

const privateProvider = new URL('../../login/private/provider.mjs', import.meta.url)
const gitCryptHeader = Buffer.from('\0GITCRYPT\0')

export async function loadLoginProvider(
  file = privateProvider,
): Promise<LoginProvider | undefined> {
  try {
    const contents = await readFile(file)
    if (contents.subarray(0, gitCryptHeader.length).equals(gitCryptHeader)) return undefined

    const { createLoginProvider } = (await import(file.href)) as ProviderModule
    const fetchRequest = globalThis.fetch
    const privateFetch = observePrivateFetch(fetchRequest)
    const provider = createLoginProvider({
      fetch: privateFetch,
      createMihoyoService: (options) =>
        createMihoyoService(
          options?.fetch === privateFetch ? { ...options, fetch: fetchRequest } : options,
        ),
      fail: (code, options) => new GachaError(code, options),
    })
    if (typeof provider.start !== 'function') throw new TypeError('Missing login provider')
    return provider
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined
    // Module import and filesystem errors can contain the source or local paths.
    throw new GachaError('login-unavailable')
  }
}
