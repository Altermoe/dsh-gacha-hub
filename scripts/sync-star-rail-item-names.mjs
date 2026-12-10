import { readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// UIGF publishes the same Star Rail item dictionary in every language it supports.
// Keep only the items this repository bundles an icon for; the extra Yatta entries
// (Trailblazer forms, unreleased and 1-2 star light cones) have no gacha names.
const languages = ['chs', 'cht', 'de', 'en', 'es', 'fr', 'id', 'pt', 'ru', 'th', 'vi']
const iconDirectory = fileURLToPath(new URL('../assets/draw-items/star-rail/', import.meta.url))
const output = fileURLToPath(new URL('../src/client/star-rail-item-names.json', import.meta.url))

const iconIds = new Set(
  (await readdir(iconDirectory))
    .filter((file) => file.endsWith('.webp'))
    .map((file) => file.slice(0, -'.webp'.length)),
)

const names = new Map()
const localizedIds = new Set()
for (const language of languages) {
  const response = await fetch(`https://api.uigf.org/dict/starrail/${language}.json`)
  if (!response.ok) {
    throw new Error(`UIGF Star Rail dictionary ${language} returned HTTP ${response.status}`)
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

const unnamed = [...iconIds].filter((id) => !localizedIds.has(id))
if (unnamed.length > 0) {
  console.warn(`Icons without a UIGF Star Rail name: ${unnamed.join(', ')}`)
}

// Sort by code unit so regenerating the file on another locale is stable.
const sorted = Object.fromEntries(
  [...names].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
)
await writeFile(output, `${JSON.stringify(sorted, null, 2)}\n`)
console.log(`Wrote ${Object.keys(sorted).length} names for ${localizedIds.size} Star Rail icons`)
