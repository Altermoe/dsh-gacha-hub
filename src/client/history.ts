import { poolGroup } from '../archive.js'
import type { Game } from '../preferences.js'
import { fiveStarNames } from './items.js'
import { compareNewestDraws, type Draw } from './view.js'

export const missingRank = 'missing'
export type HistorySort = 'newest' | 'oldest' | 'rank-high' | 'rank-low'

export interface HistoryQuery {
  query: string
  pool: string | undefined
  rank: string | undefined
  sort: HistorySort
}

const compareNumbers = new Intl.Collator('en', { numeric: true }).compare

export function historyFilters(draws: readonly Draw[], game: Game) {
  const pools = new Set<string>()
  const ranks = new Set<string>()
  let hasMissingRank = false
  for (const { pool, rank } of draws) {
    pools.add(poolGroup(game, pool))
    if (rank === undefined) hasMissingRank = true
    else ranks.add(rank)
  }
  return {
    pools: [...pools].sort(compareNumbers),
    ranks: [...ranks].sort((left, right) => compareNumbers(right, left)),
    hasMissingRank,
  }
}

export function filterHistory(draws: readonly Draw[], game: Game, options: HistoryQuery): Draw[] {
  const query = options.query.trim().toLowerCase()
  const pool = options.pool === undefined ? undefined : poolGroup(game, options.pool)
  const { rank, sort } = options
  const filtered = draws.filter((record) => {
    if (pool !== undefined && poolGroup(game, record.pool) !== pool) return false
    if (rank !== undefined && (record.rank ?? missingRank) !== rank) return false
    if (!query) return true
    const names = fiveStarNames(game, record.itemId)
    return (
      names?.zh.toLowerCase().includes(query) ||
      names?.en.toLowerCase().includes(query) ||
      record.name?.toLowerCase().includes(query) ||
      record.itemId.toLowerCase().includes(query) ||
      record.id.includes(query)
    )
  })

  if (sort === 'newest') return filtered.sort(compareNewestDraws)
  if (sort === 'oldest') return filtered.sort((left, right) => compareNewestDraws(right, left))

  const direction = sort === 'rank-high' ? -1 : 1
  return filtered.sort((left, right) => {
    if (left.rank !== right.rank) {
      if (left.rank === undefined) return 1
      if (right.rank === undefined) return -1
      const byRank = direction * compareNumbers(left.rank, right.rank)
      if (byRank) return byRank
    }
    return compareNewestDraws(left, right)
  })
}

export function paginateHistory<T>(records: readonly T[], requestedPage: number, pageSize: number) {
  const pageCount = Math.max(1, Math.ceil(records.length / pageSize))
  const page = Math.min(Math.max(1, requestedPage), pageCount)
  const start = (page - 1) * pageSize
  return { items: records.slice(start, start + pageSize), page, pageCount }
}
