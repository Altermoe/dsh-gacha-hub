import assert from 'node:assert/strict'
import test from 'node:test'
import { dictionaries } from '../src/client/copy.js'
import {
  demoAccounts,
  getDraws,
  getImportPreview,
  summarizeOverview,
  type DemoAccount,
} from '../src/client/demo.js'
import { games } from '../src/preferences.js'

const playerA = demoAccounts.filter(({ player }) => player === 'a')
const playerB = demoAccounts.filter(({ player }) => player === 'b')
const emptyImport = new Set<DemoAccount['id']>()

test('previews only the requested game and leaves the original mock history available', () => {
  const preview = getImportPreview('genshin', playerA, emptyImport)
  assert.deepEqual(
    preview.map(({ account, added, duplicates }) => [account.id, added, duplicates]),
    [
      ['genshin-main', 8, 2],
      ['genshin-alt', 3, 0],
    ],
  )
  assert.deepEqual(getImportPreview('genshin', playerB, emptyImport), [])
  assert.equal(getDraws(playerA, emptyImport).length, 2)

  const altOnly = new Set<DemoAccount['id']>(['genshin-alt'])
  const draws = getDraws(playerA, altOnly)
  assert.equal(draws.filter(({ account }) => account.id === 'genshin-main').length, 2)
  assert.equal(draws.filter(({ account }) => account.id === 'genshin-alt').length, 3)
  assert.equal(draws.filter(({ account }) => account.id === 'rail-main').length, 0)
})

test('keeps repeated sample imports stable and scopes summaries to player and game filters', () => {
  const genshin = new Set(
    getImportPreview('genshin', playerA, emptyImport).map(({ account }) => account.id),
  )
  const retry = getImportPreview('genshin', playerA, genshin)
  assert.deepEqual(
    retry.map(({ added, duplicates }) => [added, duplicates]),
    [
      [0, 10],
      [0, 3],
    ],
  )
  assert.equal(getDraws(playerA, genshin).length, 13)

  const rail = getImportPreview('star-rail', playerA, genshin)
  assert.deepEqual(
    rail.map(({ added, duplicates }) => [added, duplicates]),
    [[4, 0]],
  )
  const both = new Set([...genshin, ...rail.map(({ account }) => account.id)])
  const draws = getDraws(playerA, both)
  const summaries = summarizeOverview(draws, games)
  assert.equal(draws.length, 17)
  assert.deepEqual(
    summaries.map(({ count, resources, value }) => [count, resources, value]),
    [
      [13, 2080, 130],
      [4, 640, undefined],
    ],
  )
  assert.deepEqual(summarizeOverview(draws, ['genshin']), summaries.slice(0, 1))
  for (const { count, trend } of summaries)
    assert.equal(
      trend.reduce((sum, month) => sum + month, 0),
      count,
    )
  assert.equal(getDraws(playerB, both).length, 5)
})

test('keeps both panel dictionaries aligned', () => {
  assert.deepEqual(Object.keys(dictionaries.zh).sort(), Object.keys(dictionaries.en).sort())
})
