import type { Game } from '../preferences.js'
import drawItemNames from './draw-item-names.json' with { type: 'json' }

// Plain Node SSR tests lack Vite's asset loader.
const genshinImages = import.meta.env
  ? import.meta.glob<string>('../../assets/draw-items/genshin/*.webp', {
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

const drawItemNamesById = new Map(Object.entries(drawItemNames))
const drawItemNamesByIdLowercase = new Map(
  [...drawItemNamesById].map(([name, itemId]) => [name.toLowerCase(), itemId]),
)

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
