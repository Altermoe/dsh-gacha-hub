import { readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// UIGF publishes the same item dictionary in every language it supports. Names are
// shared by all games, so filter the dictionary down to the items this repository
// actually bundles an icon for, and derive weapon type fallbacks from the ID prefix.
const languages = ['chs', 'cht', 'de', 'en', 'es', 'fr', 'id', 'pt', 'ru', 'th', 'vi']
const iconDirectory = fileURLToPath(new URL('../assets/draw-items/genshin/', import.meta.url))
const namesOutput = fileURLToPath(new URL('../src/client/draw-item-names.json', import.meta.url))
const weaponTypesOutput = fileURLToPath(
  new URL('../src/client/draw-item-weapon-types.json', import.meta.url),
)
// Genshin weapon item IDs group by weapon type: 11xxx sword, 12xxx claymore,
// 13xxx polearm, 14xxx catalyst, 15xxx bow.
const weaponTypes = { 11: 'sword', 12: 'claymore', 13: 'polearm', 14: 'catalyst', 15: 'bow' }

const iconIds = new Set(
  (await readdir(iconDirectory))
    .filter((file) => file.endsWith('.webp'))
    .map((file) => file.slice(0, -'.webp'.length)),
)

const names = new Map()
const localizedIds = new Set()
const weaponNames = new Map()
for (const language of languages) {
  const response = await fetch(`https://api.uigf.org/dict/genshin/${language}.json`)
  if (!response.ok) {
    throw new Error(`UIGF dictionary ${language} returned HTTP ${response.status}`)
  }
  const dictionary = await response.json()
  for (const [name, id] of Object.entries(dictionary)) {
    const itemId = String(id)
    if (iconIds.has(itemId)) {
      const previous = names.get(name)
      if (previous !== undefined && previous !== itemId) {
        throw new Error(`Name ${JSON.stringify(name)} maps to both ${previous} and ${itemId}`)
      }
      names.set(name, itemId)
      localizedIds.add(itemId)
    }
    const weaponType = itemId.length === 5 ? weaponTypes[itemId.slice(0, 2)] : undefined
    if (weaponType !== undefined) {
      const previous = weaponNames.get(name)
      if (previous !== undefined && previous !== weaponType) {
        throw new Error(
          `Weapon name ${JSON.stringify(name)} maps to both ${previous} and ${weaponType}`,
        )
      }
      weaponNames.set(name, weaponType)
    }
  }
}

// Traveler, trial mannequin and other non-gacha icons have no UIGF item name.
const unnamed = [...iconIds].filter((id) => !localizedIds.has(id))
if (unnamed.length > 0) {
  console.warn(`Icons without a UIGF item name: ${unnamed.join(', ')}`)
}

// Sort by code unit so regenerating the files on another locale is stable.
const sortedNames = Object.fromEntries(
  [...names].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
)
const sortedWeaponNames = Object.fromEntries(
  [...weaponNames].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
)
await writeFile(namesOutput, `${JSON.stringify(sortedNames, null, 2)}\n`)
await writeFile(weaponTypesOutput, `${JSON.stringify(sortedWeaponNames, null, 2)}\n`)
console.log(
  `Wrote ${Object.keys(sortedNames).length} names for ${iconIds.size} icons to ${namesOutput}`,
)
console.log(`Wrote ${Object.keys(sortedWeaponNames).length} weapon names to ${weaponTypesOutput}`)
