import type { Game } from '../preferences.js'

// Keys are item IDs as stored by each game. Values are image sources for the client.
export const drawItemIcons: Readonly<Record<Game, ReadonlyMap<string, string>>> = {
  genshin: new Map(),
  'star-rail': new Map(),
}
