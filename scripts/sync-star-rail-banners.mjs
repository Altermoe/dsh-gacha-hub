import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { format } from 'oxfmt'
import catalog from '../assets/banners/items.json' with { type: 'json' }

// Raise only after checking the new version's official notices (including long-term Warps).
const through = '2026-12-22T15:00:00'
const wiki = 'https://wiki.biligame.com/sr/'
const items = catalog['star-rail']

async function read(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`)
  return url.startsWith(wiki) ? response.text() : response.json()
}

const [history, versions, station] = await Promise.all([
  read(wiki + '历史跃迁'),
  read(wiki + '版本新增内容'),
  read('https://starrailstation.com/api/v1/warp_config'),
])

const releaseDates = new Map()
for (const [, version, date] of versions.matchAll(
  /<th[^>]*>(\d+\.\d+)\s*<\/th>\s*<td>(\d{4}\/\d{2}\/\d{2})/g,
)) {
  releaseDates.set(version, date.replaceAll('/', '-'))
}

function timestamp(value, version) {
  // The exact end of maintenance varies. Use its beginning to include early openings.
  if (value === '正式开服后' || value === `${version}版本更新后`) {
    assert(releaseDates.has(version), `No release date for ${version}`)
    return `${releaseDates.get(version)}T06:00:00+08:00`
  }
  if (value === '长期') return through
  assert.match(value, /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/)
  const time = value.replaceAll('/', '-').replace(' ', 'T')
  if (time.endsWith('T03:59')) return time + ':59+08:00'
  return time + (time.endsWith(':59') ? ':59' : ':00')
}

const poolByPrefix = { 2: '11', 3: '12', 5: '21', 6: '22' }
const banners = Object.entries(station.config.banners).filter(([, banner]) => banner.is_exclusive)
const matched = new Set()
const periods = new Map()
for (const [table] of history.matchAll(/<table class="wikitable sr-gacha-box".*?<\/table>/gs)) {
  const [range, phase, featured] = [...table.matchAll(/<td>(.*?)<\/td>/gs)].map((m) => m[1].trim())
  const version = phase.match(/^\d+\.\d+/)?.[0]
  assert(version, `Invalid phase: ${phase}`)
  const [start, end] = range.split(' ~ ').map((value) => timestamp(value, version))
  if (start > through) continue
  assert(start < end && end <= through, `Unexpected dates: ${range}`)

  const key = `${start}/${end}`
  const period = periods.get(key) ?? { version, start, end, pools: {}, gachaIds: {} }
  assert.equal(period.version, version, `Conflicting Star Rail versions at ${key}`)
  periods.set(key, period)
  const names = [...featured.matchAll(/<img alt="([^"]+)"/g)]
  assert(names.length, `No featured items in ${phase}`)
  for (const [, alt] of names) {
    const name = alt.replaceAll('&amp;', '&')
    // Station's timestamps are approximate. Disambiguate reruns by date and use BWIKI's boundaries.
    const date = Date.parse(start.slice(0, 10))
    const candidates = banners.filter(
      ([, banner]) =>
        items[banner.rateup]?.zh === name &&
        Math.abs(banner.start_time * 1000 - date) < 2 * 86_400_000,
    )
    assert.equal(candidates.length, 1, `Expected one banner for ${name} in ${phase}`)
    const [[id, banner]] = candidates
    const pool = poolByPrefix[id[0]]
    assert(pool && !matched.has(id), `Unexpected banner ID ${id}`)
    matched.add(id)
    const itemId = String(banner.rateup)
    period.gachaIds[id] = itemId
    const poolItems = (period.pools[pool] ??= [])
    poolItems.push(itemId)
  }
}

const schedule = [...periods.values()].sort(
  (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
)
assert.equal(schedule[0].gachaIds['2003'], '1102')
assert.equal(schedule.at(-1).end, through)
for (const [id, banner] of banners) {
  if (banner.start_time * 1000 < Date.parse(through.slice(0, 19) + '+08:00')) {
    assert(matched.has(id), `Missing banner ${id}`)
  }
}

const { code, errors } = await format('star-rail.json', JSON.stringify(schedule))
assert.deepEqual(errors, [])
await writeFile(new URL('../assets/banners/star-rail.json', import.meta.url), code)
console.log(`Wrote ${schedule.length} periods for ${matched.size} Star Rail banners`)
