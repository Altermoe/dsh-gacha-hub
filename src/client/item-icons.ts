import type { Game } from '../preferences.js'
import drawItemNames from './draw-item-names.json' with { type: 'json' }
import drawItemWeaponTypes from './draw-item-weapon-types.json' with { type: 'json' }
import starRailItemNames from './star-rail-item-names.json' with { type: 'json' }

// Plain Node SSR tests lack Vite's asset loader.
const genshinImages = import.meta.env
  ? import.meta.glob<string>('../../assets/draw-items/genshin/*.webp', {
      eager: true,
      import: 'default',
      query: '?inline',
    })
  : {}
const genshinTypeImages = import.meta.env
  ? import.meta.glob<string>('../../assets/draw-items/genshin/types/*.webp', {
      eager: true,
      import: 'default',
      query: '?inline',
    })
  : {}
const starRailImages = import.meta.env
  ? import.meta.glob<string>('../../assets/draw-items/star-rail/*.webp', {
      eager: true,
      import: 'default',
      query: '?inline',
    })
  : {}

function iconSources(images: Record<string, string>) {
  return new Map(
    Object.entries(images).map(([path, src]) => [
      path.slice(path.lastIndexOf('/') + 1, -'.webp'.length),
      src,
    ]),
  )
}

// Keys are item IDs as stored by each game. Values are image sources for the client.
export const drawItemIcons: Readonly<Record<Game, ReadonlyMap<string, string>>> = {
  genshin: iconSources(genshinImages),
  'star-rail': iconSources(starRailImages),
}

// Fallbacks are keyed by Genshin weapon type and only used when no item-specific icon exists.
export const drawItemTypeIcons: ReadonlyMap<string, string> = iconSources(genshinTypeImages)

function nameLookup(names: Record<string, string>) {
  const exact = new Map(Object.entries(names))
  const lowercase = new Map([...exact].map(([name, itemId]) => [name.toLowerCase(), itemId]))
  return { exact, lowercase }
}

const drawItemNamesByGame = {
  genshin: nameLookup(drawItemNames),
  'star-rail': nameLookup(starRailItemNames),
} as const

const drawItemWeaponTypesByName = new Map(Object.entries(drawItemWeaponTypes))
const weaponTypeByIdPrefix: Readonly<Record<string, string>> = {
  '11': 'sword',
  '12': 'claymore',
  '13': 'polearm',
  '14': 'catalyst',
  '15': 'bow',
}

/**
 * Resolve the icon for a draw. Records imported from some clients omit `item_id`, so
 * fall back to the localized item name before leaving the slot empty.
 */
export function findDrawItemIcon(
  game: Game,
  itemId: string,
  name?: string | undefined,
): string | undefined {
  const icons = drawItemIcons[game]
  const direct = icons.get(itemId)
  if (direct !== undefined) return direct

  const trimmed = name?.trim()
  if (!trimmed) return undefined
  const names = drawItemNamesByGame[game]
  const fallbackId = names.exact.get(trimmed) ?? names.lowercase.get(trimmed.toLowerCase())
  return fallbackId === undefined ? undefined : icons.get(fallbackId)
}

/** Infer the weapon type from an item ID prefix or a localized weapon name. */
export function drawItemWeaponType(itemId: string, name?: string): string | undefined {
  if (itemId.length === 5) {
    const byId = weaponTypeByIdPrefix[itemId.slice(0, 2)]
    if (byId !== undefined) return byId
  }

  const trimmed = name?.trim()
  if (!trimmed) return undefined
  return (
    drawItemWeaponTypesByName.get(trimmed) ?? drawItemWeaponTypesByName.get(trimmed.toLowerCase())
  )
}

/** Return the indexed weapon-type fallback for a draw without a specific icon. */
export function findDrawItemTypeIcon(
  game: Game,
  itemId: string,
  name?: string,
): string | undefined {
  if (game !== 'genshin') return undefined
  const weaponType = drawItemWeaponType(itemId, name)
  return weaponType === undefined ? undefined : drawItemTypeIcons.get(weaponType)
}

export interface ResolvedDrawItemIcon {
  src: string
  fallback: boolean
}

/** Prefer the item-specific icon and only then the indexed type fallback. */
export function resolveDrawItemIcon(
  game: Game,
  itemId: string,
  name?: string,
): ResolvedDrawItemIcon | undefined {
  const icon = findDrawItemIcon(game, itemId, name)
  if (icon !== undefined) return { src: icon, fallback: false }
  const fallback = findDrawItemTypeIcon(game, itemId, name)
  return fallback === undefined ? undefined : { src: fallback, fallback: true }
}
