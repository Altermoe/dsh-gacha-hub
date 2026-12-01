import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { Context, Service } from '@deepseek-ai/cordis'
import type { Account } from '../src/archive.js'
import { channel } from '../src/bridge.js'
import type { HostCredentials } from '../src/host/credentials.js'
import type { Handler } from '../src/host/hub.js'
import { loadLoginProvider } from '../src/host/login-provider.js'
import { apply, Config, name } from '../src/index.js'

test('exports the stable plugin name', () => {
  assert.equal(name, 'gacha-hub')
})

test('loads preferences in a profile without the optional Web services', async (t) => {
  const root = new Context()
  const plugin = root.plugin({ apply, Config })
  t.after(() => plugin.dispose())
  await plugin
})

test('keeps one owner RPC and the offline archive alive as credentials are mounted and removed', async (t) => {
  const root = new Context()
  const active = new Map<string, Handler>()
  let registrations = 0
  class Connection extends Service {
    constructor(scope: Context) {
      super(scope, 'connection')
    }
    get rpc() {
      return {
        handle: (path: string, handler: Handler) =>
          this.ctx.effect(() => {
            assert.equal(active.has(path), false)
            registrations++
            active.set(path, handler)
            return () => {
              active.delete(path)
            }
          }),
      }
    }
  }
  await root.plugin(Connection)
  root.provide('webServer', {})
  let account: Account = {
    id: 'genshin_12',
    game: 'genshin',
    uid: '12',
    alias: '',
    player: '',
    records: [],
    timezone: 8,
  }
  const writing = Promise.withResolvers<void>()
  const released = Promise.withResolvers<void>()
  let closes = 0
  root.provide('storageDomain', {
    async open() {
      return {
        table: () => ({
          entries: () => [[account.id, account]],
          get: () => account,
          async put(_id: string, value: Account) {
            writing.resolve()
            await released.promise
            account = value
          },
        }),
        async close() {
          closes++
        },
      }
    },
  })
  const plugin = root.plugin({ apply, Config })
  t.after(() => root.fiber.dispose())
  await plugin
  await setImmediate()
  const handler = active.get(channel)
  assert.ok(handler)
  const signal = new AbortController().signal
  const call = (endpoint: string, input: unknown = null, kind = 'owner') =>
    handler(endpoint, input, signal, { principal: { kind } })
  assert.deepEqual(await call('archive'), { ok: true, value: [account] })
  assert.deepEqual(await call('login-methods'), { ok: true, value: [] })
  assert.equal((await call('archive', null, 'guest')).ok, false)

  const listing = Promise.withResolvers<void>()
  const listed = Promise.withResolvers<void>()
  const role = {
    game: account.game,
    uid: account.uid,
    region: 'cn_gf01',
    regionName: '',
    nickname: '',
  }
  const credentials: HostCredentials = {
    async listRecords() {
      listing.resolve()
      await listed.promise
      return [{ key: 'gacha-hub/miyoushe-10', kind: 'grant' }]
    },
    async readRecord() {
      return {
        kind: 'grant',
        payload: {
          publisher: 'miyoushe',
          session: { aid: '10', mid: 'test-mid', stoken: 'test-token' },
          roles: [role],
        },
      }
    },
    async modifyRecord() {
      return undefined
    },
  }
  const mount = (scope: Context) => {
    scope.provide('credentials', credentials)
  }
  const online = root.plugin(mount)
  await online
  await setImmediate()
  const edited = { id: account.id, alias: 'First', player: '' }
  const write = call('save-account', edited)
  await writing.promise
  const queued = call('save-account', { ...edited, alias: 'Second' })
  // Public checkouts run the same lifecycle test with offline capabilities only.
  const pending = (await loadLoginProvider()) && call('login', { action: 'shared' })
  if (pending) await listing.promise
  await online.dispose()
  listed.resolve()
  released.resolve()
  if (pending) {
    const result = await pending
    assert.equal(result.ok, false)
  }
  assert.equal((await write).ok, true)
  assert.equal((await queued).ok, true)
  assert.equal(account.alias, 'Second')
  assert.deepEqual(await call('archive'), { ok: true, value: [account] })
  assert.deepEqual(await call('login-methods'), { ok: true, value: [] })

  const remounted = root.plugin(mount)
  await remounted
  await setImmediate()
  assert.equal(active.get(channel), handler)
  assert.equal(registrations, 1)
  assert.equal(closes, 0)
  if (pending) {
    assert.deepEqual(await call('login-methods'), {
      ok: true,
      value: ['shared', 'qr', 'sms', 'cookie'],
    })
  }
  await plugin.dispose()
  assert.equal(closes, 1)
  assert.equal(active.size, 0)
})

test('exposes validated live preferences with zero-configuration defaults', () => {
  const defaults = Config({})
  assert.equal(defaults.defaultPage.get(), 'overview')
  assert.equal(defaults.historyLimit.get(), 6)

  const options = Config({ defaultPage: 'star-rail', historyLimit: 3 })
  assert.equal(options.defaultPage.get(), 'star-rail')
  assert.equal(options.historyLimit.get(), 3)
  assert.throws(() => Config(JSON.parse('{"defaultPage":"unknown"}')))
  assert.throws(() => Config({ historyLimit: 0 }))
  assert.throws(() => Config({ historyLimit: 1.5 }))
  assert.throws(() => Config({ historyLimit: 51 }))
})
