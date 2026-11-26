import {
  accountId,
  compareDraws,
  type Account,
  type AccountEdit,
  type AccountHistory,
  type AccountId,
} from '../archive.js'
import { GachaError } from '../bridge.js'
import type { Game } from '../preferences.js'
import { accountSchema } from './records.js'

export const archiveDomain = {
  name: 'gacha_hub',
  version: 1,
  layout: 'per-record',
  tables: { accounts: { valueSchema: accountSchema } },
} as const

// StorageDomain KV operations used by the standalone Host bundle.
export interface AccountTable {
  entries(): Iterable<[AccountId, Account]>
  get(key: AccountId): Account | undefined
  put(key: AccountId, account: Account): Promise<void>
}

export function createArchiveStore(table: AccountTable) {
  let pending = Promise.resolve()

  function write<T>(signal: AbortSignal, operation: () => Promise<T>): Promise<T> {
    const result = pending.then(() => {
      signal.throwIfAborted()
      return operation()
    })
    pending = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  return {
    list: () => Array.from(table.entries(), ([, account]) => account),
    get: (id: AccountId) => table.get(id),
    merge(
      game: Game,
      incoming: AccountHistory,
      player: string,
      signal: AbortSignal,
      lastSync?: string,
    ) {
      return write(signal, async () => {
        const id = accountId(game, incoming.uid)
        const existing = table.get(id)
        const { fresh, added, duplicates } = compareDraws(existing?.records ?? [], incoming.records)
        if (existing && !added && !lastSync) return { account: existing, added, duplicates }

        const lang = existing?.records.length ? existing.lang : incoming.lang
        const account: Account = {
          id,
          game,
          uid: incoming.uid,
          player: existing?.player ?? player,
          alias: existing?.alias ?? '',
          timezone: existing?.timezone ?? incoming.timezone,
          lang: added && lang !== incoming.lang ? undefined : lang,
          lastSync: lastSync ?? existing?.lastSync,
          records: [...(existing?.records ?? []), ...fresh],
        }
        await table.put(id, account)
        return { account, added, duplicates }
      })
    },
    edit(changes: AccountEdit, signal: AbortSignal) {
      return write(signal, async () => {
        const existing = table.get(changes.id)
        if (!existing) throw new GachaError('invalid-request')
        const account = { ...existing, ...changes }
        await table.put(account.id, account)
        return account
      })
    },
  }
}

export type ArchiveStore = ReturnType<typeof createArchiveStore>
