import assert from 'node:assert/strict'
import test from 'node:test'
import { dictionaries } from '../src/client/copy.js'
import {
  accountId,
  applySampleImport,
  createDemoArchive,
  demoUids,
  ensureDemoAccount,
  getActionGame,
  getDraws,
  getImportPreview,
  summarizeOverview,
} from '../src/client/demo.js'
import { games } from '../src/preferences.js'

test('previews file accounts by full UID without creating them until confirmation', () => {
  const archive = createDemoArchive()
  const preview = getImportPreview('genshin', archive)
  assert.deepEqual(
    preview.map(({ uid, account, added, duplicates, invalid }) => [
      uid,
      account?.player,
      added,
      duplicates,
      invalid,
    ]),
    [
      [demoUids.main, 'a', 8, 2, 0],
      [demoUids.alt, undefined, 3, 0, 1],
    ],
  )
  assert.equal(archive.accounts.length, 3)
  assert.equal(archive.history.has(accountId('genshin', demoUids.alt)), false)

  const applied = applySampleImport(archive, 'genshin', [{ uid: demoUids.alt, player: 'b' }])
  assert.equal(applied.added, 3)
  const { accounts, history } = applied.archive
  assert.equal(accounts.find(({ uid }) => uid === demoUids.alt)?.player, 'b')
  assert.equal(history.get(accountId('genshin', demoUids.main))?.length, 2)
  assert.equal(history.get(accountId('star-rail', demoUids.rail)), undefined)
})

test('keeps repeated sample imports stable and scopes summaries to player and game filters', () => {
  const selection = [
    { uid: demoUids.main, player: 'b' as const },
    { uid: demoUids.alt, player: 'a' as const },
  ]
  const genshin = applySampleImport(createDemoArchive(), 'genshin', selection)
  assert.equal(genshin.added, 11)
  assert.equal(genshin.archive.accounts.find(({ uid }) => uid === demoUids.main)?.player, 'a')
  const retry = getImportPreview('genshin', genshin.archive)
  assert.deepEqual(
    retry.map(({ added, duplicates }) => [added, duplicates]),
    [
      [0, 10],
      [0, 3],
    ],
  )
  assert.equal(applySampleImport(genshin.archive, 'genshin', selection).added, 0)

  const rail = getImportPreview('star-rail', genshin.archive)
  assert.deepEqual(
    rail.map(({ added, duplicates }) => [added, duplicates]),
    [[4, 0]],
  )
  const { archive } = applySampleImport(genshin.archive, 'star-rail', [
    { uid: demoUids.rail, player: 'a' },
  ])
  const draws = getDraws(
    archive.accounts.filter(({ player }) => player === 'a'),
    archive.history,
  )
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
  assert.equal(
    getDraws(
      archive.accounts.filter(({ player }) => player === 'b'),
      archive.history,
    ).length,
    5,
  )
})

test('uses the full UID within each game and defaults a new account to Me', () => {
  const original = createDemoArchive()
  const otherGame = ensureDemoAccount(original, 'star-rail', demoUids.main, undefined)
  assert.equal(otherGame.account.player, 'me')
  assert.notEqual(otherGame.account.id, accountId('genshin', demoUids.main))
  const sameTail = ensureDemoAccount(otherGame.archive, 'genshin', '123450101', 'b')
  assert.equal(sameTail.account.player, 'b')
  const retry = ensureDemoAccount(sameTail.archive, 'genshin', '123450101', 'a')
  assert.equal(retry.account.player, 'b')
  assert.strictEqual(retry.archive, sameTail.archive)
})

test('resolves a transfer game when the page or a single overview filter supplies it', () => {
  assert.equal(getActionGame('genshin', games), 'genshin')
  assert.equal(getActionGame('overview', ['star-rail']), 'star-rail')
  assert.equal(getActionGame('overview', games), undefined)
  assert.equal(getActionGame('overview', []), undefined)
})

test('keeps both panel dictionaries aligned', () => {
  assert.deepEqual(Object.keys(dictionaries.zh).sort(), Object.keys(dictionaries.en).sort())
})
