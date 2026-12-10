import type { Game } from '../preferences.js'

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
