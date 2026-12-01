import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { accountId, type Account, type AccountId } from '../src/archive.js'
import { GachaError } from '../src/bridge.js'
import { createArchiveStore } from '../src/host/archive-store.js'
import { saveGrant, type CredentialRecord, type HostCredentials } from '../src/host/credentials.js'
import { createLoginHandler, loginRequestSchema } from '../src/host/login.js'
import type { LoginProvider, ProviderStep } from '../src/host/login-provider.js'
import { MihoyoRequestError } from '../src/host/mihoyo.js'
import type { LoginRequest, LoginRole } from '../src/login.js'

const uid = '100000001'
const role: LoginRole = {
  game: 'genshin',
  uid,
  region: 'cn_gf01',
  regionName: 'Fixture region',
  nickname: 'Fixture role',
}
const qr = { status: 'qr', url: 'https://user.mihoyo.com/fixture', scanned: false } as const
const session = { aid: '10', mid: 'fixture-mid', stoken: 'fixture-token' }
const roles = { view: { status: 'roles', roles: [role] }, session } as const

function memoryCredentials(): HostCredentials {
  const data = new Map<string, CredentialRecord>()
  return {
    async listRecords() {
      return Array.from(data, ([key, { kind }]) => ({ key, kind }))
    },
    async readRecord(key) {
      return data.get(key)
    },
    async modifyRecord(key, mutate) {
      const record = await mutate(data.get(key))
      if (record) data.set(key, record)
      return data.get(key)
    },
  }
}

function fixture(
  provider?: LoginProvider,
  initial?: Account,
  credentials = memoryCredentials(),
  readAvatar?: Parameters<typeof createLoginHandler>[3],
) {
  const data = new Map<AccountId, Account>(initial ? [[initial.id, initial]] : [])
  const store = createArchiveStore({
    entries: () => data.entries(),
    get: (key) => data.get(key),
    async put(key, value) {
      data.set(key, value)
    },
    async delete(key) {
      return data.delete(key)
    },
  })
  const lifetime = new AbortController()
  const login = createLoginHandler(
    Promise.resolve(provider),
    lifetime.signal,
    credentials,
    readAvatar,
  )
  const request = (input: LoginRequest, signal = new AbortController().signal) =>
    login.run(loginRequestSchema.parse(input), store, signal)
  return { request, login, store, lifetime, credentials }
}

test('validates credential inputs and leaves login unavailable without an adapter', async () => {
  const startSms = { action: 'start', method: 'sms', phone: ' +86 13800138000 ' } as const
  assert.deepEqual(loginRequestSchema.parse(startSms), { ...startSms, phone: '13800138000' })
  assert.equal(loginRequestSchema.safeParse({ ...startSms, phone: '1234' }).success, false)
  assert.equal(loginRequestSchema.safeParse({ ...startSms, game: 'overview' }).success, false)
  const multiline = { action: 'start', method: 'cookie', cookie: 'a=b\r\nother=x' } as const
  assert.deepEqual(loginRequestSchema.parse(multiline), multiline)
  assert.equal(
    loginRequestSchema.safeParse({ ...multiline, cookie: 'a=b\0other=x' }).success,
    false,
  )
  const reauth = { action: 'reauth', method: 'qr', target: accountId(role.game, uid) } as const
  assert.deepEqual(loginRequestSchema.parse(reauth), reauth)
  assert.equal(loginRequestSchema.safeParse({ ...reauth, target: 'genshin_0' }).success, false)
  assert.equal(loginRequestSchema.safeParse({ ...reauth, method: 'shared' }).success, false)
  const { request, login, store } = fixture()
  assert.deepEqual(await login.methods(), [])
  await assert.rejects(request(startSms), { code: 'login-unavailable' })
  assert.deepEqual(store.list(), [])
})

test('checks saved credentials once per publisher account and returns safe failure details', async (t) => {
  const calls: string[] = []
  const avatars: string[] = []
  const rail: LoginRole = { ...role, game: 'star-rail', region: 'prod_gf_cn' }
  const unlinked = { ...role, uid: '20' }
  const failing = { ...role, uid: '30' }
  const missing = { ...role, uid: '40' }
  const avatarUrl = 'https://bbs-static.miyoushe.com/avatar/fixture.png'
  let expired = false
  let failure: Error = new GachaError('rate-limit', {
    cause: new MihoyoRequestError('retcode', -110),
  })
  const { login, lifetime, credentials } = fixture(
    {
      start: async () => assert.fail('status check started a new sign-in'),
      async listRoles(current) {
        calls.push(current.aid)
        if (current.aid === '30') throw failure
        if (expired) throw new GachaError('invalid-credentials')
        return [role, rail]
      },
      openHistory: async () => assert.fail('status check started a history refresh'),
    },
    undefined,
    memoryCredentials(),
    async (aid) => {
      avatars.push(aid)
      if (aid === '30') throw new Error('avatar service unavailable')
      return avatarUrl
    },
  )
  t.after(() => lifetime.abort())
  const signal = lifetime.signal
  await saveGrant(
    credentials,
    { publisher: 'miyoushe', session, roles: [role, rail, unlinked] },
    signal,
  )
  await saveGrant(
    credentials,
    {
      publisher: 'miyoushe',
      session: { ...session, aid: '30' },
      roles: [failing],
    },
    signal,
  )
  const id = accountId(role.game, role.uid)
  const railId = accountId(rail.game, rail.uid)
  const unlinkedId = accountId(unlinked.game, unlinked.uid)
  const failingId = accountId(failing.game, failing.uid)
  const missingId = accountId(missing.game, missing.uid)
  assert.deepEqual(
    await login.accountStatus([id, railId, unlinkedId, failingId, missingId, id], signal),
    {
      [id]: { state: 'valid', avatarUrl },
      [railId]: { state: 'valid', avatarUrl },
      [unlinkedId]: { state: 'missing', errorCode: 'no-account', avatarUrl },
      [failingId]: {
        state: 'error',
        errorCode: 'rate-limit',
        requestError: { kind: 'retcode', code: -110 },
      },
      [missingId]: { state: 'missing' },
    },
  )
  assert.deepEqual(calls, ['10', '30'])
  assert.deepEqual(avatars, ['10', '30'])
  failure = new Error('Request failed', { cause: session })
  assert.deepEqual(await login.accountStatus([failingId], signal), {
    [failingId]: { state: 'error', errorCode: 'login-failed' },
  })
  expired = true
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.deepEqual(await login.accountStatus([id], signal), {
      [id]: { state: 'expired', errorCode: 'invalid-credentials', avatarUrl },
    })
  }
  expired = false
  assert.deepEqual(await login.accountStatus([id], signal), { [id]: { state: 'valid', avatarUrl } })
  const saved = await credentials.readRecord('gacha-hub/miyoushe-10')
  assert.deepEqual(saved, {
    kind: 'grant',
    payload: { publisher: 'miyoushe', session, roles: [role, rail, unlinked] },
  })
})

test('only verified role IDs can save and existing archives keep their fields', async (t) => {
  const secret = 'fixture-session-secret'
  const existing: Account = {
    id: accountId(role.game, uid),
    game: role.game,
    uid,
    player: 'Existing owner',
    alias: 'Existing alias',
    timezone: 8,
    lang: 'zh-cn',
    lastSync: '2025-08-01T03:04:00.000Z',
    records: [{ pool: '301', id: '1', itemId: '1234', time: '2025-08-01T03:04:00.000Z' }],
  }
  const provider: LoginProvider = {
    async start(input) {
      assert.deepEqual(input, { action: 'start', method: 'cookie', cookie: `stoken=${secret}` })
      const view = {
        status: 'roles',
        roles: [{ ...role, stoken: secret }],
        cookie: secret,
      } as const
      return { view, session }
    },
  }
  const { request, login, store, lifetime } = fixture(provider, existing)
  t.after(() => lifetime.abort())
  assert.deepEqual(await login.methods(), ['qr', 'sms', 'cookie'])
  const progress = await request({ action: 'start', method: 'cookie', cookie: `stoken=${secret}` })
  assert.equal(progress.status, 'roles')
  assert.deepEqual(progress.roles, [role])
  assert.doesNotMatch(JSON.stringify(progress), /fixture-session-secret/)
  const save = {
    action: 'save',
    id: progress.id,
    game: role.game,
    uid,
    player: 'New owner',
  } as const
  await assert.rejects(request({ ...save, uid: '100000002' }), { code: 'invalid-request' })
  await assert.rejects(request({ ...save, game: 'star-rail' }), { code: 'invalid-request' })
  assert.deepEqual(await request(save), { status: 'saved', account: existing, updated: true })
  assert.deepEqual(store.list(), [existing])
  await assert.rejects(request(save), { code: 'login-expired' })
})

test('limits immediate and resumed login roles to the originating game', async (t) => {
  const railRole: LoginRole = { ...role, game: 'star-rail', region: 'prod_gf_cn' }
  const bothRoles = { view: { status: 'roles', roles: [role, railRole] }, session } as const
  const { request, store, lifetime } = fixture({
    async start(input) {
      if (input.method === 'cookie') return bothRoles
      return { view: qr, resume: async () => bothRoles }
    },
  })
  t.after(() => lifetime.abort())
  const cookie = { action: 'start', method: 'cookie', cookie: 'fixture=value' } as const
  const overview = await request(cookie)
  assert.equal(overview.status, 'roles')
  assert.deepEqual(overview.roles, [role, railRole])

  const genshin = await request({ ...cookie, game: 'genshin' })
  assert.equal(genshin.status, 'roles')
  assert.deepEqual(genshin.roles, [role])

  const started = await request({ action: 'start', method: 'qr', game: 'star-rail' })
  assert.equal(started.status, 'qr')
  const starRail = await request({ action: 'poll', id: started.id })
  assert.equal(starRail.status, 'roles')
  assert.deepEqual(starRail.roles, [railRole])

  const save = { action: 'save', uid, player: 'Fixture player' } as const
  await assert.rejects(request({ ...save, id: genshin.id, game: 'star-rail' }), {
    code: 'invalid-request',
  })
  await assert.rejects(request({ ...save, id: starRail.id, game: 'genshin' }), {
    code: 'invalid-request',
  })
  assert.equal((await request({ ...save, id: genshin.id, game: 'genshin' })).status, 'saved')
  assert.equal((await request({ ...save, id: starRail.id, game: 'star-rail' })).status, 'saved')
  assert.deepEqual(
    store
      .list()
      .map(({ id }) => id)
      .sort(),
    [accountId('genshin', uid), accountId('star-rail', uid)],
  )
})

test('ends a game-scoped login when the user has roles only for another game', async (t) => {
  const { request, store, lifetime } = fixture({
    async start() {
      return { view: qr, resume: async () => roles }
    },
  })
  t.after(() => lifetime.abort())
  const started = await request({ action: 'start', method: 'qr', game: 'star-rail' })
  assert.equal(started.status, 'qr')
  const poll = { action: 'poll', id: started.id } as const
  await assert.rejects(request(poll), { code: 'no-account' })
  await assert.rejects(request(poll), { code: 'login-expired' })
  assert.deepEqual(store.list(), [])
})

test('reauthenticates one existing account and preserves its history and metadata', async (t) => {
  const target = accountId(role.game, uid)
  const other = { ...role, uid: '100000002' }
  const rail: LoginRole = { ...role, game: 'star-rail', region: 'prod_gf_cn' }
  const existing: Account = {
    id: target,
    game: role.game,
    uid,
    player: 'Existing owner',
    alias: 'Existing alias',
    timezone: 8,
    lastSync: '2025-08-01T03:04:00.000Z',
    historyHeads: { '301': '2' },
    records: [{ pool: '301', id: '1', itemId: '1234', time: '2025-08-01T03:04:00.000Z' }],
  }
  const replacement = { ...session, stoken: 'replacement' }
  const key = 'gacha-hub/miyoushe-10'
  const { request, store, lifetime, credentials } = fixture(
    {
      async start(input) {
        assert.equal(input.action, 'start')
        assert.equal(input.game, role.game)
        assert.equal('target' in input, false)
        if (input.method === 'cookie') {
          return { view: { status: 'roles', roles: [other, rail] }, session: replacement }
        }
        return {
          view: qr,
          resume: async () => ({
            view: { status: 'roles', roles: [other, role, rail] },
            session: replacement,
          }),
        }
      },
    },
    existing,
  )
  t.after(() => lifetime.abort())
  await saveGrant(credentials, { publisher: 'miyoushe', session, roles: [role] }, lifetime.signal)
  const before = await credentials.readRecord(key)
  await assert.rejects(
    request({ action: 'reauth', method: 'qr', target: accountId(other.game, other.uid) }),
    { code: 'no-account' },
  )
  await assert.rejects(
    request({ action: 'reauth', method: 'cookie', cookie: 'fixture=value', target }),
    { code: 'login-account-mismatch' },
  )
  const started = await request({ action: 'reauth', method: 'qr', target })
  assert.equal(started.status, 'qr')
  const progress = await request({ action: 'poll', id: started.id })
  assert.equal(progress.status, 'roles')
  assert.deepEqual(progress.roles, [role])
  const save = {
    action: 'save',
    id: progress.id,
    game: role.game,
    uid,
    player: 'New owner',
  } as const
  await assert.rejects(request({ ...save, uid: other.uid }), { code: 'invalid-request' })
  await assert.rejects(request({ ...save, game: rail.game }), { code: 'invalid-request' })
  assert.deepEqual(await credentials.readRecord(key), before)
  const edited = await store.edit({ id: target, alias: 'Edited while signing in' }, lifetime.signal)
  assert.deepEqual(await request(save), { status: 'saved', account: edited, updated: true })
  assert.deepEqual(store.list(), [{ ...existing, alias: edited.alias }])
  assert.deepEqual(await credentials.readRecord(key), {
    kind: 'grant',
    payload: { publisher: 'miyoushe', session: replacement, roles: [other, role, rail] },
  })
})

test('ends a reauthentication flow after a mismatched role or deletion of the target account', async (t) => {
  const target = accountId(role.game, uid)
  let discovered = [{ ...role, uid: '100000002' }]
  const { request, store, lifetime, credentials } = fixture({
    async start() {
      return {
        view: qr,
        resume: async () => ({ view: { status: 'roles', roles: discovered }, session }),
      }
    },
  })
  t.after(() => lifetime.abort())
  await store.merge(role.game, { uid, timezone: 8, records: [] }, '', lifetime.signal)
  const first = await request({ action: 'reauth', method: 'qr', target })
  assert.equal(first.status, 'qr')
  const poll = { action: 'poll', id: first.id } as const
  await assert.rejects(request(poll), { code: 'login-account-mismatch' })
  await assert.rejects(request(poll), { code: 'login-expired' })

  discovered = [role]
  const second = await request({ action: 'reauth', method: 'qr', target })
  assert.equal(second.status, 'qr')
  assert.equal((await request({ ...poll, id: second.id })).status, 'roles')
  await store.delete(target, lifetime.signal)
  await assert.rejects(
    request({ action: 'save', id: second.id, game: role.game, uid, player: '' }),
    { code: 'no-account' },
  )
  assert.deepEqual(await credentials.listRecords(), [])
  assert.deepEqual(store.list(), [])
})

test('shares a publisher grant across games and restarts and refreshes only its verified UIDs', async (t) => {
  const rail: LoginRole = { ...role, uid: '88888', game: 'star-rail', region: 'prod_gf_cn' }
  const other: LoginRole = { ...role, uid: rail.uid }
  let loginCalls = 0
  const provider: LoginProvider = {
    async start() {
      loginCalls++
      return { ...roles, view: { status: 'roles', roles: [role, rail] } }
    },
    async openHistory(actualSession, actualRole) {
      assert.deepEqual(actualSession, session)
      assert.deepEqual(actualRole, rail)
      return async () => ({ list: [] })
    },
  }
  const first = fixture(provider)
  t.after(() => first.lifetime.abort())
  const progress = await first.request({ action: 'start', game: 'genshin', method: 'qr' })
  assert.equal(progress.status, 'roles')
  assert.deepEqual(progress.roles, [role])
  assert.deepEqual(await first.credentials.listRecords(), [])
  const save = { action: 'save', player: 'Owner' } as const
  const saved = await first.request({ ...save, id: progress.id, game: role.game, uid: role.uid })
  assert.equal(saved.status, 'saved')
  assert.deepEqual(await first.credentials.listRecords(), [
    { key: 'gacha-hub/miyoushe-10', kind: 'grant' },
  ])
  first.lifetime.abort()

  const second = fixture(provider, saved.account, first.credentials)
  t.after(() => second.lifetime.abort())
  const signal = second.lifetime.signal
  // Old and imported archives can already exist under another game's identical UID.
  await second.store.merge(other.game, { uid: other.uid, timezone: 8, records: [] }, '', signal)
  await second.store.merge(rail.game, { uid: rail.uid, timezone: 8, records: [] }, '', signal)
  assert.deepEqual(await second.login.refreshAccounts(second.store), [
    saved.account.id,
    accountId(rail.game, rail.uid),
  ])
  assert.deepEqual(await second.login.methods(), ['shared', 'qr', 'sms', 'cookie'])
  const shared = await second.request({ action: 'shared', game: 'star-rail' })
  assert.equal(shared.status, 'roles')
  assert.deepEqual(shared.roles, [rail])
  assert.doesNotMatch(JSON.stringify(shared), /stoken|fixture-token|fixture-mid/)
  await assert.rejects(
    second.request({ ...save, id: shared.id, game: other.game, uid: other.uid }),
    { code: 'invalid-request' },
  )
  const added = await second.request({ ...save, id: shared.id, game: rail.game, uid: rail.uid })
  assert.equal(added.status, 'saved')
  assert.equal(typeof (await second.login.openHistory(added.account, signal)), 'function')
  const unverified = second.store.get(accountId(other.game, other.uid))
  assert.ok(unverified)
  await assert.rejects(second.login.openHistory(unverified, signal), {
    code: 'invalid-credentials',
  })
  assert.doesNotMatch(JSON.stringify(second.store.list()), /stoken|fixture-token|fixture-mid/)
  assert.equal(loginCalls, 1)
})

test('adding the same account with another login method replaces only its publisher grant', async (t) => {
  const rail: LoginRole = { ...role, game: 'star-rail', region: 'prod_gf_cn' }
  const extraRole: LoginRole = { ...rail, uid: '88888' }
  const separateAccount = { ...session, aid: '20', stoken: 'other-token' }
  const replacement = { ...session, stoken: 'replacement' }
  let terminal: ProviderStep = { ...roles, view: { status: 'roles', roles: [role, rail] } }
  const calls: string[] = []
  const { request, login, lifetime, credentials } = fixture({
    async start() {
      return terminal
    },
    async openHistory(grant) {
      calls.push(grant.stoken)
      return async () => ({ list: [] })
    },
  })
  t.after(() => lifetime.abort())
  const save = async (selected: LoginRole, start: Extract<LoginRequest, { action: 'start' }>) => {
    const progress = await request(start)
    assert.equal(progress.status, 'roles')
    const saved = await request({
      action: 'save',
      id: progress.id,
      game: selected.game,
      uid: selected.uid,
      player: '',
    })
    assert.equal(saved.status, 'saved')
    return saved
  }
  const qrStart = { action: 'start', method: 'qr' } as const
  const first = await save(role, qrStart)
  const pending = await request({ action: 'shared', game: 'star-rail' })
  assert.equal(pending.status, 'roles')
  terminal = { view: { status: 'roles', roles: [extraRole] }, session: separateAccount }
  const second = await save(extraRole, qrStart)
  terminal = { ...roles, session: replacement }
  const updated = await save(role, { action: 'start', method: 'cookie', cookie: 'fixture=value' })
  assert.deepEqual(updated, { ...first, updated: true })
  await assert.rejects(
    request({ action: 'save', id: pending.id, game: rail.game, uid: rail.uid, player: '' }),
    { code: 'invalid-credentials' },
  )
  assert.equal((await credentials.listRecords()).length, 2)
  await login.openHistory(first.account, lifetime.signal)
  await login.openHistory(second.account, lifetime.signal)
  assert.deepEqual(calls, [replacement.stoken, separateAccount.stoken])
})

test('saving credentials can be retried before the account is added; a missing Host store disables login', async (t) => {
  const provider: LoginProvider = { start: async () => roles }
  const credentials = memoryCredentials()
  let writable = false
  const { request, lifetime, store } = fixture(provider, undefined, {
    ...credentials,
    modifyRecord(key, mutate) {
      if (!writable) throw new Error('store unavailable')
      return credentials.modifyRecord(key, mutate)
    },
  })
  t.after(() => lifetime.abort())
  const start = { action: 'start', method: 'qr' } as const
  const offline = createLoginHandler(Promise.resolve(provider), lifetime.signal)
  assert.deepEqual(await offline.methods(), [])
  await assert.rejects(offline.run(start, store, lifetime.signal), { code: 'login-unavailable' })
  const flow = await request(start)
  assert.equal(flow.status, 'roles')
  const save = { action: 'save', id: flow.id, game: role.game, uid, player: '' } as const
  await assert.rejects(request(save))
  assert.deepEqual(store.list(), [])
  writable = true
  assert.equal((await request(save)).status, 'saved')
})

test('keeps login retryable when a selected user has been removed', async (t) => {
  const { request, credentials, store, lifetime } = fixture({ start: async () => roles })
  t.after(() => lifetime.abort())
  const flow = await request({ action: 'start', method: 'qr' })
  assert.equal(flow.status, 'roles')
  const save = { action: 'save', id: flow.id, game: role.game, uid, knownUser: true } as const
  await assert.rejects(request({ ...save, player: 'Deleted legacy user' }), {
    code: 'user-not-found',
  })
  assert.deepEqual(await credentials.listRecords(), [])
  assert.deepEqual(store.list(), [])
  const saved = await request({ ...save, player: null })
  assert.equal(saved.status, 'saved')
  assert.equal(saved.account.player, null)
})

test('only reads its own publisher grants and leaves login available to repair an invalid grant', async (t) => {
  const data = memoryCredentials()
  const mismatch = { publisher: 'miyoushe', session: { ...session, aid: '99' }, roles: [role] }
  await data.modifyRecord('another-plugin/store', async () => ({ kind: 'grant', payload: null }))
  await data.modifyRecord('gacha-hub/miyoushe-10', async () => ({
    kind: 'grant',
    payload: mismatch,
  }))
  const credentials: HostCredentials = {
    ...data,
    readRecord(key) {
      assert.equal(key, 'gacha-hub/miyoushe-10')
      return data.readRecord(key)
    },
  }
  const { request, login, lifetime } = fixture({ start: async () => roles }, undefined, credentials)
  t.after(() => lifetime.abort())
  assert.deepEqual(await login.methods(), ['qr', 'sms', 'cookie'])
  await assert.rejects(request({ action: 'shared' }), { code: 'no-account' })
  const progress = await request({ action: 'start', method: 'qr' })
  assert.equal(progress.status, 'roles')
  await request({ action: 'save', id: progress.id, game: role.game, uid: role.uid, player: '' })
  assert.deepEqual(await login.methods(), ['shared', 'qr', 'sms', 'cookie'])
})

test('shared login discovers newly bound roles, including when a different publisher account has expired', async (t) => {
  const data = memoryCredentials()
  const healthy = { ...session, aid: '20' }
  const rail: LoginRole = { ...role, uid: '555', game: 'star-rail', region: 'prod_gf_cn' }
  let requests = 0
  let writes = 0
  const { request, login, store, lifetime } = fixture(
    {
      start: async () => assert.fail('shared login started a new sign-in'),
      async listRoles(grant) {
        requests++
        if (grant.aid === session.aid) throw new GachaError('invalid-credentials')
        return [role, rail]
      },
      openHistory: async () => async () => ({ list: [] }),
    },
    undefined,
    {
      ...data,
      modifyRecord(key, mutate) {
        writes++
        return data.modifyRecord(key, mutate)
      },
    },
  )
  t.after(() => lifetime.abort())
  await saveGrant(
    data,
    { publisher: 'miyoushe', session, roles: [{ ...role, uid: '777' }] },
    lifetime.signal,
  )
  await saveGrant(data, { publisher: 'miyoushe', session: healthy, roles: [role] }, lifetime.signal)
  await store.merge(rail.game, { uid: rail.uid, timezone: 8, records: [] }, '', lifetime.signal)
  assert.deepEqual(await login.refreshAccounts(store), [])
  assert.equal(requests, 0)
  const first = await request({ action: 'shared', game: 'star-rail' })
  assert.equal(first.status, 'roles')
  assert.deepEqual(first.roles, [rail])
  assert.deepEqual(await login.refreshAccounts(store), [accountId(rail.game, rail.uid)])
  assert.equal(requests, 2)
  assert.equal(writes, 2)
  const second = await request({ action: 'shared' })
  assert.equal(second.status, 'roles')
  assert.deepEqual(second.roles, [role, rail])
  assert.equal(writes, 2)
})

test('a delayed role lookup cannot overwrite a newer login or save roles after cancellation', async (t) => {
  const data = memoryCredentials()
  let waiting = Promise.withResolvers<void>()
  let response = Promise.withResolvers<readonly LoginRole[]>()
  const { request, lifetime } = fixture(
    {
      start: async () => roles,
      listRoles() {
        waiting.resolve()
        return response.promise
      },
    },
    undefined,
    data,
  )
  t.after(() => lifetime.abort())
  const initial = { publisher: 'miyoushe', session, roles: [role] } as const
  await saveGrant(data, { ...initial, roles: [role] }, lifetime.signal)
  const pending = request({ action: 'shared' })
  await waiting.promise
  const freshRole = { ...role, uid: '999' }
  const current = {
    ...initial,
    session: { ...session, stoken: 'reauthenticated' },
    roles: [freshRole],
  }
  await saveGrant(data, current, lifetime.signal)
  response.resolve([{ ...role, uid: '333' }])
  const shared = await pending
  assert.equal(shared.status, 'roles')
  assert.deepEqual(shared.roles, [freshRole])
  const key = 'gacha-hub/miyoushe-10'
  assert.deepEqual(await data.readRecord(key), { kind: 'grant', payload: current })
  waiting = Promise.withResolvers<void>()
  response = Promise.withResolvers<readonly LoginRole[]>()
  const controller = new AbortController()
  const cancelled = request({ action: 'shared' }, controller.signal)
  await waiting.promise
  controller.abort()
  response.resolve([])
  await assert.rejects(cancelled, { name: 'AbortError' })
  assert.deepEqual(await data.readRecord(key), { kind: 'grant', payload: current })
})

test('only accepts the current SMS challenge and rate-limits sending more codes', async (t) => {
  const storeStep: ProviderStep = {
    view: { status: 'sms' },
    async resume(input) {
      assert.equal(input.action, 'verify')
      if (input.code !== '123456') throw new GachaError('invalid-credentials')
      return roles
    },
  }
  const proof = {
    geetest_challenge: 'fixture',
    geetest_validate: 'fixture',
    geetest_seccode: 'fixture',
  }
  const { request, store, lifetime } = fixture({
    async start() {
      return {
        view: {
          status: 'challenge',
          challenge: { version: 3, id: 'fixture', challenge: 'fixture' },
        },
        async resume(input) {
          assert.deepEqual(input, { action: 'challenge', proof })
          return storeStep
        },
      }
    },
  })
  t.after(() => lifetime.abort())
  const start = { action: 'start', method: 'sms', phone: '13800138000' } as const
  const started = await request(start)
  assert.equal(started.status, 'challenge')
  const { id } = started
  await assert.rejects(request({ ...start, phone: '13900139000' }), { code: 'rate-limit' })
  await assert.rejects(request({ action: 'verify', id, code: '123456' }), {
    code: 'invalid-request',
  })
  await assert.rejects(
    request({
      action: 'challenge',
      id,
      proof: {
        lot_number: 'fixture',
        captcha_output: 'fixture',
        pass_token: 'fixture',
        gen_time: '1',
      },
    }),
    { code: 'invalid-request' },
  )
  assert.deepEqual(await request({ action: 'challenge', id, proof }), { status: 'sms', id })
  await assert.rejects(request({ action: 'verify', id, code: '654321' }), {
    code: 'invalid-credentials',
  })
  assert.deepEqual(await request({ action: 'verify', id, code: '123456' }), { ...roles.view, id })
  const saved = await request({ action: 'save', id, game: role.game, uid, player: 'New owner' })
  assert.equal(saved.status, 'saved')
  assert.equal(saved.account.player, 'New owner')
  assert.deepEqual(store.list(), [saved.account])
})

test('serializes QR polls and aborts active operations when the flow is cancelled', async (t) => {
  const pending = Promise.withResolvers<ProviderStep>()
  let providerSignal: AbortSignal | undefined
  const step: ProviderStep = {
    view: qr,
    resume(input, signal) {
      assert.deepEqual(input, { action: 'poll' })
      providerSignal = signal
      return pending.promise
    },
  }
  const { request, store, lifetime } = fixture({ start: async () => step })
  t.after(() => lifetime.abort())
  const started = await request({ action: 'start', method: 'qr' })
  assert.equal(started.status, 'qr')
  const { id } = started
  const poll = { action: 'poll', id } as const
  const active = request(poll)
  await setImmediate()
  await assert.rejects(request(poll), { code: 'rate-limit' })
  assert.deepEqual(await request({ action: 'cancel', id }), { status: 'cancelled' })
  assert.equal(providerSignal?.aborted, true)
  pending.resolve(roles)
  await assert.rejects(active, { code: 'login-expired' })
  await assert.rejects(request(poll), { code: 'login-expired' })
  assert.deepEqual(store.list(), [])
})

test('discards mismatched provider output and scrubs provider errors', async (t) => {
  let calls = 0
  const { request, store, lifetime, login } = fixture({
    async start() {
      calls++
      if (calls === 1) throw new Error('fixture-token-must-stay-in-host')
      if (calls === 3) return { view: { status: 'roles', roles: [] } }
      return {
        view: { ...qr, url: 'data:fixture-token-must-stay-in-host' },
        async resume() {
          return roles
        },
      }
    },
  })
  t.after(() => lifetime.abort())
  const start = { action: 'start', method: 'qr' } as const
  await assert.rejects(request(start), { code: 'login-failed', message: 'login-failed' })
  await assert.rejects(request(start), { code: 'login-failed', message: 'login-failed' })
  await assert.rejects(request(start), { code: 'no-account' })
  assert.deepEqual(store.list(), [])
  lifetime.abort()
  assert.deepEqual(await login.methods(), [])
  await assert.rejects(request(start), { name: 'AbortError' })
  assert.equal(calls, 3)
})
