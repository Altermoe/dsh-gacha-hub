import assert from 'node:assert/strict'
import test from 'node:test'
import { accountId, demoUids } from '../src/client/demo.js'
import {
  chooseSyncRole,
  createDemoSession,
  gameSyncSources,
  reduceDemoSession,
  sampleLinkAccess,
  sampleLinks,
  sampleMiyousheAccess,
  type DemoEvent,
} from '../src/client/demo-sync.js'

type Session = ReturnType<typeof createDemoSession>
const main = accountId('genshin', demoUids.main)
const alt = accountId('genshin', demoUids.alt)
const other = accountId('genshin', demoUids.other)
const empty = accountId('genshin', demoUids.empty)
const at = '2026-11-25T08:00:00.000Z'

function update(session: Session, ...events: DemoEvent[]): Session {
  return events.reduce(reduceDemoSession, session)
}

function advance(session: Session, id = session.tasks[0]?.request.id): Session {
  assert(id !== undefined)
  return update(session, { type: 'advance', id, at })
}

test('opens on the overview with every player in view', () => {
  assert.deepEqual(createDemoSession().view, {
    page: undefined,
    player: undefined,
    account: undefined,
  })
})

test('sync started on the all-players overview follows the identified account', () => {
  let session = update(createDemoSession(), { type: 'start', source: 'local' })
  session = advance(advance(session))
  assert.deepEqual(session.view, { page: 'genshin', player: 'a', account: main })
  assert.equal(session.archive.history.get(main)?.length, 5)
  assert.deepEqual(session.accountSync.get(main)?.status, {
    id: 1,
    source: 'local',
    step: 'done',
    added: 3,
    duplicates: 2,
  })
  assert.equal(session.prompt, undefined)
})

test('only Genshin offers sync, and role resolution uses authorized candidates in priority order', () => {
  assert.deepEqual(gameSyncSources.genshin, ['local', 'miyoushe', 'link'])
  assert.deepEqual(gameSyncSources['star-rail'], [])

  const multiple = sampleMiyousheAccess(true)
  const active = { ...multiple, activeUid: demoUids.empty }
  const unavailable = { ...multiple, activeUid: demoUids.alt }
  assert.equal(chooseSyncRole(active, demoUids.other, demoUids.main)?.uid, demoUids.empty)
  assert.equal(chooseSyncRole(unavailable, demoUids.other, demoUids.main)?.uid, demoUids.other)
  assert.equal(chooseSyncRole(multiple, demoUids.alt, demoUids.main)?.uid, demoUids.main)
  assert.equal(chooseSyncRole(multiple, undefined, demoUids.alt), undefined)
  assert.equal(chooseSyncRole(multiple, demoUids.main, demoUids.other, true), undefined)
  assert.equal(
    chooseSyncRole(sampleMiyousheAccess(false), undefined, undefined)?.uid,
    demoUids.main,
  )
})

test('local sync opens the identified owner and merges the same sample records as MiYouShe', () => {
  let session = update(
    createDemoSession(),
    { type: 'import', game: 'genshin', selection: [{ uid: demoUids.main, player: 'a' }] },
    { type: 'navigate', view: { page: 'genshin', player: 'b', account: other } },
    { type: 'start', source: 'local', targetUid: demoUids.other },
  )
  assert.equal(session.archive.history.get(main)?.length, 10)
  assert.equal(session.prompt?.step, 'identify')
  session = advance(session)
  assert.deepEqual(session.view, { page: 'genshin', player: 'a', account: main })
  assert.equal(session.prompt, undefined)
  assert.equal(session.accountSync.get(main)?.status.step, 'fetch')
  assert.equal(session.accountSync.get(main)?.lastSuccess, undefined)
  session = advance(session)
  assert.equal(session.archive.history.get(main)?.length, 13)
  assert.equal(session.archive.history.get(other)?.length, 5)
  assert.deepEqual(session.accountSync.get(main), {
    status: { id: 1, source: 'local', step: 'done', added: 3, duplicates: 2 },
    lastSuccess: { source: 'local', at },
  })

  session = update(
    session,
    { type: 'start', source: 'miyoushe', targetUid: demoUids.main },
    { type: 'authorize', access: sampleMiyousheAccess(true) },
  )
  session = advance(advance(session))
  assert.equal(session.archive.history.get(main)?.length, 13)
  assert.deepEqual(session.accountSync.get(main)?.status, {
    id: 2,
    source: 'miyoushe',
    step: 'done',
    added: 0,
    duplicates: 5,
  })
  assert.deepEqual(session.accountSync.get(main)?.lastSuccess, { source: 'miyoushe', at })
})

test('an explicit MiYouShe role choice is remembered for that identity and can be changed', () => {
  const access = sampleMiyousheAccess(true)
  let session = advance(
    update(
      createDemoSession(),
      { type: 'start', source: 'miyoushe' },
      { type: 'authorize', access },
    ),
  )
  assert.equal(session.prompt?.step, 'role')
  assert.equal(session.archive.accounts.length, 3)
  session = advance(update(session, { type: 'select-role', uid: demoUids.other }))
  assert.deepEqual(session.view, { page: 'genshin', player: 'b', account: other })

  session = advance(
    update(
      session,
      { type: 'navigate', view: { account: undefined } },
      { type: 'start', source: 'miyoushe' },
      { type: 'authorize', access },
    ),
  )
  assert.equal(session.prompt, undefined)
  assert.equal(session.view.account, other)

  session = advance(
    update(
      session,
      { type: 'start', source: 'miyoushe', changeRole: true, targetUid: demoUids.other },
      { type: 'authorize', access },
    ),
    3,
  )
  assert.equal(session.prompt?.step, 'role')
  session = update(
    session,
    { type: 'select-role', uid: demoUids.alt },
    { type: 'select-role', uid: demoUids.empty },
  )
  assert.equal(session.view.account, empty)
  assert.equal(session.archive.accounts.find(({ id }) => id === empty)?.player, 'b')
  session = advance(session, 3)
  assert.deepEqual(session.accountSync.get(empty)?.status, {
    id: 3,
    source: 'miyoushe',
    step: 'done',
    added: 0,
    duplicates: 0,
  })
  assert.equal(session.archive.history.has(empty), false)
})

test('cancellation and an invalid link keep the origin available for retry', () => {
  const before = update(createDemoSession(), {
    type: 'navigate',
    view: { page: 'genshin', player: undefined },
  })
  let session = update(
    before,
    { type: 'start', source: 'link' },
    { type: 'authorize', access: sampleLinkAccess('https://wish.example/invalid') },
  )
  assert.equal(session.prompt?.step, 'blocked')
  assert.strictEqual(session.archive, before.archive)
  session = update(
    session,
    { type: 'retry-input' },
    { type: 'authorize', access: sampleLinkAccess(sampleLinks.normal) },
  )
  assert.strictEqual(update(session, { type: 'advance', id: 1, at }), session)
  const cancelledId = session.prompt?.request.id
  assert(cancelledId !== undefined)
  session = update(session, { type: 'cancel' })
  assert.strictEqual(session.archive, before.archive)
  assert.strictEqual(session.view, before.view)
  assert.strictEqual(update(session, { type: 'advance', id: cancelledId, at }), session)

  session = advance(
    update(
      session,
      { type: 'retry-input' },
      { type: 'authorize', access: sampleLinkAccess(sampleLinks.normal) },
    ),
  )
  assert.deepEqual(session.view, { page: 'genshin', player: 'me', account: alt })
  assert.equal(session.archive.accounts.filter(({ id }) => id === alt).length, 1)
})

test('a failed pull preserves history and last success, and retry merges against the latest archive', () => {
  let session = update(
    createDemoSession(),
    { type: 'start', source: 'link' },
    { type: 'authorize', access: sampleLinkAccess(sampleLinks.normal) },
  )
  session = advance(advance(session))
  const saved = session.archive.history.get(alt)
  const lastSuccess = session.accountSync.get(alt)?.lastSuccess
  session = update(
    session,
    { type: 'start', source: 'link', targetUid: demoUids.alt },
    { type: 'authorize', access: sampleLinkAccess(sampleLinks.interrupted) },
  )
  session = advance(advance(session))
  assert.equal(session.accountSync.get(alt)?.status.step, 'failed')
  assert.equal(session.accountSync.get(alt)?.lastSuccess, lastSuccess)
  assert.equal(session.archive.history.get(alt), saved)
  session = advance(update(session, { type: 'retry-fetch', account: alt }))
  assert.deepEqual(session.accountSync.get(alt)?.status, {
    id: 3,
    source: 'link',
    step: 'done',
    added: 0,
    duplicates: 3,
  })
  assert.equal(session.archive.accounts.filter(({ id }) => id === alt).length, 1)
})

test('older work merges in the background without displacing a newer sync or manual navigation', () => {
  let session = update(
    createDemoSession(),
    { type: 'start', source: 'local' },
    { type: 'navigate', view: { page: 'star-rail', account: undefined } },
    { type: 'start', source: 'link' },
    { type: 'authorize', access: sampleLinkAccess(sampleLinks.normal) },
  )
  session = advance(session, 1)
  assert.equal(session.view.page, 'star-rail')
  assert.equal(session.prompt?.request.id, 2)
  session = advance(session, 2)
  assert.equal(session.view.account, alt)
  session = update(
    session,
    { type: 'navigate', view: { page: 'overview', player: 'b', account: undefined } },
    { type: 'import', game: 'genshin', selection: [{ uid: demoUids.main, player: 'a' }] },
  )
  session = advance(advance(session, 1), 2)
  assert.deepEqual(session.view, { page: 'overview', player: 'b', account: undefined })
  assert.equal(session.archive.history.get(main)?.length, 13)
  assert.equal(session.archive.history.get(alt)?.length, 3)
  assert.equal(session.openedBySync, undefined)
})
