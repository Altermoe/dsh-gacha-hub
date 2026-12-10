import type { Game } from '../preferences.js'
import drawItemNames from './draw-item-names.json' with { type: 'json' }
import drawItemWeaponTypes from './draw-item-weapon-types.json' with { type: 'json' }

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

// Keys are item IDs as stored by each game. Values are image sources for the client.
export const drawItemIcons: Readonly<Record<Game, ReadonlyMap<string, string>>> = {
  genshin: new Map(
    Object.entries(genshinImages).map(([path, src]) => [
      path.slice(path.lastIndexOf('/') + 1, -'.webp'.length),
      src,
    ]),
  ),
  'star-rail': new Map(),
}

// Fallbacks are keyed by Genshin weapon type and only used when no item-specific icon exists.
export const drawItemTypeIcons: ReadonlyMap<string, string> = new Map(
  Object.entries(genshinTypeImages).map(([path, src]) => [
    path.slice(path.lastIndexOf('/') + 1, -'.webp'.length),
    src,
  ]),
)

const drawItemNamesById = new Map(Object.entries(drawItemNames))
const drawItemNamesByIdLowercase = new Map(
  [...drawItemNamesById].map(([name, itemId]) => [name.toLowerCase(), itemId]),
)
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
  const fallbackId =
    drawItemNamesById.get(trimmed) ?? drawItemNamesByIdLowercase.get(trimmed.toLowerCase())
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
