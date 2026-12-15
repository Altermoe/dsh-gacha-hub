import items from '../../assets/banners/items.json' with { type: 'json' }
import type { DrawRecord } from '../archive.js'
import type { Game } from '../preferences.js'
import drawItemNames from './draw-item-names.json' with { type: 'json' }
import starRailItemNames from './star-rail-item-names.json' with { type: 'json' }

type Names = { zh: string; en: string }
export const fiveStarItems: Record<Game, Readonly<Record<string, Names>>> = items

function nameLookup(game: Game, names: Record<string, string>) {
  const exact = new Map(Object.entries(names))
  // The item dictionary used by the icons can lag behind a new banner.
  for (const [id, { zh, en }] of Object.entries(fiveStarItems[game])) {
    exact.set(zh, id)
    exact.set(en, id)
  }
  const lowercase = new Map([...exact].map(([name, itemId]) => [name.toLowerCase(), itemId]))
  return { exact, lowercase, ids: new Set(exact.values()) }
}

const drawItemNamesByGame = {
  genshin: nameLookup('genshin', drawItemNames),
  'star-rail': nameLookup('star-rail', starRailItemNames),
}

export function itemIdByName(game: Game, name?: string): string | undefined {
  const trimmed = name?.trim()
  if (!trimmed) return undefined
  const names = drawItemNamesByGame[game]
  return names.exact.get(trimmed) ?? names.lowercase.get(trimmed.toLowerCase())
}

// A missing UIGF rank is distinct from a known lower-rarity item. Only an
// unrecognized item could be a missing five-star in a guarantee sequence.
export function knownItemId(game: Game, { itemId, name }: DrawRecord): string | undefined {
  const id = itemId.trim() || itemIdByName(game, name)
  return id && drawItemNamesByGame[game].ids.has(id) ? id : undefined
}

export function fiveStarId(game: Game, draw: DrawRecord): string | undefined {
  const id = knownItemId(game, draw)
  return id && fiveStarNames(game, id) ? id : undefined
}

export function fiveStarNames(game: Game, itemId: string): Names | undefined {
  const index = fiveStarItems[game]
  return Object.hasOwn(index, itemId) ? index[itemId] : undefined
}
