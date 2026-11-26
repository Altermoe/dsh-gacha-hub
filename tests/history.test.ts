import assert from 'node:assert/strict'
import test from 'node:test'
import { readHistoryLink } from '../src/host/history-source.js'
import { createHistoryReader } from '../src/host/history.js'
import { createMihoyoService } from '../src/host/mihoyo.js'

const key = 'fixture+/%='
const params = new URLSearchParams({ authkey: key, auth_appid: 'webview_gacha', lang: 'zh-cn' })
const genshin = `https://webstatic.mihoyo.com/hk4e/event/e20190909gacha-v3/index.html?${params}&region=cn_gf01#/log`
const rail = `https://api-os-takumi.mihoyo.com/common/gacha_record/api/getGachaLog?${params}&game_biz=hkrpg_global&gacha_type=1&end_id=999&test=ignored`
const uid = '102350006'
const record = (id: string, pool: string) => ({
  uid,
  id,
  gacha_type: pool,
  item_id: '1001',
  name: 'Fixture item',
  rank_type: '5',
  time: '2024-09-01 02:30:00',
  count: '1',
})
const reply = (list: unknown[], extra = {}) =>
  Response.json({ retcode: 0, data: { list, ...extra } })
const noDelay = async () => {}

test('accepts game history URLs and validates game and HTTPS source before fetching', () => {
  assert.equal(readHistoryLink('genshin', genshin).authkey, key)
  assert.equal(readHistoryLink('star-rail', rail).market, 'global')
  assert.throws(() => readHistoryLink('genshin', rail), { code: 'wrong-game' })
  for (const invalid of [
    genshin.replace('https:', 'http:'),
    genshin.replace('webstatic.mihoyo.com', 'webstatic.mihoyo.com.example.test'),
    genshin.replace('webstatic.mihoyo.com', 'owner@webstatic.mihoyo.com'),
    genshin.replace('/index.html', '/unexpected'),
    genshin.replace('authkey=', 'other='),
    genshin.replace('#/log', '&authkey=other#/log'),
    genshin.replace('webview_gacha', 'other'),
  ])
    assert.throws(() => readHistoryLink('genshin', invalid), { code: 'invalid-link' })
})

test('Genshin uses the canonical history service, follows cursor pages and keeps 19-digit IDs', async () => {
  const requests: URL[] = []
  const ids = Array.from({ length: 21 }, (_, index) => String(9100000000000000042n - BigInt(index)))
  const read = createHistoryReader(
    createMihoyoService({
      async fetch(input, init) {
        const request = new Request(input, init)
        assert.equal(request.headers.get('cookie'), null)
        assert.equal(request.redirect, 'error')
        assert.equal(request.cache, 'no-store')
        const url = new URL(request.url)
        requests.push(url)
        const pool = url.searchParams.get('gacha_type')
        const cursor = url.searchParams.get('end_id')
        if (pool !== '301') return reply([])
        return reply(
          (cursor === '0' ? ids.slice(0, 20) : ids.slice(20)).map((id) => record(id, '400')),
        )
      },
    }),
    noDelay,
  )

  const history = await read('genshin', genshin, new AbortController().signal)
  assert.equal(history.uid, uid)
  assert.equal(history.timezone, 8)
  assert.deepEqual(
    history.records.map(({ id }) => id),
    ids,
  )
  assert.equal(history.records[0]?.time, '2024-08-31T18:30:00.000Z')
  assert.equal(history.records[0]?.pool, '400')
  assert.equal(requests[1]?.searchParams.get('end_id'), ids[19])
  assert.equal(requests[1]?.searchParams.get('page'), '2')
  assert.deepEqual(
    requests.map(({ searchParams }) => searchParams.get('gacha_type')),
    ['301', '301', '302', '500', '200', '100'],
  )
  for (const { origin, pathname, searchParams } of requests) {
    assert.equal(origin, 'https://public-operation-hk4e.mihoyo.com')
    assert.equal(pathname, '/gacha_info/api/getGachaLog')
    assert.equal(searchParams.get('authkey'), key)
  }
})

test('Star Rail uses separate collaboration endpoints and derives UID and time zone from replies', async () => {
  const requests: URL[] = []
  const read = createHistoryReader(
    createMihoyoService({
      async fetch(input, init) {
        const url = new URL(new Request(input, init).url)
        requests.push(url)
        return url.searchParams.get('gacha_type') === '21'
          ? reply([{ ...record('9100000000000000001', '21'), gacha_id: '2001' }], {
              region_time_zone: '-5',
            })
          : reply([])
      },
    }),
    noDelay,
  )

  const history = await read('star-rail', rail, new AbortController().signal)
  assert.equal(history.uid, uid)
  assert.equal(history.timezone, -5)
  assert.equal(history.records[0]?.gachaId, '2001')
  assert.equal(history.records[0]?.time, '2024-09-01T07:30:00.000Z')
  for (const { hostname, pathname, searchParams } of requests) {
    assert.equal(hostname, 'public-operation-hkrpg-sg.hoyoverse.com')
    const pool = searchParams.get('gacha_type')
    assert.equal(
      pathname,
      `/common/hkrpg_gacha_record/api/get${pool === '21' || pool === '22' ? 'Ld' : ''}GachaLog`,
    )
    assert.equal(searchParams.get('game_biz'), 'hkrpg_global')
    assert.equal(searchParams.get('end_id'), '0')
    assert.equal(searchParams.has('test'), false)
  }
  assert.deepEqual(
    requests.map(({ searchParams }) => searchParams.get('gacha_type')),
    ['11', '12', '21', '22', '1', '2'],
  )
})

test('uses only an upstream UID for an empty account', async () => {
  const signal = new AbortController().signal
  const claimed = `${genshin.replace('#/log', '')}&uid=${uid}`
  const withoutUid = createHistoryReader({ getHistoryPage: async () => ({ list: [] }) }, noDelay)
  await assert.rejects(withoutUid('genshin', claimed, signal), { code: 'no-account' })
  const withUid = createHistoryReader({ getHistoryPage: async () => ({ list: [], uid }) }, noDelay)
  assert.deepEqual(await withUid('genshin', claimed, signal), {
    uid,
    timezone: 8,
    lang: 'zh-cn',
    records: [],
  })
})

test('rejects expiry, rate limits, changed UIDs, stuck cursors and transport failures', async () => {
  const full = Array.from({ length: 20 }, (_, index) => record(String(42 - index), '301'))
  const cases: { fetch: typeof fetch; code: string }[] = [
    { fetch: async () => Response.json({ retcode: -101, message: key }), code: 'expired-link' },
    { fetch: async () => Response.json({ retcode: -110, message: key }), code: 'rate-limit' },
    { fetch: async () => reply(full), code: 'sync-failed' },
    {
      fetch: async (input, init) => {
        const url = new URL(new Request(input, init).url)
        return url.searchParams.get('end_id') === '0'
          ? reply(full)
          : reply([{ ...record('21', '301'), uid: '102350007' }])
      },
      code: 'sync-failed',
    },
    {
      fetch: async () => {
        throw new Error(key)
      },
      code: 'sync-failed',
    },
  ]
  for (const { fetch, code } of cases) {
    const read = createHistoryReader(createMihoyoService({ fetch }), noDelay)
    await assert.rejects(read('genshin', genshin, new AbortController().signal), {
      code,
      message: code,
    })
  }
})
