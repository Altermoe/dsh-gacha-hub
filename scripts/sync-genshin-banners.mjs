import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { format } from 'oxfmt'

const revision = process.argv[2] ?? 'main'
const response = await fetch(
  `https://raw.githubusercontent.com/DGP-Studio/Snap.Metadata/${revision}/Genshin/CHS/GachaEvent.json`,
  { signal: AbortSignal.timeout(30_000) },
)
if (!response.ok) throw new Error(`Snap.Metadata returned HTTP ${response.status}`)

// The two weapon banners in 1.3 do not follow the three character banner windows.
const periods = new Map()
for (const { Type, Version, From, To, UpOrangeList } of await response.json()) {
  if (![301, 400, 302].includes(Type)) continue
  assert.match(Version, /^\d+\.\d+$/)
  assert.match(From, /^\d{4}-\d{2}-\d{2}T(06|18):00:00\+08:00$/)
  assert.match(To, /^\d{4}-\d{2}-\d{2}T(05|14|15|17):59:(00|59)\+08:00$/)
  assert(Date.parse(From) < Date.parse(To))
  assert.equal(UpOrangeList.length, Type === 302 ? 2 : 1)
  assert(UpOrangeList.every((id) => Number.isSafeInteger(id) && id > 0))

  // Maintenance starts globally, while mid-version rotations use server time.
  // The extended 2.6 banners ended globally immediately before 2.7 maintenance.
  const start = From.includes('T06:') ? From : From.slice(0, 19)
  const end = To === '2022-05-31T05:59:59+08:00' ? To : To.slice(0, 16) + ':59'
  const key = `${start}/${end}`
  const period = periods.get(key) ?? { version: Version, start, end, pools: {} }
  assert.equal(period.version, Version, `Conflicting Genshin versions at ${key}`)
  assert(!period.pools[Type], `Duplicate Genshin banner ${Type} at ${From}`)
  period.pools[Type] = UpOrangeList.map(String)
  periods.set(key, period)
}

const schedule = [...periods.values()].sort(
  (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
)
// The initial 1.0–7.2 snapshot includes 109 primary, 83 secondary and 108 weapon banners.
const history = schedule.filter(({ end }) => end <= '2026-12-15T14:59:59')
assert.equal(history.flatMap(({ pools }) => Object.keys(pools)).length, 300)

// Official 7.3 Phase I notice, pending inclusion in Snap.Metadata. See genshin.md.
if (schedule.at(-1).end === '2026-12-15T14:59:59') {
  schedule.push({
    version: '7.3',
    start: '2026-12-16T06:00:00+08:00',
    end: '2027-01-05T17:59:59',
    pools: { 301: ['10000149'], 302: ['15517', '12517'], 400: ['10000147'] },
  })
}

const { code, errors } = await format('genshin.json', JSON.stringify(schedule, null, 2))
assert.deepEqual(errors, [])
const directory = new URL('../assets/banners/', import.meta.url)
await mkdir(directory, { recursive: true })
await writeFile(new URL('genshin.json', directory), code)
console.log(`Wrote ${schedule.length} Genshin banner periods`)
