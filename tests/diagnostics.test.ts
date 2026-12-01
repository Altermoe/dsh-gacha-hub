import assert from 'node:assert/strict'
import test from 'node:test'
import { connectHub } from '../src/client/bridge.js'
import { createArchiveStore } from '../src/host/archive-store.js'
import { createDiagnosticLog, startRequest } from '../src/host/diagnostics.js'
import { createHubHandler } from '../src/host/hub.js'

test('records recognized owner calls with safe context and leaves log reads out of the stream', async () => {
  const store = createArchiveStore({
    entries: () => [],
    get: () => undefined,
    put: async () => {},
    delete: async () => false,
  })
  const lifetime = new AbortController().signal
  const handler = createHubHandler(Promise.resolve(store), lifetime)
  const call = connectHub({
    call: (_channel, endpoint, payload, signal = lifetime) =>
      handler(endpoint, payload, signal, { principal: { kind: 'owner' } }),
  })
  const guest = { principal: { kind: 'guest' } }
  const owner = { principal: { kind: 'owner' } }
  assert.equal((await handler('diagnostic-log', null, lifetime, guest)).ok, false)
  assert.equal((await handler('archive', null, lifetime, guest)).ok, false)
  assert.equal((await handler('diagnostic-log', {}, lifetime, owner)).ok, false)
  assert.equal((await handler('unrecognized-endpoint-marker', null, lifetime, owner)).ok, false)

  await assert.rejects(
    call('save-account', { id: 'genshin_123456789012345', alias: 'alias-marker' }),
    {
      code: 'invalid-request',
    },
  )
  await assert.rejects(
    call('login', { action: 'start', method: 'cookie', cookie: 'cookie-marker' }),
    {
      code: 'login-unavailable',
    },
  )
  await assert.rejects(call('preview-import', { game: 'genshin', contents: 'contents-marker' }), {
    code: 'invalid-file',
  })
  await assert.rejects(call('archive', null, AbortSignal.abort(new Error('abort-marker'))), {
    message: 'abort-marker',
  })
  assert.deepEqual(await call('archive', null), [])

  const snapshot = await call('diagnostic-log', null)
  assert.deepEqual(await call('diagnostic-log', null), snapshot)
  assert.equal(snapshot.version, 1)
  assert.deepEqual(
    snapshot.entries.map((entry) => {
      assert.equal(entry.kind, 'operation')
      assert.equal(entry.id, entry.operationId)
      assert.ok(entry.durationMs !== undefined && entry.durationMs >= 0)
      return [entry.operation, entry.outcome, entry.errorCode, entry.context]
    }),
    [
      ['archive', 'success', undefined, undefined],
      ['archive', 'cancelled', undefined, undefined],
      ['preview-import', 'error', 'invalid-file', { game: 'genshin' }],
      ['login', 'error', 'login-unavailable', { action: 'start', method: 'cookie' }],
      ['save-account', 'error', 'invalid-request', { game: 'genshin' }],
    ],
  )
  assert.doesNotMatch(JSON.stringify(snapshot), /123456789012345|marker/)
})

test('keeps diagnostics available after archive storage fails', async () => {
  const signal = new AbortController().signal
  const handler = createHubHandler(Promise.reject(new Error('storage-detail-marker')), signal)
  const call = (endpoint: string) =>
    handler(endpoint, null, signal, { principal: { kind: 'owner' } })
  assert.deepEqual(await call('archive'), {
    ok: false,
    error: { code: 'storage', message: 'storage', details: {} },
  })
  const log = await call('diagnostic-log')
  assert.equal(log.ok, true)
  assert.match(JSON.stringify(log), /"errorCode":"storage"/)
  assert.doesNotMatch(JSON.stringify(log), /storage-detail-marker/)
})

test('correlates requests with concurrent operations and exposes pending spans', async () => {
  const log = createDiagnosticLog()
  const release = Promise.withResolvers<void>()
  const first = log.runOperation('refresh', async (setContext) => {
    setContext({ game: 'genshin', mode: 'full' })
    const request = startRequest('history-page', 'GET')
    assert.ok(request)
    await release.promise
    const retry = startRequest('history-page', 'GET')
    assert.ok(retry)
    request.finish('error', { errorCode: 'http', httpStatus: 429 })
    retry.finish('success', { httpStatus: 200, retcode: 0 })
  })
  const pending = log.snapshot()
  assert.deepEqual(
    pending.entries.map(({ outcome }) => outcome),
    ['pending', 'pending'],
  )
  await log.runOperation('account-status', async () => {
    await Promise.resolve()
    const request = startRequest('roles', 'GET')
    assert.ok(request)
    request.finish('success', { httpStatus: 200, retcode: 0 })
  })
  release.resolve()
  await first
  assert.equal(startRequest('outside-operation', 'POST'), undefined)
  assert.deepEqual(
    pending.entries.map(({ outcome }) => outcome),
    ['pending', 'pending'],
  )

  const { entries } = log.snapshot()
  const refresh = entries.find(
    (entry) => entry.kind === 'operation' && entry.operation === 'refresh',
  )
  const status = entries.find(
    (entry) => entry.kind === 'operation' && entry.operation === 'account-status',
  )
  assert.ok(refresh && status)
  assert.deepEqual(
    entries.flatMap((entry) =>
      entry.kind === 'request' ? [[entry.operationId, entry.endpoint, entry.httpStatus]] : [],
    ),
    [
      [refresh.id, 'history-page', 200],
      [status.id, 'roles', 200],
      [refresh.id, 'history-page', 429],
    ],
  )
})

test('bounds operations and requests and keeps the parent of a long refresh', async () => {
  const log = createDiagnosticLog()
  for (let index = 0; index < 105; index++) {
    await log.runOperation('archive', async () => {})
  }
  await log.runOperation('refresh', async () => {
    for (let index = 0; index < 410; index++) {
      startRequest('history-page', 'GET')?.finish('success', { httpStatus: 200 })
    }
  })
  const { entries, limit } = log.snapshot()
  assert.equal(entries.length, limit)
  assert.equal(entries.filter(({ kind }) => kind === 'request').length, 400)
  const refresh = entries[400]
  assert.equal(refresh?.kind, 'operation')
  assert.equal(refresh.operation, 'refresh')
  assert.equal(entries[0]?.operationId, refresh.id)
})
