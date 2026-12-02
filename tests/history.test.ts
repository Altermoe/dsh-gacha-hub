import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { accountId, poolTypes, type Account, type DrawRecord } from '../src/archive.js'
import { GachaError } from '../src/bridge.js'
import type { DiagnosticLogSnapshot } from '../src/diagnostics.js'
import { createArchiveStore } from '../src/host/archive-store.js'
import { readAccountHistory } from '../src/host/history.js'
import { createHubHandler } from '../src/host/hub.js'
import { createLoginHandler } from '../src/host/login.js'
import type { HistoryPageReader, LoginProvider } from '../src/host/login-provider.js'
import { games, type Game } from '../src/preferences.js'

const uid = '102350006'
const signal = new AbortController().signal
const owner = { principal: { kind: 'owner' } }
const lastSync = '2024-01-01T00:00:00.000Z'
const rawTime = '2024-09-01 02:30:00'
const time = '2024-08-31T18:30:00.000Z'
const row = (id: string, pool: string) => ({
  uid,
  id,
  gacha_type: pool,
  gacha_id: '1234',
  item_id: '14',
  time: rawTime,
})
const saved = (id: string, pool: string): DrawRecord => ({
  id,
  pool,
  itemId: '14',
  gachaId: '1234',
  time,
})
const account = (game: Game, records: DrawRecord[] = []): Account => ({
  id: accountId(game, uid),
  game,
  uid,
  records,
  lastSync,
  alias: 'Nickname',
  player: 'Player',
  timezone: 8,
})

test('full and incremental refresh traverse each game pool independently with lossless cursors', async () => {
  for (const game of games) {
    const [first, second] = poolTypes[game]
    const latest = '9300000000000000001'
    const before = '9300000000000000000'
    const newer = '9300000000000000002'
    const target = account(game, [saved(latest, first), saved(before, first)])
    for (const mode of ['full', 'incremental'] as const) {
      const calls: [string, string, number][] = []
      const { history } = await readAccountHistory(
        target,
        mode,
        async (pool, cursor, page) => {
          calls.push([pool, cursor, page])
          // A short page can still be followed by another page.
          if (pool === first && page === 1) return { list: [row(newer, pool)] }
          if (pool === first && page === 2) return { list: [row(latest, pool)] }
          if (pool === first && page === 3) return { list: [row(before, pool)] }
          if (pool === second && page === 1) return { list: [row('82', pool)] }
          return { list: [] }
        },
        signal,
      )
      assert.deepEqual(
        calls.filter(([, , page]) => page === 1).map(([pool]) => pool),
        poolTypes[game],
      )
      assert.deepEqual(
        calls.filter(([pool]) => pool === first).map(([, cursor]) => cursor),
        mode === 'incremental' ? ['0', newer] : ['0', newer, latest, before],
      )
      assert.deepEqual(
        calls.filter(([pool]) => pool === second).map(([, cursor]) => cursor),
        ['0', '82'],
      )
      assert.deepEqual(
        history.records.map(({ id }) => id),
        mode === 'full' ? [newer, latest, before, '82'] : [newer, latest, '82'],
      )
      assert.equal(history.records[0]?.time, time)
    }
  }
})

test('reads overlapping Genshin character banners once and accepts an empty verified role', async () => {
  const target = account('genshin', [saved('24', '400')])
  const { history, heads } = await readAccountHistory(
    target,
    'incremental',
    async (pool, _cursor, page) => ({
      list: ['301', '400'].includes(pool) && page === 1 ? [row('24', '400'), row('23', '301')] : [],
    }),
    signal,
  )
  assert.deepEqual(
    history.records.map(({ id, pool }) => [id, pool]),
    [
      ['24', '400'],
      ['23', '301'],
    ],
  )
  assert.deepEqual(heads, { '301': '24', '400': '24' })
  const next = { ...target, historyHeads: heads, records: [...history.records, saved('90', '301')] }
  await readAccountHistory(
    next,
    'incremental',
    async (pool, _cursor, page) => {
      assert.equal(page, 1, 'Both shared-banner queries must stop at their online checkpoint')
      return { list: ['301', '400'].includes(pool) ? [row('24', '400')] : [] }
    },
    signal,
  )
  assert.deepEqual(await readAccountHistory(target, 'full', async () => ({ list: [] }), signal), {
    history: { uid, timezone: 8, lang: 'zh-cn', records: [] },
    heads: {},
  })
})

function fixture(
  getPage: HistoryPageReader,
  hooks: { authorize?: () => Promise<void>; save?: () => Promise<void> } = {},
) {
  const initial = account('genshin', [saved('10', '100')])
  let current: Account | undefined = initial
  const store = createArchiveStore({
    entries: () => (current ? [[current.id, current]] : []),
    get: (id) => (id === current?.id ? current : undefined),
    async put(_id, next) {
      await hooks.save?.()
      current = next
    },
    async delete(id) {
      if (current?.id !== id) return false
      current = undefined
      return true
    },
  })
  const login = createLoginHandler(Promise.resolve(undefined), signal)
  const handle = createHubHandler(Promise.resolve(store), signal, () => ({
    signal,
    login: {
      ...login,
      async openHistory() {
        await hooks.authorize?.()
        return getPage
      },
    },
  }))
  const input = { id: initial.id, mode: 'full' }
  return {
    store,
    handle,
    input,
    current() {
      assert.ok(current)
      return current
    },
  }
}

function pause() {
  const reached = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  return {
    reached: reached.promise,
    resume: release.resolve,
    async wait() {
      reached.resolve()
      await release.promise
    },
  }
}

test('refreshes a client account without credentials and preserves full and incremental paging', async () => {
  for (const mode of ['incremental', 'full']) {
    const { store, current } = fixture(async () => assert.fail('Unexpected online history request'))
    const gamePath = '/mnt/d/Games/Genshin Impact'
    const cursors: string[] = []
    const provider: LoginProvider = {
      async start() {
        assert.fail('Unexpected login')
      },
      async openClientHistory(target, path) {
        assert.deepEqual(target, { game: 'genshin', uid })
        assert.equal(path, gamePath)
        return {
          market: 'global',
          lang: 'en-us',
          region: 'os_usa',
          async getPage(pool, id, page) {
            if (pool !== '100') return { list: [] }
            cursors.push(id)
            const next = ['11', '10', '9'][page - 1]
            return { list: next ? [row(next, pool)] : [] }
          },
        }
      },
    }
    const handle = createHubHandler(
      Promise.resolve(store),
      signal,
      undefined,
      Promise.resolve(provider),
    )
    const input = { id: current().id, mode, gamePath: ` ${gamePath} ` }
    assert.equal(
      (await handle('refresh-client', input, signal, { principal: { kind: 'guest' } })).ok,
      false,
    )
    assert.deepEqual(await handle('refresh-client', input, signal, owner), {
      ok: true,
      value: { added: mode === 'incremental' ? 1 : 2, duplicates: 1 },
    })
    assert.deepEqual(cursors, mode === 'incremental' ? ['0', '11'] : ['0', '11', '10', '9'])
    assert.equal(current().records.find(({ id }) => id === '11')?.time, '2024-09-01T07:30:00.000Z')
    assert.equal(current().alias, 'Nickname')
    assert.equal(current().player, 'Player')
    assert.deepEqual(current().historyHeads, { '100': '11' })
    const log = await handle('diagnostic-log', null, signal, owner)
    assert.ok(log.ok)
    const { entries } = log.value as DiagnosticLogSnapshot
    const [entry] = entries
    assert.ok(entry?.kind === 'operation')
    assert.equal(entry.operation, 'refresh-client')
    assert.equal(JSON.stringify(log).includes(gamePath), false)
  }
})

test('reports unavailable client refresh and cancels cache lookup before saving', async () => {
  const { store, current, input, handle } = fixture(async () => ({ list: [] }))
  const unavailable = await handle('refresh-client', input, signal, owner)
  assert.ok(!unavailable.ok)
  assert.equal(unavailable.error.code, 'client-refresh-unavailable')

  const initial = current()
  const locate = pause()
  const provider: LoginProvider = {
    async start() {
      assert.fail('Unexpected login')
    },
    async openClientHistory(_account, path, operation) {
      assert.equal(path, undefined)
      await locate.wait()
      operation.throwIfAborted()
      assert.fail('Expected cache lookup to be cancelled')
    },
  }
  const local = createHubHandler(
    Promise.resolve(store),
    signal,
    undefined,
    Promise.resolve(provider),
  )
  const requestId = randomUUID()
  const pending = local('refresh-client', { ...input, requestId }, signal, owner)
  await locate.reached
  assert.deepEqual(await local('refresh-progress', { requestId }, signal, owner), {
    ok: true,
    value: { stage: 'authorizing' },
  })
  assert.deepEqual(await local('refresh-progress', { requestId, cancel: true }, signal, owner), {
    ok: true,
    value: { stage: 'cancelling' },
  })
  locate.resume()
  const cancelled = await pending
  assert.ok(!cancelled.ok)
  assert.equal(cancelled.error.code, 'refresh-cancelled')
  assert.deepEqual(current(), initial)
})

test('reports authorization, pool and page progress, then lets the archive write finish', async () => {
  const authorize = pause()
  const nextPage = pause()
  const nextPool = pause()
  const save = pause()
  const [first, second] = poolTypes.genshin
  const totalPools = poolTypes.genshin.length
  const { handle, input } = fixture(
    async (pool, _id, page) => {
      if (pool === first && page === 1) return { list: [row('21', pool)] }
      if (pool === first && page === 2) await nextPage.wait()
      if (pool === second && page === 1) await nextPool.wait()
      return { list: [] }
    },
    { authorize: authorize.wait, save: save.wait },
  )
  const requestId = randomUUID()
  const progress = (cancel?: true) =>
    handle('refresh-progress', { requestId, cancel }, signal, owner)
  const pending = handle('refresh', { ...input, requestId }, signal, owner)

  await authorize.reached
  assert.deepEqual(await progress(), { ok: true, value: { stage: 'authorizing' } })
  const duplicate = await handle('refresh', { ...input, requestId }, signal, owner)
  assert.equal(duplicate.ok, false)
  assert.equal(duplicate.error.code, 'invalid-request')
  authorize.resume()
  await nextPage.reached
  assert.deepEqual(await progress(), {
    ok: true,
    value: { stage: 'fetching', pool: first, page: 2, completedPools: 0, totalPools },
  })

  nextPage.resume()
  await nextPool.reached
  assert.deepEqual(await progress(), {
    ok: true,
    value: { stage: 'fetching', pool: second, page: 1, completedPools: 1, totalPools },
  })

  nextPool.resume()
  await save.reached
  assert.deepEqual(await progress(true), { ok: true, value: { stage: 'saving' } })
  save.resume()
  assert.deepEqual(await pending, { ok: true, value: { added: 1, duplicates: 0 } })
  assert.deepEqual(await progress(), { ok: true, value: null })
})

test('only the owner can cancel a tracked refresh and no fetched pages are saved after cancellation', async () => {
  const nextPage = pause()
  const { handle, input, current } = fixture(async (pool, _id, page, operation) => {
    if (page === 1) return { list: [row('21', pool)] }
    await nextPage.wait()
    assert.equal(operation.aborted, true)
    return { list: [] }
  })
  const initial = current()
  const requestId = randomUUID()
  const pending = handle('refresh', { ...input, requestId }, signal, owner)
  await nextPage.reached

  const guest = { principal: { kind: 'remote' } }
  const guestResult = await handle('refresh-progress', { requestId, cancel: true }, signal, guest)
  assert.equal(guestResult.ok, false)
  assert.equal(guestResult.error.code, 'unavailable')
  assert.deepEqual(await handle('refresh-progress', { requestId }, signal, owner), {
    ok: true,
    value: {
      stage: 'fetching',
      pool: poolTypes.genshin[0],
      page: 2,
      completedPools: 0,
      totalPools: poolTypes.genshin.length,
    },
  })
  assert.deepEqual(await handle('refresh-progress', { requestId, cancel: true }, signal, owner), {
    ok: true,
    value: { stage: 'cancelling' },
  })
  nextPage.resume()
  const result = await pending
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'refresh-cancelled')
  assert.deepEqual(await handle('refresh-progress', { requestId }, signal, owner), {
    ok: true,
    value: null,
  })
  assert.deepEqual(current(), initial)

  const log = await handle('diagnostic-log', null, signal, owner)
  assert.ok(log.ok)
  const { entries } = log.value as DiagnosticLogSnapshot
  assert.equal(entries.length, 1)
  assert.equal(entries[0]?.kind, 'operation')
  assert.equal(entries[0]?.operation, 'refresh')
  assert.equal(entries[0]?.outcome, 'cancelled')
})

test('a failed or cancelled refresh discards every page and preserves the previous success time', async () => {
  for (const failure of ['uid', 'pool', 'row', 'cursor', 'rate-limit', 'cancel']) {
    const controller = new AbortController()
    const { input, handle, current } = fixture(async (pool, _cursor, page) => {
      if (page === 1) return { list: [row('21', pool)] }
      if (failure === 'cancel') controller.abort()
      if (failure === 'rate-limit') throw new GachaError('rate-limit')
      if (failure === 'uid') return { list: [], uid: '102350007' }
      if (failure === 'row') return { list: [{ ...row('20', pool), time: 'invalid' }] }
      if (failure === 'pool') return { list: [row('20', '302')] }
      return { list: [row('21', pool)] }
    })
    const initial = current()
    const result = await handle('refresh', input, controller.signal, owner)
    assert.equal(result.ok, false)
    assert.equal(
      result.error.code,
      failure === 'rate-limit'
        ? 'rate-limit'
        : failure === 'cancel'
          ? 'unavailable'
          : 'sync-failed',
    )
    assert.deepEqual(current(), initial)
  }
})

test('refresh merges into the latest archive after concurrent edits/imports and marks zero-addition successes', async () => {
  const started = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  const { store, handle, current, input } = fixture(async (pool, _id, page) => {
    started.resolve()
    await resume.promise
    return { list: pool === '301' && page === 1 ? [row('45', pool)] : [] }
  })
  const pending = handle('refresh', input, signal, owner)
  await started.promise
  await store.edit({ id: current().id, alias: 'Edited', player: 'New player' }, signal)
  await store.merge('genshin', { uid, timezone: 8, records: [saved('17', '100')] }, '', signal)
  resume.resolve()
  assert.deepEqual(await pending, { ok: true, value: { added: 1, duplicates: 0 } })
  assert.deepEqual(
    current().records.map(({ id }) => id),
    ['10', '17', '45'],
  )
  assert.deepEqual(current().historyHeads, { '301': '45' })
  assert.equal(current().alias, 'Edited')
  assert.equal(current().player, 'New player')
  assert.notEqual(current().lastSync, lastSync)
  assert.deepEqual(await handle('refresh', input, signal, owner), {
    ok: true,
    value: { added: 0, duplicates: 1 },
  })

  const empty = fixture(async () => ({ list: [] }))
  assert.deepEqual(await empty.handle('refresh', empty.input, signal, owner), {
    ok: true,
    value: { added: 0, duplicates: 0 },
  })
  assert.notEqual(empty.current().lastSync, lastSync)
})

test('a refresh from before deletion cannot recreate or change a re-added archive', async () => {
  const started = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  const { store, handle, input, current } = fixture(async (pool, _id, _page, signal) => {
    started.resolve()
    await resume.promise
    assert.equal(signal.aborted, true)
    return { list: [row('45', pool)] }
  })
  const pending = handle('refresh', input, signal, owner)
  await started.promise
  assert.deepEqual(await handle('delete-account', { id: input.id }, signal, owner), {
    ok: true,
    value: null,
  })
  assert.deepEqual(store.list(), [])
  await store.merge('genshin', { uid, timezone: 8, records: [saved('17', '100')] }, '', signal)
  resume.resolve()
  const result = await pending
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'no-account')
  assert.deepEqual(
    current().records.map(({ id }) => id),
    ['17'],
  )
  assert.equal(current().lastSync, undefined)
})

test('rejects unauthorized, missing-account and invalid-mode requests before reaching the provider', async () => {
  const { handle, input } = fixture(async () => assert.fail('Unexpected upstream request'))
  const guest = { principal: { kind: 'remote' } }
  for (const [ep, payload, peer, code] of [
    ['refresh', input, guest, 'unavailable'],
    ['refresh-progress', { requestId: 'invalid' }, owner, 'invalid-request'],
    ['refresh', { ...input, requestId: 'invalid' }, owner, 'invalid-request'],
    ['refresh-accounts', null, guest, 'unavailable'],
    ['refresh', { ...input, mode: 'other' }, owner, 'invalid-request'],
    ['refresh', { ...input, id: accountId('star-rail', uid) }, owner, 'no-account'],
  ] as const) {
    assert.deepEqual(await handle(ep, payload, signal, peer), {
      ok: false,
      error: { code, message: code, details: {} },
    })
  }
})
