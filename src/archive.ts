import type { Game } from './preferences.js'

export type AccountId = `${Game}_${string}`
export type PlayerId = string | null

export interface UserProfile {
  id: string
  name: string
}

export interface DrawRecord {
  id: string
  pool: string
  itemId: string
  time: string
  gachaId?: string | undefined
  name?: string | undefined
  itemType?: string | undefined
  rank?: string | undefined
  count?: string | undefined
}

export interface AccountHistory {
  uid: string
  timezone: number
  lang?: string | undefined
  records: readonly DrawRecord[]
}

export interface Account extends AccountHistory {
  id: AccountId
  game: Game
  /** Local user ID, or null when unassigned. The empty string identifies the built-in user. */
  player: PlayerId
  alias: string
  lastSync?: string | undefined
  /** Newest record returned by each online pool query, including overlapping banners. */
  historyHeads?: Record<string, string> | undefined
}

export type AccountEdit = Pick<Account, 'id' | 'alias'> & { player?: PlayerId | undefined }

export const defaultPlayer = ''
export const profileNameLimit = 32

export function accountId(game: Game, uid: string): AccountId {
  return `${game}_${uid}`
}

export const poolTypes = {
  genshin: ['100', '200', '301', '302', '400', '500'],
  'star-rail': ['1', '2', '11', '12', '21', '22'],
} as const

export function poolGroup(game: Game, pool: string): string {
  return game === 'genshin' && pool === '400' ? '301' : pool
}

export function compareDraws(saved: readonly DrawRecord[], incoming: readonly DrawRecord[]) {
  const ids = new Set(saved.map(({ id }) => id))
  const fresh = incoming.filter(({ id }) => {
    if (ids.has(id)) return false
    ids.add(id)
    return true
  })
  return { fresh, added: fresh.length, duplicates: incoming.length - fresh.length }
}
