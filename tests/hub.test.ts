import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { accountId, type Account, type AccountId, type UserProfile } from '../src/archive.js'
import { connectHub } from '../src/client/bridge.js'
import { dictionaries } from '../src/client/copy.js'
import { getActionGame, getDraws, summarizeOverview } from '../src/client/view.js'
import { createArchiveStore } from '../src/host/archive-store.js'
import { createHubHandler, type OnlineSession } from '../src/host/hub.js'
import { createLoginHandler } from '../src/host/login.js'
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

function fixture(initial: readonly Account[] = [], session?: OnlineSession) {
  function table<Key extends string, Value>(data: Map<Key, Value>) {
    return {
      entries: () => data.entries(),
      get: (key: Key) => data.get(key),
      async put(key: Key, value: Value) {
        // DSH's JSON backend uses the key as a file name in per-record domains.
        assert.match(key, /^[a-zA-Z0-9_-]+$/)
        await setImmediate()
        data.set(key, JSON.parse(JSON.stringify(value)) as Value)
      },
      async delete(key: Key) {
        return data.delete(key)
      },
    }
  }
  const accounts = table(
    new Map<AccountId, Account>(initial.map((account) => [account.id, account])),
  )
  const users = table(new Map<string, UserProfile>())
  function reopen() {
    const store = createArchiveStore(accounts, users)
    const handler = createHubHandler(Promise.resolve(store), signal, () => session)
    const call = connectHub({
      call: (_channel, endpoint, payload, transport = signal) =>
        handler(endpoint, payload, transport, { principal: { kind: 'owner' } }),
    })
    return { call, handler }
  }
  return { ...reopen(), reopen }
}

test('creates and renames durable users independently of game accounts', async () => {
  const { call, reopen, handler } = fixture()
  assert.deepEqual(await call('users', null), [{ id: '', name: '' }])
  assert.equal((await handler('users', null, signal, { principal: { kind: 'guest' } })).ok, false)
  await assert.rejects(call('save-user', { name: '  ' }), { code: 'invalid-request' })
  const user = await call('save-user', { name: ' Alicia ' })
  assert.equal(user.name, 'Alicia')
  assert.notEqual(user.id, user.name)
  await assert.rejects(call('save-user', { name: 'Alicia' }), { code: 'user-name-taken' })
  await assert.rejects(call('save-user', { id: '', name: 'Primary' }), { code: 'invalid-request' })
  await assert.rejects(call('delete-user', { id: '' }), { code: 'invalid-request' })
  assert.deepEqual(await reopen().call('users', null), [{ id: '', name: '' }, user])

  for (const game of games) {
    await call('import', { game, contents: mixed, selection: [{ uid, player: user.id }] })
  }
  const before = await call('archive', null)
  assert.equal(before.length, 2)
  assert.ok(before.every(({ player }) => player === user.id))
  await assert.rejects(call('delete-user', { id: user.id }), { code: 'user-in-use' })
  const renamed = await call('save-user', { id: user.id, name: ' Alice ' })
  assert.deepEqual(renamed, { id: user.id, name: 'Alice' })
  assert.deepEqual(await call('archive', null), before)

  const switched = await call('assign-account', { id: genshinId, player: null })
  assert.deepEqual(switched, { ...before[0], player: null })
  await call('save-account', { id: genshinId, alias: 'Changed alias' })
  await call('import', {
    game: 'genshin',
    contents: JSON.stringify({
      info: { version: 'v4.2' },
      hk4e: [{ uid, timezone: 8, list: [drawB] }],
    }),
    selection: [{ uid, player: user.id }],
  })
  const [genshin] = await call('archive', null)
  assert.equal(genshin?.alias, 'Changed alias')
  assert.equal(genshin?.player, null)
  assert.equal(genshin?.records.length, 2)
  await call('assign-account', { id: railId, player: '' })
  await assert.rejects(call('assign-account', { id: railId, player: 'Unknown' }), {
    code: 'user-not-found',
  })
  assert.equal(await call('delete-user', { id: user.id }), null)
  assert.deepEqual(await reopen().call('users', null), [{ id: '', name: '' }])
  await assert.rejects(
    call('import', {
      game: 'genshin',
      contents: mixed,
      selection: [{ uid: alt, player: user.id }],
    }),
    { code: 'user-not-found' },
  )
})

test('recognizes legacy owners and retains their profiles when their last account is moved or deleted', async () => {
  const legacy = { id: '好友 / Friend', name: '好友 / Friend' }
  const initial = games.map((game): Account => ({
    game,
    uid,
    id: accountId(game, uid),
    alias: 'Same alias',
    player: game === 'genshin' ? legacy.id : 'Second legacy user',
    timezone: 8,
    records: [],
  }))
  const { call, reopen } = fixture(initial)
  assert.deepEqual((await call('users', null)).slice(1), [
    legacy,
    { id: 'Second legacy user', name: 'Second legacy user' },
  ])
  await call('assign-account', { id: genshinId, player: '' })
  await call('delete-account', { id: railId })
  const restored = reopen().call
  assert.deepEqual((await restored('users', null)).slice(1), [
    legacy,
    { id: 'Second legacy user', name: 'Second legacy user' },
  ])
  await restored('assign-account', { id: genshinId, player: legacy.id })
  const renamed = await restored('save-user', { id: legacy.id, name: 'Friend' })
  assert.deepEqual(renamed, { ...legacy, name: 'Friend' })
  assert.equal((await restored('archive', null))[0]?.player, legacy.id)

  await restored('assign-account', { id: genshinId, player: '' })
  const remove = restored('delete-user', { id: legacy.id })
  const importLegacy = (knownUser?: true) =>
    restored('import', {
      game: 'genshin',
      contents: mixed,
      selection: [{ uid: alt, player: legacy.id, knownUser }],
    })
  await Promise.all([remove, assert.rejects(importLegacy(true), { code: 'user-not-found' })])
  assert.equal(
    (await restored('users', null)).some(({ id }) => id === legacy.id),
    false,
  )
  await importLegacy()
  assert.ok((await restored('users', null)).some(({ id }) => id === legacy.id))
})

test('serializes assigning an account and deleting its prospective user', async () => {
  for (const assignFirst of [true, false]) {
    const { call, reopen } = fixture()
    const user = await call('save-user', { name: 'Friend' })
    await call('import', { game: 'genshin', contents: mixed, selection: [{ uid, player: null }] })
    const assign = () => call('assign-account', { id: genshinId, player: user.id })
    const remove = () => call('delete-user', { id: user.id })
    const results = await Promise.allSettled(
      assignFirst ? [assign(), remove()] : [remove(), assign()],
    )
    assert.equal(results[0]?.status, 'fulfilled')
    const failure = results[1]
    assert.ok(failure?.status === 'rejected')
    assert.equal(failure.reason.code, assignFirst ? 'user-in-use' : 'user-not-found')

    const restored = reopen().call
    assert.equal((await restored('archive', null))[0]?.player, assignFirst ? user.id : null)
    assert.equal(
      (await restored('users', null)).some(({ id }) => id === user.id),
      assignFirst,
    )
  }
})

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

test('merges concurrent imports on the full game UID and retains edits on reimport', async () => {
  const { call } = fixture()
  const imported = { game: 'genshin' as const, contents: mixed, selection: [{ uid, player: '' }] }
  const additional = {
    game: 'genshin' as const,
    contents: JSON.stringify({
      info: { version: 'v4.2' },
      hk4e: [{ uid, timezone: 8, list: [drawA, drawB] }],
    }),
    selection: [{ uid, player: 'Ignored for existing UID' }],
  }
  const results = await Promise.all([call('import', imported), call('import', additional)])
  assert.equal(
    results.reduce((total, { added }) => total + added, 0),
    2,
  )
  assert.equal(
    results.reduce((total, { duplicates }) => total + duplicates, 0),
    2,
  )
  await call('save-account', { id: genshinId, player: ' Alicia ', alias: ' Current ' })
  assert.deepEqual(await call('import', additional), { added: 0, duplicates: 2 })

  await call('import', { game: 'star-rail', contents: mixed, selection: [{ uid, player: '' }] })
  const accounts = await call('archive', null)
  assert.deepEqual(
    accounts.map(({ id }) => id),
    [genshinId, railId],
  )
  assert.equal(accounts.find(({ id }) => id === genshinId)?.alias, 'Current')
  assert.equal(accounts.find(({ id }) => id === genshinId)?.player, 'Alicia')
  assert.doesNotMatch(JSON.stringify(accounts), /discard-me/)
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
    assert.doesNotMatch(contents, /discard-me|Alicia|Current/)
  }
})

test('preserves timestamps saved by earlier versions when editing or importing an account', async () => {
  const lastSync = '2024-08-01T04:34:00.000Z'
  const { call } = fixture([
    {
      id: genshinId,
      game: 'genshin',
      uid,
      player: '',
      alias: '',
      timezone: 8,
      lastSync,
      records: [],
    },
  ])
  const saved = await call('save-account', { id: genshinId, player: '', alias: 'Current' })
  assert.equal(saved.lastSync, lastSync)
  await call('import', { game: 'genshin', contents: mixed, selection: [{ uid, player: '' }] })
  const [account] = await call('archive', null)
  assert.equal(account?.records.length, 1)
  assert.equal(account?.lastSync, lastSync)
})

test('edits an alias independently and deletes only the selected game archive as owner', async () => {
  const { call, handler } = fixture()
  const player = 'Existing player'
  for (const game of games) {
    await call('import', { game, contents: mixed, selection: [{ uid, player }] })
  }
  const saved = await call('save-account', { id: genshinId, alias: ' New alias ' })
  assert.equal(saved.alias, 'New alias')
  assert.equal(saved.player, player)
  const status = { ids: [genshinId, railId, accountId('genshin', alt)] }
  const deletion = { id: genshinId }
  for (const [endpoint, payload] of [
    ['account-status', status],
    ['delete-account', deletion],
  ] as const) {
    const denied = await handler(endpoint, payload, signal, { principal: { kind: 'remote' } })
    assert.equal(denied.ok, false)
    assert.equal(denied.error.code, 'unavailable')
  }
  assert.deepEqual(await call('account-status', status), {
    [genshinId]: { state: 'unavailable', errorCode: 'login-unavailable' },
    [railId]: { state: 'unavailable', errorCode: 'login-unavailable' },
  })
  assert.equal(await call('delete-account', deletion), null)
  assert.equal(await call('delete-account', deletion), null)
  const [remaining] = await call('archive', null)
  assert.equal(remaining?.id, railId)
  assert.equal(remaining?.records.length, 1)
  assert.deepEqual(await call('account-status', status), {
    [railId]: { state: 'unavailable', errorCode: 'login-unavailable' },
  })
})

test('rejects the retired history link RPC without creating an archive', async () => {
  const { call, handler } = fixture()
  const payload = { game: 'genshin', link: 'fixture-only', player: '' }
  const retired = await handler('sync', payload, signal, { principal: { kind: 'owner' } })
  assert.deepEqual(retired, {
    ok: false,
    error: { code: 'invalid-request', message: 'invalid-request', details: {} },
  })
  assert.deepEqual(await call('archive', null), [])
})

test('rejects non-owner and disconnected imports without creating archives', async () => {
  const { call, handler } = fixture()
  const payload = { game: 'genshin' as const, contents: mixed, selection: [{ uid, player: '' }] }
  const denied = await handler('import', payload, signal, { principal: { kind: 'remote' } })
  assert.deepEqual(denied, {
    ok: false,
    error: { code: 'unavailable', message: 'unavailable', details: {} },
  })
  const controller = new AbortController()
  const pending = call('import', payload, controller.signal)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.deepEqual(await call('archive', null), [])
})

test('keeps login capabilities and requests behind the owner RPC gate', async () => {
  const { call, handler } = fixture()
  const request = { action: 'start', method: 'qr' } as const
  const guest = { principal: { kind: 'remote' } }
  const denied = { ok: false, error: { code: 'unavailable', message: 'unavailable', details: {} } }
  assert.deepEqual(await handler('login-methods', null, signal, guest), denied)
  assert.deepEqual(await handler('login', request, signal, guest), denied)
  assert.deepEqual(await call('login-methods', null), [])
  await assert.rejects(call('login', request), { code: 'login-unavailable' })
  assert.deepEqual(await call('archive', null), [])
})

test('looks up avatars once per linked publisher account without validating credentials', async () => {
  const key = 'gacha-hub/miyoushe-10'
  const unlinkedId = accountId('genshin', alt)
  const unarchivedId = accountId('star-rail', alt)
  const avatar = 'https://bbs-static.miyoushe.com/avatar/fixture.png'
  const lookups: string[] = []
  const roles = [
    { game: 'genshin', uid, region: 'cn_gf01', regionName: '', nickname: '' },
    { game: 'star-rail', uid, region: 'prod_gf_cn', regionName: '', nickname: '' },
  ] as const
  let result: string | null | Error = avatar
  let roleLookups = 0
  const login = createLoginHandler(
    Promise.resolve({
      start: async () => assert.fail('Avatar lookup started a login'),
      async listRoles() {
        roleLookups++
        return roles
      },
    }),
    signal,
    {
      listRecords: async () => [{ key, kind: 'grant' }],
      readRecord: async () => ({
        kind: 'grant',
        payload: {
          publisher: 'miyoushe',
          session: { aid: '10', mid: 'fixture-mid', stoken: 'fixture-token' },
          roles,
        },
      }),
      modifyRecord: async () => assert.fail('Avatar lookup wrote credentials'),
    },
    async (aid) => {
      lookups.push(aid)
      if (result instanceof Error) throw result
      return result
    },
  )
  const { call, handler } = fixture([], { login, signal })
  for (const game of games) {
    await call('import', { game, contents: mixed, selection: [{ uid, player: '' }] })
  }
  await call('import', { game: 'genshin', contents: mixed, selection: [{ uid: alt, player: '' }] })
  const request = { ids: [genshinId, railId, unlinkedId, unarchivedId, genshinId] }
  const denied = await handler('account-avatars', request, signal, {
    principal: { kind: 'remote' },
  })
  assert.equal(denied.ok, false)
  assert.deepEqual(lookups, [])
  assert.deepEqual(await call('account-avatars', request), {
    [genshinId]: avatar,
    [railId]: avatar,
  })
  assert.deepEqual(lookups, ['10'])
  assert.equal(roleLookups, 0)
  assert.deepEqual(
    await call('account-status', { ids: [genshinId, railId], includeAvatar: false }),
    {
      [genshinId]: { state: 'valid' },
      [railId]: { state: 'valid' },
    },
  )
  assert.deepEqual(lookups, ['10'])
  assert.equal(roleLookups, 1)
  assert.deepEqual(await call('account-status', { ids: [genshinId] }), {
    [genshinId]: { state: 'valid', avatarUrl: avatar },
  })
  assert.deepEqual(lookups, ['10', '10'])

  result = null
  assert.deepEqual(await call('account-avatars', request), {})
  const includeMissing = { ...request, includeMissing: true } as const
  assert.deepEqual(await call('account-avatars', includeMissing), {
    [genshinId]: null,
    [railId]: null,
    [unlinkedId]: null,
  })
  result = new Error('Avatar lookup failed')
  assert.deepEqual(await call('account-avatars', includeMissing), { [unlinkedId]: null })
  const offline = fixture(await call('archive', null))
  assert.deepEqual(await offline.call('account-avatars', includeMissing), {})
})

test('reports when an already-loaded Host does not recognize a new endpoint', async () => {
  const { handler } = fixture()
  const addedEndpoints = [
    'login-methods',
    'account-avatars',
    'account-status',
    'delete-account',
    'refresh-progress',
  ]
  const call = connectHub({
    call: (_channel, endpoint, payload, transport = signal) =>
      handler(
        addedEndpoints.includes(endpoint) ||
          (endpoint === 'login' && (payload as { action: string }).action === 'reauth')
          ? 'unknown'
          : endpoint,
        payload,
        transport,
        { principal: { kind: 'owner' } },
      ),
  })
  assert.deepEqual(await call('archive', null), [])
  await assert.rejects(call('login-methods', null), { code: 'login-host-outdated' })
  await assert.rejects(call('account-avatars', { ids: [genshinId] }), {
    code: 'login-host-outdated',
  })
  await assert.rejects(call('account-status', { ids: [genshinId] }), {
    code: 'login-host-outdated',
  })
  await assert.rejects(call('delete-account', { id: genshinId }), { code: 'login-host-outdated' })
  await assert.rejects(
    call('refresh-progress', { requestId: '87e2ec02-94bb-41a8-a69e-7f2a82512af0' }),
    { code: 'login-host-outdated' },
  )
  await assert.rejects(call('login', { action: 'reauth', method: 'qr', target: genshinId }), {
    code: 'login-host-outdated',
  })
  await assert.rejects(call('export', { game: 'genshin', ids: [] }), { code: 'invalid-request' })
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
