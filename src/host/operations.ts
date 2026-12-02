import { z } from 'zod'
import { accountId, compareDraws, type Account, type AccountId } from '../archive.js'
import { GachaError, refreshModes, type HubEndpoints } from '../bridge.js'
import type { DiagnosticOperationContext } from '../diagnostics.js'
import type { Game } from '../preferences.js'
import type { ArchiveStore } from './archive-store.js'
import { readAccountHistory } from './history.js'
import type { ClientHistoryAccess, HistoryPageReader } from './login-provider.js'
import { loginRequestSchema, type createLoginHandler } from './login.js'
import {
  accountIdSchema,
  gameSchema,
  playerIdSchema,
  profileNameSchema,
  uidSchema,
  userIdSchema,
  userNameSchema,
} from './records.js'
import { refreshRequestIdSchema, type TrackRefresh } from './refresh-progress.js'
import { exportUigf, readUigf } from './uigf.js'

export type OperationEndpoint = Exclude<keyof HubEndpoints, 'diagnostic-log' | 'refresh-progress'>
export type LoginHandler = ReturnType<typeof createLoginHandler>

export interface OperationHandle<K extends OperationEndpoint> {
  authenticated?: true
  schema: z.ZodType<HubEndpoints[K]['input']>
  context?: (input: HubEndpoints[K]['input']) => DiagnosticOperationContext
  invoke: (
    input: HubEndpoints[K]['input'],
    store: ArchiveStore,
    signal: AbortSignal,
    login: LoginHandler,
    trackRefresh: TrackRefresh,
  ) => HubEndpoints[K]['output'] | Promise<HubEndpoints[K]['output']>
}

function accountGame(id: AccountId): Game {
  return id.slice(0, id.indexOf('_')) as Game
}

const refreshRequest = z.object({
  id: accountIdSchema,
  mode: z.enum(refreshModes),
  requestId: refreshRequestIdSchema.optional(),
})

function refreshContext({
  id,
  mode,
}: HubEndpoints['refresh']['input']): DiagnosticOperationContext {
  return { game: accountGame(id), mode }
}

async function refreshAccount(
  { id, mode, requestId }: HubEndpoints['refresh']['input'],
  store: ArchiveStore,
  signal: AbortSignal,
  trackRefresh: TrackRefresh,
  openHistory: (
    account: Account,
    signal: AbortSignal,
  ) => Promise<HistoryPageReader | ClientHistoryAccess>,
) {
  const task = requestId === undefined ? undefined : trackRefresh(requestId, signal)
  let operation = task?.signal ?? signal
  try {
    const { account, signal: refresh } = store.openRefresh(id, operation)
    operation = refresh
    const source = await openHistory(account, operation)
    const { history, heads } = await readAccountHistory(
      account,
      mode,
      source,
      operation,
      task?.report,
    )
    operation.throwIfAborted()
    task?.report({ stage: 'saving' })
    return await store.merge(account.game, history, account.player, operation, {
      historyHeads: heads,
    })
  } catch (error) {
    operation.throwIfAborted()
    throw error
  } finally {
    task?.close()
  }
}

const fileRequest = z.object({ game: gameSchema, contents: z.string() })
export const operations: { [K in OperationEndpoint]: OperationHandle<K> } = {
  archive: {
    schema: z.null(),
    invoke: (_input, store) => store.list(),
  },
  users: {
    schema: z.null(),
    invoke: (_input, store) => store.listUsers(),
  },
  'save-user': {
    schema: z.object({ id: userIdSchema.optional(), name: userNameSchema }),
    invoke: ({ id, name }, store, signal) => store.saveUser(id, name, signal),
  },
  'delete-user': {
    schema: z.object({ id: userIdSchema }),
    invoke: ({ id }, store, signal) => store.deleteUser(id, signal),
  },
  'assign-account': {
    schema: z.object({ id: accountIdSchema, player: playerIdSchema }),
    context: ({ id }) => ({ game: accountGame(id) }),
    invoke: ({ id, player }, store, signal) => store.assignAccount(id, player, signal),
  },
  'account-avatars': {
    authenticated: true,
    schema: z.object({ ids: z.array(accountIdSchema), includeMissing: z.literal(true).optional() }),
    invoke: ({ ids, includeMissing }, store, signal, login) =>
      login.accountAvatars(
        ids.filter((id) => store.get(id)),
        signal,
        includeMissing,
      ),
  },
  'account-status': {
    authenticated: true,
    schema: z.object({ ids: z.array(accountIdSchema), includeAvatar: z.literal(false).optional() }),
    invoke: ({ ids, includeAvatar }, store, signal, login) =>
      login.accountStatus(
        ids.filter((id) => store.get(id)),
        signal,
        includeAvatar,
      ),
  },
  'refresh-accounts': {
    authenticated: true,
    schema: z.null(),
    invoke: (_input, store, _signal, login) => login.refreshAccounts(store),
  },
  refresh: {
    authenticated: true,
    schema: refreshRequest,
    context: refreshContext,
    invoke: (input, store, signal, login, trackRefresh) =>
      refreshAccount(input, store, signal, trackRefresh, login.openHistory),
  },
  'refresh-client': {
    schema: refreshRequest.extend({
      gamePath: z
        .string()
        .max(4096)
        .trim()
        .min(1)
        .refine((path) => !path.includes('\0'))
        .optional(),
    }),
    context: refreshContext,
    invoke: (input, store, signal, login, trackRefresh) =>
      refreshAccount(input, store, signal, trackRefresh, (account, operation) =>
        login.openClientHistory(account, input.gamePath, operation),
      ),
  },
  'preview-import': {
    schema: fileRequest,
    context: ({ game }) => ({ game }),
    invoke({ game, contents }, store) {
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
      selection: z
        .array(
          z.object({
            uid: uidSchema,
            player: playerIdSchema,
            knownUser: z.literal(true).optional(),
          }),
        )
        .min(1),
    }),
    context: ({ game }) => ({ game }),
    async invoke({ game, contents, selection }, store, signal) {
      const { histories } = readUigf(game, contents)
      const selected = new Map(selection.map((row) => [row.uid, row]))
      const imports = Array.from(selected.values(), ({ uid, player, knownUser }) => {
        const history = histories.get(uid)
        if (!history || (!history.records.length && history.invalid)) {
          throw new GachaError('invalid-request')
        }
        if (!store.get(accountId(game, uid))) store.validatePlayer(player, knownUser)
        return { history, player, knownUser }
      })
      let added = 0
      let duplicates = 0
      for (const { history, player, knownUser } of imports) {
        const result = await store.merge(game, history, player, signal, { knownUser })
        added += result.added
        duplicates += result.duplicates
      }
      return { added, duplicates }
    },
  },
  export: {
    schema: z.object({ game: gameSchema, ids: z.array(accountIdSchema).min(1) }),
    context: ({ game }) => ({ game }),
    invoke({ game, ids }, store) {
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
      player: playerIdSchema.optional(),
    }),
    context: ({ id }) => ({ game: accountGame(id) }),
    invoke: (input, store, signal) => store.edit(input, signal),
  },
  'delete-account': {
    schema: z.object({ id: accountIdSchema }),
    context: ({ id }) => ({ game: accountGame(id) }),
    async invoke({ id }, store, signal) {
      await store.delete(id, signal)
      return null
    },
  },
  'login-methods': {
    authenticated: true,
    schema: z.null(),
    invoke: (_input, _store, _signal, login) => login.methods(),
  },
  login: {
    authenticated: true,
    schema: loginRequestSchema,
    context(input) {
      const context: DiagnosticOperationContext = { action: input.action }
      if ('method' in input) context.method = input.method
      if ('game' in input && input.game) context.game = input.game
      if (input.action === 'reauth') context.game = accountGame(input.target)
      return context
    },
    invoke: (input, store, signal, login) => login.run(input, store, signal),
  },
}
