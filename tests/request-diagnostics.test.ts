import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { createDiagnosticLog } from '../src/host/diagnostics.js'
import { loadLoginProvider } from '../src/host/login-provider.js'
import { createMihoyoService } from '../src/host/mihoyo.js'
import { observePrivateFetch } from '../src/host/request-diagnostics.js'

test('records public request results and validation failures under the calling operation', async () => {
  const log = createDiagnosticLog()
  const responses = [
    Response.json({ retcode: 0, data: { list: [] } }, { status: 201 }),
    Response.json({ retcode: -100, message: 'private upstream message' }),
    new Response(null, { status: 429 }),
    Response.json({ retcode: 0, data: { user_info: { uid: '55555' } } }),
  ]
  const service = createMihoyoService({
    appHeaders: () => ({ authorization: 'private app credential' }),
    async fetch() {
      return responses.shift() ?? assert.fail('unexpected request')
    },
  })
  const session = { aid: '12345', mid: 'private-mid', stoken: 'private-stoken' }

  await log.runOperation('account-status', async () => {
    await service.listRoles(session)
    await assert.rejects(service.listRoles(session), { kind: 'retcode', code: -100 })
    await assert.rejects(service.getAvatar(session.aid), { kind: 'http', code: 429 })
    await assert.rejects(service.getAvatar(session.aid), { kind: 'invalid-response' })
  })

  const { entries } = log.snapshot()
  const operation = entries.find((entry) => entry.kind === 'operation')
  const requests = entries.filter((entry) => entry.kind === 'request')
  assert.ok(operation)
  assert.ok(
    requests.every(({ operationId, method }) => operationId === operation.id && method === 'GET'),
  )
  assert.deepEqual(
    requests.map(({ endpoint, outcome, httpStatus, retcode, errorCode }) => [
      endpoint,
      outcome,
      httpStatus,
      retcode,
      errorCode,
    ]),
    [
      ['mihoyo.avatar', 'error', 200, 0, 'invalid-response'],
      ['mihoyo.avatar', 'error', 429, undefined, 'http'],
      ['mihoyo.roles', 'error', 200, -100, 'retcode'],
      ['mihoyo.roles', 'success', 201, 0, undefined],
    ],
  )
  assert.doesNotMatch(JSON.stringify(entries), /private|"12345"|"55555"/)
})

test('preserves each operation across queued private attempts and records safe transport failures', async () => {
  const log = createDiagnosticLog()
  const firstStarted = Promise.withResolvers<void>()
  const releaseFirst = Promise.withResolvers<void>()
  let attempts = 0
  const send = observePrivateFetch(async (_input, init) => {
    init?.signal?.throwIfAborted()
    if (++attempts === 1) {
      firstStarted.resolve()
      await releaseFirst.promise
      return new Response(null, { status: 429 })
    }
    return Response.json({ retcode: 0, data: { authkey: 'not-for-logs' } })
  })
  let tail = Promise.resolve()
  function enqueue<T>(run: () => Promise<T>) {
    const scheduled = tail.then(run)
    tail = scheduled.then(
      () => undefined,
      () => undefined,
    )
    return scheduled
  }
  const first = log.runOperation('first', async () => {
    await enqueue(async () => {
      const url = 'https://public-operation-hk4e.mihoyo.com/path?authkey=private-query'
      assert.equal((await send(url)).status, 429)
      await (await send(url)).json()
    })
  })
  await firstStarted.promise
  const second = log.runOperation('second', async () => {
    await enqueue(async () => {
      const url = 'https://api-takumi.mihoyo.com/private-path?authkey=another-value'
      await (await send(url, { method: 'POST' })).json()
      await assert.rejects(
        send(url, {
          signal: AbortSignal.abort(new DOMException('private reason', 'TimeoutError')),
        }),
        { name: 'TimeoutError' },
      )
      await assert.rejects(
        send(url, { signal: AbortSignal.abort(new Error('private cancellation')) }),
      )
    })
  })
  releaseFirst.resolve()
  await Promise.all([first, second])

  const { entries } = log.snapshot()
  const operations = new Map(
    entries
      .filter((entry) => entry.kind === 'operation')
      .map((entry) => [entry.id, entry.operation]),
  )
  assert.deepEqual(
    entries
      .filter((entry) => entry.kind === 'request')
      .map((entry) => [
        operations.get(entry.operationId),
        entry.endpoint,
        entry.method,
        entry.outcome,
        entry.httpStatus,
        entry.retcode,
        entry.errorCode,
      ]),
    [
      ['second', 'mihoyo.wish-authorization', 'GET', 'cancelled', undefined, undefined, undefined],
      ['second', 'mihoyo.wish-authorization', 'GET', 'error', undefined, undefined, 'timeout'],
      ['second', 'mihoyo.wish-authorization', 'POST', 'success', 200, 0, undefined],
      ['first', 'mihoyo.genshin-history', 'GET', 'success', 200, 0, undefined],
      ['first', 'mihoyo.genshin-history', 'GET', 'error', 429, undefined, 'http'],
    ],
  )
  assert.doesNotMatch(JSON.stringify(entries), /private|authkey|not-for-logs|another-value/)
})

test('the unlocked provider dependency logs each direct and public HTTP request once', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'gacha-hub-request-log-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const file = join(directory, 'provider.mjs')
  await writeFile(
    file,
    `
    export function createLoginProvider({ fetch, createMihoyoService }) {
      const service = createMihoyoService({ fetch, appHeaders: () => ({}) })
      return { async start() {
        const response = await fetch('https://passport-api.mihoyo.com/fixture', { method: 'POST' })
        await response.json()
        await service.createQrLogin()
        return { view: { status: 'roles', roles: [] } }
      } }
    }
  `,
  )
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ retcode: 0, data: { url: 'fixture', ticket: 'fixture' } }),
  )
  const provider = await loadLoginProvider(pathToFileURL(file))
  assert.ok(provider)
  const log = createDiagnosticLog()
  await log.runOperation('login', () =>
    provider.start({ action: 'start', method: 'qr' }, new AbortController().signal),
  )
  assert.deepEqual(
    log
      .snapshot()
      .entries.filter((entry) => entry.kind === 'request')
      .map(({ endpoint }) => endpoint),
    ['mihoyo.qr-create', 'mihoyo.sms'],
  )
})
