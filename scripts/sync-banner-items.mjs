import { writeFile } from 'node:fs/promises'
import { format } from 'oxfmt'

const output = new URL('../assets/banners/items.json', import.meta.url)

// Keep a bilingual five-star index independent of icon availability. Versioned
// requests also avoid stale responses from caches around a release.
async function readItems(host, version, language, kind) {
  const url = `https://${host}.yatta.moe/api/v2/${language}/${kind}?v=${version}`
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`)
  return (await response.json()).data.items
}

async function names(host, version, chinese, kinds, include) {
  const items = {}
  for (const kind of kinds) {
    const [zh, en] = await Promise.all(
      [chinese, 'en'].map((language) => readItems(host, version, language, kind)),
    )
    for (const [id, item] of Object.entries(zh)) {
      if (item.rank !== 5 || !include(id)) continue
      if (!item.name || !en[id]?.name || en[id].rank !== 5) {
        throw new Error(`Missing or inconsistent five-star item ${host}/${id}`)
      }
      items[id] = {
        zh: item.name.replaceAll(/<\/?unbreak>/g, ''),
        en: en[id].name.replaceAll(/<\/?unbreak>/g, ''),
      }
    }
  }
  return items
}

const data = {
  // Exclude skins, Travelers, Manekins, Aloy and the quest sword.
  genshin: await names(
    'gi',
    '7.3',
    'chs',
    ['avatar', 'weapon'],
    (id) =>
      /^(10000\d{3}|1[1-5]5\d{2})$/.test(id) &&
      !['10000062', '10000117', '10000118', '11521'].includes(id),
  ),
  // Exclude Trailblazer forms and Herta's Store Light Cones.
  'star-rail': await names('sr', '4.7', 'cn', ['avatar', 'equipment'], (id) =>
    /^(1\d{3}|23\d{3})$/.test(id),
  ),
}
const result = await format(output.pathname, JSON.stringify(data))
if (result.errors.length) throw new Error(result.errors[0].message)
await writeFile(output, result.code)
