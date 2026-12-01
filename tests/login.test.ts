import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { accountId, type Account, type AccountId } from '../src/archive.js'
import { GachaError } from '../src/bridge.js'
import { createArchiveStore } from '../src/host/archive-store.js'
import { createLoginHandler, loginRequestSchema } from '../src/host/login.js'
import type { LoginProvider, ProviderStep } from '../src/host/login-provider.js'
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
const roles = { view: { status: 'roles', roles: [role] } } as const

function fixture(provider?: LoginProvider, initial?: Account) {
  const data = new Map<AccountId, Account>(initial ? [[initial.id, initial]] : [])
  const store = createArchiveStore({
    entries: () => data.entries(),
    get: (key) => data.get(key),
    async put(key, value) {
      data.set(key, value)
    },
  })
  const lifetime = new AbortController()
  const login = createLoginHandler(Promise.resolve(provider), lifetime.signal)
  const request = (input: LoginRequest, signal = new AbortController().signal) =>
    login.run(loginRequestSchema.parse(input), store, signal)
  return { request, login, store, lifetime }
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
  const { request, login, store } = fixture()
  assert.deepEqual(await login.methods(), [])
  await assert.rejects(request(startSms), { code: 'login-unavailable' })
  assert.deepEqual(store.list(), [])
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
      return { view }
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
  assert.deepEqual(await request(save), { status: 'saved', account: existing })
  assert.deepEqual(store.list(), [existing])
  await assert.rejects(request(save), { code: 'login-expired' })
})

test('limits immediate and resumed login roles to the originating game', async (t) => {
  const railRole: LoginRole = { ...role, game: 'star-rail', region: 'prod_gf_cn' }
  const bothRoles = { view: { status: 'roles', roles: [role, railRole] } } as const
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
