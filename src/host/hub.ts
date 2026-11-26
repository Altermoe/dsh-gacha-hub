import { z } from 'zod'
import { accountId, compareDraws } from '../archive.js'
import { GachaError, type ErrorCode, type HubEndpoints } from '../bridge.js'
import type { ArchiveStore } from './archive-store.js'
import type { HistoryReader } from './history.js'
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
const handlers = {
  archive: {
    schema: z.null(),
    run: (_input, store) => store.list(),
  },
  sync: {
    schema: z.object({ game: gameSchema, link: z.string(), player: profileNameSchema }),
    async run({ game, link, player }, store, signal, readHistory) {
      const history = await readHistory(game, link, signal).catch((error: unknown) => {
        if (error instanceof GachaError) throw error
        signal.throwIfAborted()
        throw new GachaError('sync-failed')
      })
      return store.merge(game, history, player, signal, new Date().toISOString())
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
    schema: z.object({ id: accountIdSchema, alias: profileNameSchema, player: profileNameSchema }),
    run: (input, store, signal) => store.edit(input, signal),
  },
} satisfies {
  [K in keyof HubEndpoints]: {
    schema: z.ZodType<HubEndpoints[K]['input']>
    run: (
      input: HubEndpoints[K]['input'],
      store: ArchiveStore,
      signal: AbortSignal,
      readHistory: HistoryReader,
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
  readHistory: HistoryReader,
) {
  const schema = handlers[endpoint].schema as z.ZodType<HubEndpoints[K]['input']>
  const parsed = schema.safeParse(payload)
  if (!parsed.success) throw new GachaError('invalid-request')
  const run = handlers[endpoint].run as (
    input: HubEndpoints[K]['input'],
    store: ArchiveStore,
    signal: AbortSignal,
    read: HistoryReader,
  ) => unknown
  return run(parsed.data, store, signal, readHistory)
}

export function createHubHandler(
  archive: Promise<ArchiveStore>,
  readHistory: HistoryReader,
  lifetime: AbortSignal,
): Handler {
  return async (endpoint, payload, transport, peer) => {
    if (peer.principal.kind !== 'owner') return failure('unavailable')
    if (!Object.hasOwn(handlers, endpoint)) return failure('invalid-request')
    const signal = AbortSignal.any([transport, lifetime])
    try {
      signal.throwIfAborted()
      const store = await archive
      signal.throwIfAborted()
      const value = await dispatch(
        endpoint as keyof HubEndpoints,
        payload,
        store,
        signal,
        readHistory,
      )
      return { ok: true, value }
    } catch (error) {
      if (signal.aborted) return failure('unavailable')
      return failure(error instanceof GachaError ? error.code : 'storage')
    }
  }
}
