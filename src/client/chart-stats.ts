import { poolGroup } from '../archive.js'
import { isEventPool, matchBanner, type Banner, type BannerPeriod } from './banners.js'
import { fiveStarId, knownItemId } from './items.js'
import { compareNewestDraws, type Draw } from './view.js'

type Outcome = 'won' | 'lost' | 'guaranteed' | 'uncertain' | 'unknown'

export interface EventResult {
  draw: Draw
  banner: Banner | undefined
  outcome: Outcome
  pulls: number | undefined
  partial: boolean
}

export interface PoolStats {
  pool: string
  count: number
  fiveStars: number
  results: EventResult[]
  won: number
  lost: number
  guaranteed: number
  uncertain: number
  unknown: number
}

interface Streak {
  pulls: number
  partial: boolean
  next: 'chance' | 'guaranteed' | 'unknown'
}

export function pityLimit(pool: string) {
  return ['302', '12', '22'].includes(pool) ? 80 : 90
}

function outcomeFor(draw: Draw, banner: Banner | undefined, next: Streak['next']): Outcome {
  if (!banner) return 'unknown'
  const { game } = draw.account
  const id = fiveStarId(game, draw)
  if (!id) return 'unknown'
  const character = game === 'genshin' ? id.length === 8 : id.length === 4
  const characterPool = ['301', '400', '11', '21'].includes(draw.pool)
  if (character !== characterPool) return 'unknown'
  if (!banner.featured.includes(id)) return 'lost'
  if (next === 'unknown') return 'uncertain'
  return next === 'guaranteed' ? 'guaranteed' : 'won'
}

export function lossRate({ won, lost }: PoolStats): number | undefined {
  return won + lost ? lost / (won + lost) : undefined
}

/** Keep the full pool's periods available even when a period has no losses. */
export function filterTimeline(
  results: readonly EventResult[],
  periodId: string,
  onlyLosses: boolean,
) {
  const periods = new Map<string, BannerPeriod>()
  for (const { banner } of results) {
    if (banner) periods.set(banner.period.id, banner.period)
  }
  const selected = periods.get(periodId)
  return {
    periods: [...periods.values()].sort((a, b) => b.id.localeCompare(a.id)),
    selected,
    results: results.filter(
      ({ banner, outcome }) =>
        (!selected || banner?.period.id === selected.id) && (!onlyLosses || outcome === 'lost'),
    ),
  }
}

/** Summarize one game's selected accounts without changing the archive or display order. */
export function summarizeGame(draws: readonly Draw[]) {
  const pools = new Map<string, PoolStats>()
  const streaks = new Map<string, Streak>()
  let fiveStars = 0
  let missingRank = 0
  for (const draw of draws.toSorted((a, b) => compareNewestDraws(b, a))) {
    const { game, id } = draw.account
    const pool = poolGroup(game, draw.pool)
    let row = pools.get(pool)
    if (!row) {
      row = {
        pool,
        count: 0,
        fiveStars: 0,
        results: [],
        won: 0,
        lost: 0,
        guaranteed: 0,
        uncertain: 0,
        unknown: 0,
      }
      pools.set(pool, row)
    }
    row.count++
    if (!draw.rank) missingRank++
    if (draw.rank === '5') {
      row.fiveStars++
      fiveStars++
    }

    if (!isEventPool(game, pool)) continue
    const key = `${id}:${pool}`
    // Treat the first recorded five-star as a chance. An explicit gap later
    // in the history breaks the inference until another outcome is known.
    let streak = streaks.get(key)
    if (!streak) {
      streak = { pulls: 0, partial: true, next: 'chance' }
      streaks.set(key, streak)
    }
    if (!draw.rank && !knownItemId(game, draw)) {
      streak.next = 'unknown'
      streak.partial = true
      streak.pulls = 0
      continue
    }
    streak.pulls++
    if (draw.rank !== '5') continue

    const banner = matchBanner(draw)
    const overLimit = streak.pulls > pityLimit(pool)
    const outcome = outcomeFor(draw, banner, overLimit ? 'unknown' : streak.next)
    // Consecutive losses imply a missing guarantee, so the interval cannot be recovered.
    const gap = overLimit || (streak.next === 'guaranteed' && outcome === 'lost')
    row[outcome]++
    row.results.push({
      draw,
      banner,
      outcome,
      pulls: gap ? undefined : streak.pulls,
      partial: streak.partial,
    })
    streak.next = outcome === 'lost' ? 'guaranteed' : outcome === 'unknown' ? 'unknown' : 'chance'
    streak.pulls = 0
    streak.partial = false
  }
  for (const row of pools.values()) row.results.reverse()
  return { fiveStars, missingRank, pools: [...pools.values()].sort((a, b) => b.count - a.count) }
}
