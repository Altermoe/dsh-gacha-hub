import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { accountId, type Account, type AccountId } from '../src/archive.js'
import { GachaError } from '../src/bridge.js'
import { connectHub } from '../src/client/bridge.js'
import { dictionaries } from '../src/client/copy.js'
import { getActionGame, getDraws, summarizeOverview } from '../src/client/view.js'
import { createArchiveStore } from '../src/host/archive-store.js'
import { type HistoryReader } from '../src/host/history.js'
import { createHubHandler } from '../src/host/hub.js'
import { readUigf } from '../src/host/uigf.js'
import { games } from '../src/preferences.js'

const uid = '100000001'
const alt = '100000002'
const genshinId = accountId('genshin', uid)
const railId = accountId('star-rail', uid)
const signal = new AbortController().signal
const draw = (id: string, gacha_type = '400') => ({
  id,
  gacha_type,
  item_id: '1234',
  time: '2024-08-01 12:34:00',
  uid,
  name: 'Fixture',
})
const drawA = draw('9100000000000000001')
const drawB = draw('9100000000000000002')
const mixed = JSON.stringify({
  info: { version: 'v4.2' },
  hk4e: [
    { uid: Number(uid), timezone: 8, lang: 'en-us', list: [drawA, drawA] },
    { uid: alt, timezone: 8, list: [{ ...drawB, uid: alt }, { id: 'broken' }] },
  ],
  hkrpg: [{ uid, timezone: -5, list: [{ ...drawA, gacha_type: '21', gacha_id: '20200' }] }],
  fixtureExtra: 'discard-me',
})

function fixture(
  read: HistoryReader = async () => {
    throw new GachaError('sync-failed')
  },
) {
  const data = new Map<AccountId, Account>()
  const store = createArchiveStore({
    entries: () => data.entries(),
    get: (key) => data.get(key),
    async put(key, value) {
      // DSH's JSON backend uses the key as a file name in per-record domains.
      assert.match(key, /^[a-zA-Z0-9_-]+$/)
      await setImmediate()
      data.set(key, JSON.parse(JSON.stringify(value)) as Account)
    },
  })
  const handler = createHubHandler(Promise.resolve(store), read, signal)
  const call = connectHub({
    call: (_channel, endpoint, payload, transport = signal) =>
      handler(endpoint, payload, transport, { principal: { kind: 'owner' } }),
  })
  return { call, store, handler }
}

test('opens an empty archive and keeps UIGF previews read-only and scoped by game', async () => {
  const { call } = fixture()
  assert.deepEqual(await call('archive', null), [])
  const preview = await call('preview-import', { game: 'genshin', contents: mixed })
  assert.equal(preview.otherGame, true)
  assert.deepEqual(
    preview.rows.map(({ uid, added, duplicates, invalid }) => [uid, added, duplicates, invalid]),
    [
      [uid, 1, 1, 0],
      [alt, 1, 0, 1],
    ],
  )
  assert.deepEqual(await call('archive', null), [])
  await assert.rejects(
    call('import', {
      game: 'genshin',
      contents: mixed,
      selection: [
        { uid, player: '' },
        { uid: '106000001', player: '' },
      ],
    }),
    { code: 'invalid-request' },
  )
  assert.deepEqual(await call('archive', null), [])
  assert.deepEqual(
    await call('import', {
      game: 'genshin',
      contents: mixed,
      selection: [{ uid: alt, player: 'Alternate' }],
    }),
    { added: 1, duplicates: 0 },
  )
  assert.deepEqual(
    (await call('archive', null)).map(({ game, uid, player }) => [game, uid, player]),
    [['genshin', alt, 'Alternate']],
  )
})

test('merges concurrent sync and import on the full game UID and retains edits on resync', async () => {
  const importHistory = readUigf('genshin', mixed).histories.get(uid)
  assert.ok(importHistory)
  const additional = readUigf(
    'genshin',
    JSON.stringify({
      info: { version: 'v4.2' },
      hk4e: [{ uid, timezone: 0, list: [drawB] }],
    }),
  ).histories.get(uid)
  assert.ok(additional)
  const { call } = fixture(async () => ({
    uid,
    timezone: 8,
    lang: 'en-us',
    records: [...importHistory.records.slice(0, 1), ...additional.records],
  }))
  const imported = { game: 'genshin' as const, contents: mixed, selection: [{ uid, player: '' }] }
  const sync = {
    game: 'genshin' as const,
    link: 'fixture-only',
    player: 'Ignored for existing UID',
  }
  const results = await Promise.all([call('import', imported), call('sync', sync)])
  assert.equal(
    results.reduce((total, { added }) => total + added, 0),
    2,
  )
  assert.equal(
    results.reduce((total, { duplicates }) => total + duplicates, 0),
    2,
  )
  await call('save-account', { id: genshinId, player: ' Alicia ', alias: ' Current ' })
  const retry = await call('sync', sync)
  assert.equal(retry.added, 0)
  assert.equal(retry.duplicates, 2)
  assert.equal(retry.account.alias, 'Current')
  assert.equal(retry.account.player, 'Alicia')
  assert.ok(retry.account.lastSync)

  await call('import', { game: 'star-rail', contents: mixed, selection: [{ uid, player: '' }] })
  const accounts = await call('archive', null)
  assert.deepEqual(
    accounts.map(({ id }) => id),
    [genshinId, railId],
  )
  assert.doesNotMatch(JSON.stringify(accounts), /fixture-only|discard-me/)
  await assert.rejects(call('export', { game: 'genshin', ids: [railId] }), {
    code: 'invalid-request',
  })
  for (const account of accounts) {
    const { game, id } = account
    const contents = await call('export', { game, ids: [id] })
    const restored = readUigf(game, contents).histories.get(uid)
    assert.deepEqual(JSON.parse(JSON.stringify(restored?.records)), account.records)
    assert.equal(restored?.timezone, account.timezone)
    const encoded = JSON.parse(contents)
    assert.equal(encoded.info.version, 'v4.2')
    if (game === 'genshin') assert.equal(encoded.hk4e[0].list[0].uigf_gacha_type, '301')
    else assert.equal(encoded.hkrpg[0].list[0].gacha_id, '20200')
    assert.doesNotMatch(contents, /fixture-only|discard-me|Alicia|Current/)
  }
})

test('rejects non-owner, broken sync and disconnect without creating archives', async () => {
  let reads = 0
  const { call, handler } = fixture(async (_game, _link, requestSignal) => {
    reads++
    await setImmediate()
    requestSignal.throwIfAborted()
    throw new Error('private failure')
  })
  const payload = { game: 'genshin' as const, link: 'fixture-only', player: '' }
  const denied = await handler('sync', payload, signal, { principal: { kind: 'remote' } })
  assert.equal(denied.ok, false)
  assert.equal(reads, 0)
  await assert.rejects(call('sync', payload), { code: 'sync-failed', message: 'sync-failed' })
  const controller = new AbortController()
  const pending = call('sync', payload, controller.signal)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.deepEqual(await call('archive', null), [])
})

test('uses saved history for game filtering and rolling month totals', async () => {
  const { call } = fixture()
  for (const game of games)
    await call('import', { game, contents: mixed, selection: [{ uid, player: '' }] })
  const draws = getDraws(await call('archive', null))
  assert.deepEqual(
    draws.map(({ account }) => account.id),
    [railId, genshinId],
  )
  const overview = summarizeOverview(draws, games)
  assert.deepEqual(
    overview.totals.map(({ count }) => count),
    [1, 1],
  )
  assert.equal(overview.timeline.length, 6)
  assert.equal(
    overview.timeline.reduce((sum, { total }) => sum + total, 0),
    2,
  )
  assert.equal(getActionGame('overview', ['star-rail']), 'star-rail')
  assert.equal(getActionGame('overview', games), undefined)
  assert.equal(getActionGame('genshin', []), 'genshin')
  assert.deepEqual(Object.keys(dictionaries.zh).sort(), Object.keys(dictionaries.en).sort())
})
