import { readFile } from 'node:fs/promises'
import { GachaError, type ErrorCode } from '../bridge.js'
import type { LoginContinuation, LoginStart, LoginState } from '../login.js'
import { createMihoyoService } from './mihoyo.js'

export type ProviderStep =
  | {
      view: Exclude<LoginState, { status: 'roles' }>
      resume(input: LoginContinuation, signal: AbortSignal): Promise<ProviderStep>
    }
  | { view: Extract<LoginState, { status: 'roles' }> }

export interface LoginProvider {
  start(input: LoginStart, signal: AbortSignal): Promise<ProviderStep>
}

type ProviderError = Extract<
  ErrorCode,
  'login-failed' | 'login-expired' | 'invalid-credentials' | 'rate-limit' | 'no-account'
>

interface ProviderModule {
  createLoginProvider(options: {
    fetch: typeof fetch
    createMihoyoService: typeof createMihoyoService
    fail: (code: ProviderError) => GachaError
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
    const provider = createLoginProvider({
      fetch: globalThis.fetch,
      createMihoyoService,
      fail: (code) => new GachaError(code),
    })
    if (typeof provider.start !== 'function') throw new TypeError('Missing login provider')
    return provider
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined
    // Module import and filesystem errors can contain the source or local paths.
    throw new GachaError('login-unavailable')
  }
}
