import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { createElement, type ReactElement } from 'react'
import { accountId, type Account, type DrawRecord } from '../src/archive.js'
import { periodFeatured } from '../src/client/banners.js'
import { filterTimeline, lossRate, summarizeGame } from '../src/client/chart-stats.js'
import { dictionaries, type Translate } from '../src/client/copy.js'
import { GameCharts, GameDetails } from '../src/client/Dashboard.js'
import { getDraws } from '../src/client/view.js'
import { exportUigf, readUigf } from '../src/host/uigf.js'
import type { Game } from '../src/preferences.js'

const { renderToStaticMarkup } = createRequire(import.meta.url)('react-dom/server') as {
  renderToStaticMarkup: (element: ReactElement) => string
}

function account(records: DrawRecord[], game: Game = 'genshin', uid = '100000001'): Account {
  return { id: accountId(game, uid), uid, game, player: '', alias: '', timezone: 8, records }
}

function wish(id: number, itemId: string, overrides: Partial<DrawRecord> = {}): DrawRecord {
  return {
    id: '9' + String(id).padStart(18, '0'),
    time: '2022-01-12T06:00:00.000Z',
    pool: '301',
    rank: '5',
    itemId,
    ...overrides,
  }
}

function warp(id: number, itemId: string, pool: string, gachaId: string) {
  return wish(id, itemId, { pool, gachaId, time: '2025-08-01T00:00:00.000Z' })
}

test('replays each account and pity group chronologically, sharing 301/400 across rotations', () => {
  const first = account([
    wish(3, '10000035'),
    wish(1, '10000063'),
    wish(2, '11401', { rank: '4', pool: '400' }),
    wish(4, '15501', { pool: '302' }),
    wish(5, '10000037', { pool: '400', time: '2022-01-26T00:00:00Z' }),
    wish(6, '10000030', { time: '2022-01-27T00:00:00Z' }),
  ])
  const second = account([wish(4, '10000026', { pool: '400' })], 'genshin', '100000002')
  const draws = Object.freeze(getDraws([first, second]).reverse())
  const { pools, fiveStars } = summarizeGame(draws)
  const [characters, weapons] = pools
  assert.ok(characters && weapons)
  assert.equal(fiveStars, 6)
  assert.equal(characters.count, 6)
  assert.equal(characters.fiveStars, 5)
  assert.deepEqual(
    characters.results.map(({ outcome, pulls, partial }) => [outcome, pulls, partial]),
    [
      ['won', 1, false],
      ['guaranteed', 1, false],
      ['won', 1, true],
      ['lost', 2, false],
      ['won', 1, true],
    ],
  )
  assert.equal(lossRate(characters), 1 / 4)
  assert.equal(lossRate(weapons), 1)
})

test('uses period-specific rate-ups even for Keqing and accepts either featured weapon', () => {
  const time = '2021-02-24T06:00:00Z'
  const result = summarizeGame(
    getDraws([
      account([
        wish(1, '', { time, name: ' keqing ' }),
        wish(2, '10000042'),
        wish(3, '13501', { time, pool: '302' }),
        wish(4, '12502', { time, pool: '302' }),
      ]),
    ]),
  )
  const [character, weapon] = result.pools
  assert.ok(character && weapon)
  assert.equal(lossRate(character), 0.5)
  assert.equal(lossRate(weapon), 0)
  assert.equal(weapon.won, 2)
})

test('timeline filters share a period across character pools and preserve cross-period pity', () => {
  const time = '2022-01-26T00:00:00Z'
  const [row] = summarizeGame(
    getDraws([
      account([
        wish(1, '10000035'),
        wish(2, '11401', { rank: '4' }),
        wish(3, '10000037', { time, pool: '400' }),
        wish(4, '10000030', { time }),
        wish(5, '10000035', { time: '2019-01-01T00:00:00Z' }),
      ]),
    ]),
  ).pools
  assert.ok(row)
  const all = filterTimeline(row.results, 'all', false)
  assert.deepEqual(all.results, row.results)
  assert.equal(all.results.length, 4)
  assert.equal(all.selected, undefined)
  assert.deepEqual(
    all.periods.map(({ version, start }) => [version, start.slice(0, 10)]),
    [
      ['2.4', '2022-01-25'],
      ['2.4', '2022-01-05'],
    ],
  )
  const [latest, earlier] = all.periods
  assert.ok(latest && earlier)
  assert.deepEqual(periodFeatured(latest, 'genshin', row.pool), ['10000030', '10000037'])
  const filtered = filterTimeline(row.results, latest.id, false)
  assert.equal(filtered.selected, latest)
  assert.deepEqual(
    filtered.results.map(({ outcome, pulls }) => [outcome, pulls]),
    [
      ['won', 1],
      ['guaranteed', 2],
    ],
  )
  const losses = filterTimeline(row.results, latest.id, true)
  assert.deepEqual(losses.periods, all.periods)
  assert.deepEqual(losses.results, [])
  assert.equal(filterTimeline(row.results, earlier.id, true).results.length, 1)
  assert.deepEqual(filterTimeline(row.results, 'stale', false), all)
})

test('timeline distinguishes overlapping Star Rail periods by both boundaries, including reruns', () => {
  const [row] = summarizeGame(
    getDraws([
      account(
        [
          wish(1, '1506', { pool: '11', gachaId: '2143', time: '2026-11-12T00:00:00Z' }),
          wish(2, '1511', { pool: '11', gachaId: '2142', time: '2026-12-03T00:00:00Z' }),
          wish(3, '1308', { pool: '11', gachaId: '2146', time: '2026-12-03T00:00:00Z' }),
        ],
        'star-rail',
      ),
    ]),
  ).pools
  assert.ok(row)
  const { periods } = filterTimeline(row.results, 'all', false)
  assert.equal(periods.length, 3)
  for (const period of periods) {
    const { results } = filterTimeline(row.results, period.id, false)
    assert.equal(results.length, 1)
    assert.equal(results[0]?.draw.itemId, periodFeatured(period, 'star-rail', row.pool)[0])
  }
})

test('Star Rail uses the selected Warp ID, including concurrent off-banner options and collaborations', () => {
  const { pools } = summarizeGame(
    getDraws([
      account(
        [
          warp(1, '1205', '11', '2081'), // Blade on Firefly's Warp.
          warp(2, '23025', '12', '3081'),
          warp(3, '1014', '21', '5001'),
          warp(4, '23000', '22', '6002'),
          warp(5, '1205', '11', '2083'),
          warp(6, '1205', '11', '2083'),
          warp(7, '23045', '22', '6001'),
        ],
        'star-rail',
      ),
    ]),
  )
  assert.deepEqual(Object.fromEntries(pools.map((row) => [row.pool, lossRate(row)])), {
    11: 0.5,
    12: 0,
    21: 0,
    22: 1,
  })
  assert.equal(pools[0]?.guaranteed, 1)
  assert.equal(pools[1]?.guaranteed, 1)
})

test('unmatched, unidentified or wrong-kind five-stars break inference without counting as losses', () => {
  const { pools, missingRank } = summarizeGame(
    getDraws([
      account([
        wish(1, '10000035', { time: '2019-01-01T00:00:00Z' }),
        wish(2, '10000063'),
        wish(3, 'unknown'),
        wish(4, '13505'),
        wish(5, '', { name: 'not an item' }),
        wish(6, '', { rank: undefined }),
        wish(7, '10000063'),
        wish(8, '10000063'),
      ]),
    ]),
  )
  const [row] = pools
  assert.ok(row)
  assert.equal(row.unknown, 4)
  assert.equal(row.uncertain, 2)
  assert.equal(missingRank, 1)
  assert.equal(row.won, 1)
  assert.equal(row.lost, 0)
  const [unknown] = summarizeGame(
    getDraws([account([warp(1, '1003', '11', '9999999'), warp(2, '1003', '11', '')], 'star-rail')]),
  ).pools
  assert.ok(unknown)
  assert.equal(unknown.unknown, 2)
  assert.equal(lossRate(unknown), undefined)
})

test('standard, beginner and Chronicled Wishes affect distribution only', () => {
  for (const [game, codes] of [
    ['genshin', ['200', '100', '500']],
    ['star-rail', ['1', '2']],
  ] as const) {
    const { pools, fiveStars } = summarizeGame(
      getDraws([
        account(
          codes.map((pool, i) => wish(i, game === 'genshin' ? '10000035' : '1003', { pool })),
          game,
        ),
      ]),
    )
    assert.equal(pools.length, codes.length)
    assert.equal(fiveStars, codes.length)
    assert.ok(pools.every((row) => !row.results.length && lossRate(row) === undefined))
  }
})

test('a minimal UIGF file can identify five-stars without persisting inferred rank or banner metadata', () => {
  const original = account([
    wish(1, '10000035', { rank: undefined }),
    wish(2, '11401', { rank: undefined }),
    wish(3, '', { name: '申鹤', rank: undefined }),
  ])
  const source = exportUigf('genshin', [original], 0)
  const imported = readUigf('genshin', source).histories.get(original.uid)
  assert.ok(imported)
  const saved = account(imported.records)
  const draws = getDraws([saved])
  const [row] = summarizeGame(draws).pools
  assert.ok(row)
  assert.equal(row.lost, 1)
  assert.equal(row.guaranteed, 1)
  assert.equal(row.results[0]?.pulls, 2)
  assert.ok(
    saved.records.every((draw) => !draw.rank && !('banner' in draw) && !('outcome' in draw)),
  )
  assert.equal(exportUigf('genshin', [saved], 0), source)
})

test('localized charts expose samples, gaps, interval pagination and the same rate-up as history', () => {
  const draws = getDraws([account([wish(1, '10000035'), wish(2, '10000063'), wish(3, '10000063')])])
  for (const [lang, dictionary] of Object.entries(dictionaries)) {
    const t: Translate = (key, params) =>
      dictionary[key].replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? ''))
    const props = { t, game: 'genshin' as const, accountCount: 1, draws, historyLimit: 2 }
    const charts = renderToStaticMarkup(createElement(GameCharts, props))
    const history = renderToStaticMarkup(createElement(GameDetails, props))
    const featured = t('charts.featured', { items: lang === 'en' ? 'Shenhe' : '申鹤' })
    assert.ok(charts.includes(featured) && history.includes(featured))
    assert.ok(history.includes(t('history.itemId', { itemId: '10000063' })))
    assert.ok(charts.includes('dateTime="2022-01-12T06:00:00.000Z"'))
    assert.ok(
      charts.includes('50%') && charts.includes(t('charts.lossSample', { lost: 1, total: 2 })),
    )
    assert.ok(charts.includes(t('charts.guaranteed')))
    assert.ok(charts.includes(t('charts.pages')))
    assert.ok(charts.includes(`aria-label="${t('charts.period')}"`))
    assert.ok(charts.includes(t('charts.allPeriods')))
    assert.ok(
      charts.includes(`${t('charts.version', { version: '2.4' })} · 2022-01-05 – 2022-01-25`),
    )
    assert.ok(charts.includes(t('charts.onlyLosses')))
    const unknown = renderToStaticMarkup(
      createElement(GameCharts, {
        ...props,
        draws: getDraws([account([wish(1, '', { time: '2019-12-01T06:00:00Z' })])]),
      }),
    )
    assert.ok(unknown.includes(t('charts.noSample')) && unknown.includes(t('charts.noBanner')))
    assert.doesNotMatch(unknown, /NaN|Infinity/)
    const empty = renderToStaticMarkup(createElement(GameCharts, { ...props, draws: [] }))
    assert.ok(empty.includes(t('charts.empty')))
  }
})

test('impossible intervals are not presented as measured distances between five-stars', () => {
  const draws = getDraws([
    account([
      wish(1, '10000035'),
      wish(2, '10000041'),
      wish(3, '10000063'),
      ...Array.from({ length: 90 }, (_, i) => wish(i + 4, '11401', { rank: '4' })),
      wish(94, '10000063'),
    ]),
  ])
  const [row] = summarizeGame(draws).pools
  assert.ok(row)
  assert.deepEqual(
    row.results.map(({ outcome, pulls }) => [outcome, pulls]),
    [
      ['uncertain', undefined],
      ['guaranteed', 1],
      ['lost', undefined],
      ['lost', 1],
    ],
  )
})
