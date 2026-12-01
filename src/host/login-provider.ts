import { readFile } from 'node:fs/promises'
import { GachaError, type ErrorCode } from '../bridge.js'
import type { LoginContinuation, LoginStart, LoginState } from '../login.js'
import { decryptLoginModule } from './login-cipher.js'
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

const packagedProvider = new URL('../../login/miyoushe.v1.enc', import.meta.url)

export async function loadLoginProvider(
  keyFile = process.env.GACHA_HUB_LOGIN_KEY_FILE,
  artifact = packagedProvider,
): Promise<LoginProvider | undefined> {
  if (!keyFile) return undefined

  try {
    const envelope = await readFile(artifact)
    const key = await readFile(keyFile)
    let source: Buffer
    try {
      source = decryptLoginModule(envelope, key)
    } finally {
      key.fill(0)
    }
    let module: ProviderModule
    try {
      module = (await import(
        `data:text/javascript;base64,${source.toString('base64')}`
      )) as ProviderModule
    } finally {
      source.fill(0)
    }
    const provider = module.createLoginProvider({
      fetch: globalThis.fetch,
      createMihoyoService,
      fail: (code) => new GachaError(code),
    })
    if (typeof provider.start !== 'function') throw new TypeError('Missing login provider')
    return provider
  } catch {
    // Module import and filesystem errors can contain the source or local paths.
    throw new GachaError('login-unavailable')
  }
}
