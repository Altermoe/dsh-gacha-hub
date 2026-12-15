import assert from 'node:assert/strict'
import test from 'node:test'
import genshin from '../assets/banners/genshin.json' with { type: 'json' }
import starRail from '../assets/banners/star-rail.json' with { type: 'json' }
import { accountId } from '../src/archive.js'
import { isEventPool, matchBanner } from '../src/client/banners.js'
import { fiveStarItems, itemIdByName } from '../src/client/items.js'
import type { Game } from '../src/preferences.js'

// An exporter can convert draws to UTC without changing the server's rotation time.
function lookup(game: Game, uid = '100000001') {
  const account = {
    id: accountId(game, uid),
    game,
    uid,
    timezone: 0,
    alias: '',
    player: '',
    records: [],
  }
  return (time: string, pool: string, gachaId?: string) =>
    matchBanner({ account, time, pool, gachaId, id: '1', itemId: '' })?.featured
}

test('every scheduled five-star has a bilingual name and belongs to an event pool', () => {
  assert.ok(genshin.length >= 112)
  for (const [game, schedule] of [
    ['genshin', genshin],
    ['star-rail', starRail],
  ] as const) {
    for (const [id, { zh, en }] of Object.entries(fiveStarItems[game])) {
      assert.equal(itemIdByName(game, zh), id)
      assert.equal(itemIdByName(game, en), id)
    }
    for (const { version, start, end, pools } of schedule) {
      assert.match(version, /^\d+\.\d+$/, start)
      assert.ok(Date.parse(start) < Date.parse(end), start)
      for (const [pool, ids] of Object.entries(pools)) {
        assert.ok(isEventPool(game, pool), pool)
        assert.ok(ids.length > 0 && ids.length === new Set(ids).size, start)
        if (game === 'genshin') {
          assert.equal(ids.length, pool === '302' ? 2 : 1, start)
          for (const id of ids) assert.match(id, pool === '302' ? /^1[1-5]5\d{2}$/ : /^10000\d{3}$/)
        }
        for (const id of ids) assert.ok(Object.hasOwn(fiveStarItems[game], id), id)
      }
    }
  }
})

test('split schedules and long-running collaborations retain their opening version', () => {
  const split = genshin.filter(({ start }) => start.startsWith('2021-02-03'))
  assert.deepEqual(
    split.map(({ version }) => version),
    ['1.3', '1.3'],
  )
  assert.equal(genshin.find(({ start }) => start.startsWith('2026-12-16'))?.version, '7.3')

  const versionFor = (id: string) =>
    starRail.find(({ gachaIds }) => Object.hasOwn(gachaIds, id))?.version
  assert.equal(versionFor('5001'), '3.4')
  assert.equal(versionFor('5004'), '4.4')
  assert.equal(versionFor('2142'), '4.7')
  assert.equal(versionFor('2146'), '4.7')
})

test('Star Rail banner IDs are unique and map exactly to the featured items in each pool', () => {
  const seen = new Set<string>()
  const prefixes: Record<string, string> = { 11: '2', 12: '3', 21: '5', 22: '6' }
  for (const { pools, gachaIds } of starRail) {
    const entries = Object.entries(gachaIds)
    assert.equal(entries.length, Object.values(pools).flat().length)
    for (const [pool, ids] of Object.entries(pools)) {
      const matches = entries.filter(([id]) => id[0] === prefixes[pool])
      assert.deepEqual(matches.map(([, item]) => item).sort(), ids.toSorted())
      for (const [id, item] of matches) {
        assert.ok(!seen.has(id), id)
        seen.add(id)
        assert.match(item, pool === '11' || pool === '21' ? /^1\d{3}$/ : /^23\d{3}$/)
      }
    }
  }
  assert.ok(seen.size >= 300)
})

test('Genshin 1.3 weapon changes follow a different schedule from the character wishes', () => {
  const find = lookup('genshin')
  assert.deepEqual(find('2021-02-18T00:00:00Z', '301'), ['10000042'])
  assert.deepEqual(find('2021-02-18T00:00:00Z', '302'), ['11505', '13505'])
  assert.deepEqual(find('2021-02-24T00:00:00Z', '301'), ['10000042'])
  assert.deepEqual(find('2021-02-24T00:00:00Z', '302'), ['12502', '13501'])
  assert.equal(find('2021-02-24T00:00:00Z', '400'), undefined)
})

test('Genshin distinguishes 301 and 400 at server-local and global rotations', () => {
  for (const [uid, before, after] of [
    ['800000001', '09:59:59', '10:00:00'],
    ['700000001', '16:59:59', '17:00:00'],
    ['600000001', '22:59:59', '23:00:00'],
  ] as const) {
    const find = lookup('genshin', uid)
    assert.deepEqual(find(`2022-01-25T${before}Z`, '301'), ['10000063'])
    assert.deepEqual(find(`2022-01-25T${before}Z`, '400'), ['10000026'])
    assert.deepEqual(find(`2022-01-25T${after}Z`, '301'), ['10000030'])
    assert.deepEqual(find(`2022-01-25T${after}Z`, '400'), ['10000037'])
    assert.deepEqual(find('2022-05-30T21:59:59Z', '301'), ['10000002'])
    assert.deepEqual(find('2022-05-30T22:00:00Z', '301'), ['10000060'])
  }
})

test('Star Rail distinguishes concurrent reruns, version-long Warps and collaborations', () => {
  const find = lookup('star-rail', '700000001')
  const change = '2026-12-02T11:00:00Z'
  assert.deepEqual(find('2026-12-02T10:59:59Z', '11', '2143'), ['1506'])
  assert.equal(find(change, '11', '2143'), undefined)
  assert.deepEqual(find(change, '11', '2142'), ['1511'])
  assert.deepEqual(find(change, '11', '2146'), ['1308'])
  assert.deepEqual(find(change, '12', '3146'), ['23024'])
  assert.deepEqual(find(change, '21', '5001'), ['1014'])
  assert.deepEqual(find(change, '21', '5004'), ['1509'])
  assert.deepEqual(find(change, '22', '6004'), ['23062'])
  assert.equal(find(change, '11', '3146'), undefined)
  assert.equal(find(change, '11'), undefined)
})

test('Star Rail leaves the global gap between 4.2 and 4.3 unmatched on American servers', () => {
  const find = lookup('star-rail', '600000001')
  assert.deepEqual(find('2026-05-31T19:59:59Z', '11', '2120'), ['1505'])
  assert.equal(find('2026-05-31T20:00:00Z', '11', '2120'), undefined)
  assert.equal(find('2026-05-31T21:59:59Z', '11', '2124'), undefined)
  assert.deepEqual(find('2026-05-31T22:00:00Z', '11', '2124'), ['1507'])
})
