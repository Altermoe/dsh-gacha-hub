import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import { channel } from './bridge.js'
import {
  archiveDomain,
  createArchiveStore,
  type AccountTable,
  type UserTable,
} from './host/archive-store.js'
import type { HostCredentials } from './host/credentials.js'
import { createHubHandler, type Handler, type OnlineSession } from './host/hub.js'
import { createLoginHandler } from './host/login.js'
import { loadLoginProvider } from './host/login-provider.js'
import { defaultHistoryLimit, defaultPage, historyLimitRange, pages } from './preferences.js'

export const name = 'gacha-hub'

export const Config = Schema.object({
  defaultPage: Schema.union([...pages])
    .default(defaultPage)
    .volatile(),
  historyLimit: Schema.natural()
    .min(historyLimitRange.min)
    .max(historyLimitRange.max)
    .default(defaultHistoryLimit)
    .volatile(),
})

// DSH 0.2.3-alpha.2 services. The standalone bundle consumes these via Cordis injection.
interface HostServices {
  storageDomain: {
    open(spec: typeof archiveDomain): Promise<{
      table(name: 'accounts'): AccountTable
      table(name: 'users'): UserTable
      close(): Promise<void>
    }>
  }
  connection: {
    rpc: { handle(channel: string, handler: Handler): () => Promise<void> }
  }
}

export function apply(ctx: Context): void {
  ctx.inject(['connection', 'webServer', 'storageDomain'], (scope) => {
    const { connection, storageDomain } = scope as Context & HostServices
    const lifetime = new AbortController()
    const domain = storageDomain.open(archiveDomain)
    const archive = domain.then((opened) =>
      createArchiveStore(opened.table('accounts'), opened.table('users')),
    )
    const loginProvider = loadLoginProvider()
    let session: OnlineSession | undefined
    scope.inject(['credentials'], (online) => {
      const controller = new AbortController()
      const signal = AbortSignal.any([lifetime.signal, controller.signal])
      const { credentials } = online as Context & { credentials: HostCredentials }
      const login = createLoginHandler(loginProvider, signal, credentials)
      online.effect(() => {
        session = { login, signal }
        return () => {
          controller.abort()
          session = undefined
        }
      }, 'gacha-hub: authenticated requests')
    })
    // The first RPC can arrive after the storage open has already settled.
    void archive.catch(() => undefined)
    scope.effect(
      () => async () => {
        lifetime.abort()
        const opened = await domain.catch(() => undefined)
        await opened?.close()
      },
      'gacha-hub: archive',
    )
    connection.rpc.handle(
      channel,
      createHubHandler(archive, lifetime.signal, () => session, loginProvider),
    )
  })
}
