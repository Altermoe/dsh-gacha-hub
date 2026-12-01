import { randomUUID } from 'node:crypto'
import {
  accountId,
  compareDraws,
  defaultPlayer,
  profileNameLimit,
  type Account,
  type AccountEdit,
  type AccountHistory,
  type AccountId,
  type PlayerId,
  type UserProfile,
} from '../archive.js'
import { GachaError } from '../bridge.js'
import type { Game } from '../preferences.js'
import { accountSchema, userProfileSchema } from './records.js'

export const archiveDomain = {
  name: 'gacha_hub',
  version: 2,
  compatibleVersions: [1],
  layout: 'per-record',
  tables: { accounts: { valueSchema: accountSchema }, users: { valueSchema: userProfileSchema } },
} as const

// StorageDomain KV operations used by the standalone Host bundle.
interface Table<Key extends string, Value> {
  entries(): Iterable<[Key, Value]>
  get(key: Key): Value | undefined
  put(key: Key, value: Value): Promise<void>
  delete(key: Key): Promise<boolean>
}

export type AccountTable = Table<AccountId, Account>
export type UserTable = Table<string, UserProfile>

function userKey(id: string): string {
  // The JSON backend uses keys as file names; legacy user IDs can be arbitrary Unicode.
  return Buffer.from(id, 'utf16le').toString('hex')
}

export function createArchiveStore(table: AccountTable, users?: UserTable) {
  let pending = Promise.resolve()
  const refreshLifetimes = new Map<AccountId, AbortController>()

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

  function listUsers(): UserProfile[] {
    const profiles = new Map<string, UserProfile>([
      [defaultPlayer, { id: defaultPlayer, name: '' }],
    ])
    for (const [, profile] of users?.entries() ?? []) profiles.set(profile.id, profile)
    for (const [, { player }] of table.entries()) {
      if (player !== null && !profiles.has(player) && player.length <= profileNameLimit) {
        profiles.set(player, { id: player, name: player })
      }
    }
    return [...profiles.values()]
  }

  async function retainLegacyUser(id: PlayerId) {
    if (!id || id.length > profileNameLimit || !users) return
    const key = userKey(id)
    if (!users.get(key)) await users.put(key, { id, name: id })
  }

  function validatePlayer(player: PlayerId, knownUser?: true) {
    if (player === null || player === defaultPlayer || users?.get(userKey(player))) return
    if (player.length <= profileNameLimit) {
      // Older clients could create a user by assigning a free-text name.
      if (!knownUser) return
      for (const [, account] of table.entries()) {
        if (account.player === player) return
      }
    }
    throw new GachaError('user-not-found')
  }

  return {
    list: () => Array.from(table.entries(), ([, account]) => account),
    listUsers,
    validatePlayer,
    get: (id: AccountId) => table.get(id),
    saveUser(id: string | undefined, name: string, signal: AbortSignal) {
      return write(signal, async () => {
        if (!users || id === defaultPlayer) throw new GachaError('invalid-request')
        const profiles = listUsers()
        if (id !== undefined && !profiles.some((profile) => profile.id === id)) {
          throw new GachaError('user-not-found')
        }
        if (profiles.some((profile) => profile.id !== id && profile.name === name)) {
          throw new GachaError('user-name-taken')
        }
        const profile = { id: id ?? randomUUID(), name }
        await users.put(userKey(profile.id), profile)
        return profile
      })
    },
    deleteUser(id: string, signal: AbortSignal) {
      return write(signal, async () => {
        if (!users || id === defaultPlayer) throw new GachaError('invalid-request')
        for (const [, account] of table.entries()) {
          if (account.player === id) throw new GachaError('user-in-use')
        }
        await users.delete(userKey(id))
        return null
      })
    },
    assignAccount(id: AccountId, player: PlayerId, signal: AbortSignal) {
      return write(signal, async () => {
        const existing = table.get(id)
        if (!existing) throw new GachaError('no-account')
        if (existing.player === player) return existing
        validatePlayer(player, true)
        await retainLegacyUser(existing.player)
        const account = { ...existing, player }
        await table.put(id, account)
        return account
      })
    },
    openRefresh(id: AccountId, signal: AbortSignal) {
      const account = table.get(id)
      if (!account) throw new GachaError('no-account')
      let lifetime = refreshLifetimes.get(id)
      if (!lifetime) refreshLifetimes.set(id, (lifetime = new AbortController()))
      return { account, signal: AbortSignal.any([signal, lifetime.signal]) }
    },
    merge(
      game: Game,
      incoming: AccountHistory,
      player: PlayerId,
      signal: AbortSignal,
      {
        historyHeads,
        knownUser,
      }: {
        historyHeads?: Record<string, string> | undefined
        knownUser?: true | undefined
      } = {},
    ) {
      return write(signal, async () => {
        const id = accountId(game, incoming.uid)
        const existing = table.get(id)
        const { fresh, added, duplicates } = compareDraws(existing?.records ?? [], incoming.records)
        if (existing && !added && !historyHeads) return { added, duplicates }
        if (!existing) validatePlayer(player, knownUser)

        const heads = { ...existing?.historyHeads }
        for (const [pool, id] of Object.entries(historyHeads ?? {})) {
          const previous = heads[pool]
          if (!previous || BigInt(id) > BigInt(previous)) heads[pool] = id
        }
        const lang = existing?.records.length ? existing.lang : incoming.lang
        const account: Account = {
          id,
          game,
          uid: incoming.uid,
          player: existing ? existing.player : player,
          alias: existing?.alias ?? '',
          timezone: existing?.timezone ?? incoming.timezone,
          lang: added && lang !== incoming.lang ? undefined : lang,
          lastSync: historyHeads ? new Date().toISOString() : existing?.lastSync,
          historyHeads: historyHeads ? heads : existing?.historyHeads,
          records: [...(existing?.records ?? []), ...fresh],
        }
        await table.put(id, account)
        return { added, duplicates }
      })
    },
    edit({ id, alias, player }: AccountEdit, signal: AbortSignal) {
      return write(signal, async () => {
        const existing = table.get(id)
        if (!existing) throw new GachaError('invalid-request')
        if (player !== undefined && player !== existing.player) {
          validatePlayer(player)
          await retainLegacyUser(existing.player)
        }
        const account = {
          ...existing,
          alias,
          player: player === undefined ? existing.player : player,
        }
        await table.put(id, account)
        return account
      })
    },
    delete(id: AccountId, signal: AbortSignal) {
      return write(signal, async () => {
        const existing = table.get(id)
        if (existing) await retainLegacyUser(existing.player)
        await table.delete(id)
        refreshLifetimes.get(id)?.abort(new GachaError('no-account'))
        refreshLifetimes.delete(id)
      })
    },
  }
}

export type ArchiveStore = ReturnType<typeof createArchiveStore>
