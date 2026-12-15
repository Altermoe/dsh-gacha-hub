import assert from 'node:assert/strict'
import test from 'node:test'
import { accountId, type Account, type DrawRecord } from '../src/archive.js'
import {
  filterHistory,
  historyFilters,
  missingRank,
  paginateHistory,
  type HistoryQuery,
} from '../src/client/history.js'
import type { Draw } from '../src/client/view.js'

const game = 'genshin'
const uid = '100000001'
const account: Account = {
  game,
  uid,
  id: accountId(game, uid),
  timezone: 8,
  alias: '',
  player: '',
  records: [],
}

function draw(id: string, record: Partial<DrawRecord>): Draw {
  return { id, account, pool: '301', itemId: '', time: '2025-01-01T00:00:00.000Z', ...record }
}

const defaults: HistoryQuery = { query: '', pool: undefined, rank: undefined, sort: 'newest' }

test('derives filter options from saved draws and groups the two Genshin character pool codes', () => {
  const draws = [
    draw('1', { pool: '400', rank: '4' }),
    draw('2', { pool: '301', rank: '3' }),
    draw('3', { pool: '200', rank: '5' }),
    draw('4', { pool: '302' }),
  ]
  assert.deepEqual(historyFilters(draws, game), {
    pools: ['200', '301', '302'],
    ranks: ['5', '4', '3'],
    hasMissingRank: true,
  })
  assert.deepEqual(historyFilters([], game), { pools: [], ranks: [], hasMissingRank: false })
})

test('combines name and ID searches with pool and rarity filters', () => {
  const characterSword = draw('100', { pool: '400', name: 'Favonius Sword', rank: '4' })
  const weaponSword = draw('101', { pool: '302', name: 'Favonius Sword', rank: '4' })
  const missingRarity = draw('102', { itemId: '11401' })
  const draws = [characterSword, weaponSword, missingRarity]

  assert.deepEqual(
    filterHistory(draws, game, { ...defaults, query: ' SWORD ', pool: '301', rank: '4' }),
    [characterSword],
  )
  assert.deepEqual(
    filterHistory(draws, game, { ...defaults, query: '1401', pool: '301', rank: missingRank }),
    [missingRarity],
  )
  assert.deepEqual(filterHistory(draws, game, { ...defaults, query: '101' }), [weaponSword])
  assert.deepEqual(
    filterHistory(draws, game, { ...defaults, query: 'sword', rank: missingRank }),
    [],
  )
})

test('sorts timestamps and long record IDs without mutating the input, with unknown ranks last', () => {
  const older = draw('5', { time: '2024-12-31T23:59:59.000Z', rank: '10' })
  const lowerId = draw('9000000000000000002', { time: '2025-01-01T00:00:00Z', rank: '4' })
  const higherId = draw('9000000000000000003', { rank: '4' })
  const newer = draw('1', { time: '2025-01-01T00:00:00.500Z' })
  const draws = Object.freeze([lowerId, older, higherId, newer])

  assert.deepEqual(filterHistory(draws, game, defaults), [newer, higherId, lowerId, older])
  assert.deepEqual(filterHistory(draws, game, { ...defaults, sort: 'oldest' }), [
    older,
    lowerId,
    higherId,
    newer,
  ])
  assert.deepEqual(filterHistory(draws, game, { ...defaults, sort: 'rank-high' }), [
    older,
    higherId,
    lowerId,
    newer,
  ])
  assert.deepEqual(filterHistory(draws, game, { ...defaults, sort: 'rank-low' }), [
    higherId,
    lowerId,
    older,
    newer,
  ])
})

test('paginates every result, clamps after result changes, and handles an empty list', () => {
  const records = [1, 2, 3, 4, 5]
  assert.deepEqual(paginateHistory(records, 0, 2), { items: [1, 2], page: 1, pageCount: 3 })
  assert.deepEqual(paginateHistory(records, 2, 2), { items: [3, 4], page: 2, pageCount: 3 })
  assert.deepEqual(paginateHistory(records, 10, 2), { items: [5], page: 3, pageCount: 3 })
  assert.deepEqual(paginateHistory(records, 3, 5), { items: records, page: 1, pageCount: 1 })
  assert.deepEqual(paginateHistory([3], 3, 2), { items: [3], page: 1, pageCount: 1 })
  assert.deepEqual(paginateHistory([], 3, 2), { items: [], page: 1, pageCount: 1 })
})

test('search finds the bilingual five-star name shown for a bare item ID', () => {
  const shenhe = draw('1', { itemId: '10000063' })
  for (const query of ['申鹤', 'shen', '10000063']) {
    assert.deepEqual(filterHistory([shenhe], game, { ...defaults, query }), [shenhe])
  }
})
