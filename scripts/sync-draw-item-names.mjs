import { readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// UIGF publishes the same item dictionary in every language it supports. Names are
// shared by all games, so filter the dictionary down to the items this repository
// actually bundles an icon for.
const languages = ['chs', 'cht', 'de', 'en', 'es', 'fr', 'id', 'pt', 'ru', 'th', 'vi']
const iconDirectory = fileURLToPath(new URL('../assets/draw-items/genshin/', import.meta.url))
const output = fileURLToPath(new URL('../src/client/draw-item-names.json', import.meta.url))

const iconIds = new Set(
  (await readdir(iconDirectory))
    .filter((file) => file.endsWith('.webp'))
    .map((file) => file.slice(0, -'.webp'.length)),
)

const names = new Map()
const localizedIds = new Set()
for (const language of languages) {
  const response = await fetch(`https://api.uigf.org/dict/genshin/${language}.json`)
  if (!response.ok) {
    throw new Error(`UIGF dictionary ${language} returned HTTP ${response.status}`)
  }
  const dictionary = await response.json()
  for (const [name, id] of Object.entries(dictionary)) {
    const itemId = String(id)
    if (!iconIds.has(itemId)) continue
    const previous = names.get(name)
    if (previous !== undefined && previous !== itemId) {
      throw new Error(`Name ${JSON.stringify(name)} maps to both ${previous} and ${itemId}`)
    }
    names.set(name, itemId)
    localizedIds.add(itemId)
  }
}

// Traveler, trial mannequin and other non-gacha icons have no UIGF item name.
const unnamed = [...iconIds].filter((id) => !localizedIds.has(id))
if (unnamed.length > 0) {
  console.warn(`Icons without a UIGF item name: ${unnamed.join(', ')}`)
}

// Sort by code unit so regenerating the file on another locale is stable.
const sorted = Object.fromEntries(
  [...names].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
)
await writeFile(output, `${JSON.stringify(sorted, null, 2)}\n`)
console.log(`Wrote ${Object.keys(sorted).length} names for ${iconIds.size} icons to ${output}`)
