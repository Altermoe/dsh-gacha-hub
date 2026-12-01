import { z } from 'zod'
import { accountId, compareDraws } from '../archive.js'
import { GachaError, refreshModes, type ErrorCode, type HubEndpoints } from '../bridge.js'
import type { ArchiveStore } from './archive-store.js'
import { readAccountHistory } from './history.js'
import { createLoginHandler, loginRequestSchema } from './login.js'
import { accountIdSchema, gameSchema, profileNameSchema, uidSchema } from './records.js'
import { exportUigf, readUigf } from './uigf.js'

export type Handler = (
  endpoint: string,
  payload: unknown,
  signal: AbortSignal,
  peer: { principal: { kind: string } },
) => Promise<
  | { ok: true; value: unknown }
  | { ok: false; error: { code: string; message: string; details: object } }
>

const fileRequest = z.object({ game: gameSchema, contents: z.string() })
type LoginHandler = ReturnType<typeof createLoginHandler>
const handlers = {
  archive: {
    schema: z.null(),
    run: (_input, store) => store.list(),
  },
  'account-avatars': {
    authenticated: true,
    schema: z.object({ ids: z.array(accountIdSchema) }),
    run: ({ ids }, store, signal, login) =>
      login.accountAvatars(
        ids.filter((id) => store.get(id)),
        signal,
      ),
  },
  'account-status': {
    authenticated: true,
    schema: z.object({ ids: z.array(accountIdSchema) }),
    run: ({ ids }, store, signal, login) =>
      login.accountStatus(
        ids.filter((id) => store.get(id)),
        signal,
      ),
  },
  'refresh-accounts': {
    authenticated: true,
    schema: z.null(),
    run: (_input, store, _signal, login) => login.refreshAccounts(store),
  },
  refresh: {
    authenticated: true,
    schema: z.object({ id: accountIdSchema, mode: z.enum(refreshModes) }),
    async run({ id, mode }, store, signal, login) {
      const { account, signal: operation } = store.openRefresh(id, signal)
      try {
        const getPage = await login.openHistory(account, operation)
        const { history, heads } = await readAccountHistory(account, mode, getPage, operation)
        return await store.merge(account.game, history, account.player, operation, heads)
      } catch (error) {
        operation.throwIfAborted()
        throw error
      }
    },
  },
  'preview-import': {
    schema: fileRequest,
    run({ game, contents }, store) {
      const { histories, otherGame } = readUigf(game, contents)
      const rows = Array.from(histories.values(), ({ uid, records, invalid }) => {
        const existing = store.get(accountId(game, uid))
        const account = existing && { uid, player: existing.player, alias: existing.alias }
        const { added, duplicates } = compareDraws(existing?.records ?? [], records)
        return { uid, account, added, duplicates, invalid, canImport: !!records.length || !invalid }
      })
      return { rows, otherGame }
    },
  },
  import: {
    schema: fileRequest.extend({
      selection: z.array(z.object({ uid: uidSchema, player: profileNameSchema })).min(1),
    }),
    async run({ game, contents, selection }, store, signal) {
      const { histories } = readUigf(game, contents)
      const selected = new Map(selection.map(({ uid, player }) => [uid, player]))
      const imports = Array.from(selected, ([uid, player]) => {
        const history = histories.get(uid)
        if (!history || (!history.records.length && history.invalid)) {
          throw new GachaError('invalid-request')
        }
        return { history, player }
      })
      let added = 0
      let duplicates = 0
      for (const { history, player } of imports) {
        const result = await store.merge(game, history, player, signal)
        added += result.added
        duplicates += result.duplicates
      }
      return { added, duplicates }
    },
  },
  export: {
    schema: z.object({ game: gameSchema, ids: z.array(accountIdSchema).min(1) }),
    run({ game, ids }, store) {
      const accounts = [...new Set(ids)].map((id) => {
        const account = store.get(id)
        if (account?.game !== game) throw new GachaError('invalid-request')
        return account
      })
      return exportUigf(game, accounts)
    },
  },
  'save-account': {
    schema: z.object({
      id: accountIdSchema,
      alias: profileNameSchema,
      player: profileNameSchema.optional(),
    }),
    run: (input, store, signal) => store.edit(input, signal),
  },
  'delete-account': {
    schema: z.object({ id: accountIdSchema }),
    async run({ id }, store, signal) {
      await store.delete(id, signal)
      return null
    },
  },
  'login-methods': {
    authenticated: true,
    schema: z.null(),
    run: (_input, _store, _signal, login) => login.methods(),
  },
  login: {
    authenticated: true,
    schema: loginRequestSchema,
    run: (input, store, signal, login) => login.run(input, store, signal),
  },
} satisfies {
  [K in keyof HubEndpoints]: {
    authenticated?: true
    schema: z.ZodType<HubEndpoints[K]['input']>
    run: (
      input: HubEndpoints[K]['input'],
      store: ArchiveStore,
      signal: AbortSignal,
      login: LoginHandler,
    ) => HubEndpoints[K]['output'] | Promise<HubEndpoints[K]['output']>
  }
}

function failure(code: ErrorCode) {
  return { ok: false as const, error: { code, message: code, details: {} } }
}

async function dispatch<K extends keyof HubEndpoints>(
  endpoint: K,
  payload: unknown,
  store: ArchiveStore,
  signal: AbortSignal,
  login: LoginHandler,
) {
  const schema = handlers[endpoint].schema as z.ZodType<HubEndpoints[K]['input']>
  const parsed = schema.safeParse(payload)
  if (!parsed.success) throw new GachaError('invalid-request')
  const run = handlers[endpoint].run as (
    input: HubEndpoints[K]['input'],
    store: ArchiveStore,
    signal: AbortSignal,
    login: LoginHandler,
  ) => unknown
  return run(parsed.data, store, signal, login)
}

export interface OnlineSession {
  login: LoginHandler
  signal: AbortSignal
}

export function createHubHandler(
  archive: Promise<ArchiveStore>,
  lifetime: AbortSignal,
  getSession?: () => OnlineSession | undefined,
): Handler {
  const offline = createLoginHandler(Promise.resolve(undefined), lifetime)
  return async (endpoint, payload, transport, peer) => {
    if (peer.principal.kind !== 'owner') return failure('unavailable')
    if (!Object.hasOwn(handlers, endpoint)) return failure('invalid-request')
    const key = endpoint as keyof HubEndpoints
    const session = 'authenticated' in handlers[key] ? getSession?.() : undefined
    const signal = AbortSignal.any(
      session ? [transport, lifetime, session.signal] : [transport, lifetime],
    )
    try {
      signal.throwIfAborted()
      const store = await archive
      signal.throwIfAborted()
      const value = await dispatch(key, payload, store, signal, session?.login ?? offline)
      signal.throwIfAborted()
      return { ok: true, value }
    } catch (error) {
      if (signal.aborted) return failure('unavailable')
      return failure(error instanceof GachaError ? error.code : 'storage')
    }
  }
}
