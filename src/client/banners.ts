import genshin from '../../assets/banners/genshin.json' with { type: 'json' }
import starRail from '../../assets/banners/star-rail.json' with { type: 'json' }
import { poolGroup, type Account } from '../archive.js'
import type { Game } from '../preferences.js'
import type { Draw } from './view.js'

interface Period {
  version: string
  start: string
  end: string
  imageUrl?: string
  pools: Readonly<Partial<Record<string, readonly string[]>>>
  gachaIds?: Readonly<Partial<Record<string, string>>>
}

export interface BannerPeriod extends Period {
  id: string
}

export interface Banner {
  period: BannerPeriod
  featured: readonly string[]
}

export function periodFeatured(period: BannerPeriod, game: Game, pool: string) {
  return Object.entries(period.pools).flatMap(([code, items]) =>
    poolGroup(game, code) === pool ? (items ?? []) : [],
  )
}

// UIGF's offset describes the imported timestamps. Server-local rotations
// still follow the game's region even when an exporter changed that offset.
function serverOffset({ uid, timezone }: Account): number {
  if (/^6\d{8}$/.test(uid)) return -5
  if (/^7\d{8}$/.test(uid)) return 1
  if (/^(?:[123589]|18)\d{8}$/.test(uid)) return 8
  return timezone
}

function boundary(timestamp: string) {
  const local = timestamp.length === 19
  const ms = Date.parse(local ? timestamp + 'Z' : timestamp)
  return (offset: number) => (local ? ms - offset * 3_600_000 : ms)
}

function indexPeriods(periods: readonly Period[]) {
  return periods.map((period) => ({
    period: { ...period, id: `${period.start}/${period.end}` },
    opens: boundary(period.start),
    closes: boundary(period.end),
  }))
}

const schedules = { genshin: indexPeriods(genshin), 'star-rail': indexPeriods(starRail) }
const eventPools: Record<Game, readonly string[]> = {
  genshin: ['301', '400', '302'],
  'star-rail': ['11', '12', '21', '22'],
}

export function isEventPool(game: Game, pool: string) {
  return eventPools[game].includes(pool)
}

export function matchBanner({ account, pool, time, gachaId }: Draw): Banner | undefined {
  if (!isEventPool(account.game, pool)) return
  const at = Date.parse(time)
  if (!Number.isFinite(at)) return
  const offset = serverOffset(account)
  let match: Banner | undefined
  for (const { period, opens, closes } of schedules[account.game]) {
    const items = period.pools[pool]
    if (!items || at < opens(offset) || at > closes(offset)) continue
    let featured = items
    if (period.gachaIds) {
      if (gachaId) {
        const target = period.gachaIds[gachaId]
        if (!target || !items.includes(target)) continue
        featured = [target]
      } else if (items.length > 1) {
        // A character featured on another concurrent Warp may be an off-banner drop here.
        return
      }
    }
    if (match) return
    match = { period, featured }
  }
  return match
}
