import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { HubCall, HubEndpoints } from '../src/bridge.js'
import { createAccountInfo } from '../src/client/account-info.js'

const genshin = 'genshin_100000001'
const rail = 'star-rail_100000001'
const avatar = 'https://bbs-static.miyoushe.com/avatar/one.png'
const nextAvatar = 'https://bbs-static.miyoushe.com/avatar/two.png'
type AvatarLookup = HubEndpoints['account-avatars']

function storageFixture() {
  const values = new Map<string, string>()
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
    removeItem: (key: string) => {
      values.delete(key)
    },
  }
}

function lookup(
  read: (input: AvatarLookup['input'], signal?: AbortSignal) => Promise<AvatarLookup['output']>,
): HubCall {
  return async (endpoint, input, signal) => {
    assert.equal(endpoint, 'account-avatars')
    return (await read(input as AvatarLookup['input'], signal)) as never
  }
}

test('avatar bindings survive a new Client and address equal UIDs by game', async () => {
  const storage = storageFixture()
  const calls: AvatarLookup['input'][] = []
  const call = lookup(async (input) => {
    calls.push(input)
    return { [genshin]: avatar, [rail]: nextAvatar }
  })
  const first = createAccountInfo(call, { storage })
  await Promise.all([first.load([genshin]), first.load([genshin, rail])])
  assert.deepEqual(calls, [
    { ids: [genshin], includeMissing: true },
    { ids: [rail], includeMissing: true },
  ])

  const reopened = createAccountInfo(call, { storage })
  await reopened.load([genshin, rail])
  assert.equal(reopened.getSnapshot()[genshin]?.url, avatar)
  assert.equal(reopened.getSnapshot()[rail]?.url, nextAvatar)
  assert.equal(calls.length, 2)
})

test('manual refresh bypasses a binding, updates the same image URL and retains it on failure', async () => {
  const storage = storageFixture()
  let result: AvatarLookup['output'] = { [genshin]: avatar }
  const images: string[] = []
  const call = lookup(async () => result)
  const cache = createAccountInfo(call, {
    storage,
    refreshImage: async (url) => {
      images.push(url)
    },
  })
  await cache.load([genshin])
  const first = cache.getSnapshot()[genshin]
  await cache.refresh(genshin)
  assert.deepEqual(images, [avatar])
  assert.equal(cache.getSnapshot()[genshin]?.url, avatar)
  assert.notEqual(cache.getSnapshot()[genshin]?.revision, first?.revision)

  result = {}
  const beforeFailure = cache.getSnapshot()
  await assert.rejects(cache.refresh(genshin), { code: 'unavailable' })
  assert.equal(cache.getSnapshot(), beforeFailure)
  const reopened = createAccountInfo(call, { storage })
  await reopened.load([genshin])
  assert.equal(reopened.getSnapshot()[genshin]?.url, avatar)

  result = { [genshin]: null }
  await cache.refresh(genshin)
  assert.equal(cache.getSnapshot()[genshin], undefined)
  assert.deepEqual(images, [avatar])
})

test('confirmed missing bindings expire and temporary failures only get a short in-memory retry delay', async () => {
  const storage = storageFixture()
  let time = 0
  let requests = 0
  let result: AvatarLookup['output'] = { [genshin]: null }
  const call = lookup(async () => {
    requests++
    return result
  })
  await createAccountInfo(call, { storage, now: () => time }).load([genshin])
  const cache = createAccountInfo(call, { storage, now: () => time })
  time = 599_999
  await cache.load([genshin])
  assert.equal(requests, 1)

  result = {}
  time++
  await cache.load([genshin])
  await cache.load([genshin])
  assert.equal(requests, 2)
  result = { [genshin]: avatar }
  time += 60_000
  await cache.load([genshin])
  assert.equal(requests, 3)
  assert.equal(cache.getSnapshot()[genshin]?.url, avatar)
})

test('a newer stored schema remains intact while the current Client can display a live result', async () => {
  const storage = storageFixture()
  const key = `dsh-gacha-hub:account-info:${genshin}`
  const future = JSON.stringify({ version: 2, profile: { avatar } })
  storage.setItem(key, future)
  const cache = createAccountInfo(
    lookup(async () => ({ [genshin]: nextAvatar })),
    { storage },
  )
  await cache.load([genshin])
  assert.equal(cache.getSnapshot()[genshin]?.url, nextAvatar)
  assert.equal(storage.getItem(key), future)
})

test('a delayed background lookup cannot overwrite a manual refresh or recreate a deleted binding', async () => {
  const storage = storageFixture()
  const original = Promise.withResolvers<AvatarLookup['output']>()
  const removed = Promise.withResolvers<AvatarLookup['output']>()
  let requests = 0
  const cache = createAccountInfo(
    lookup(async () => {
      const next = [original.promise, { [genshin]: nextAvatar }, removed.promise][requests++]
      assert.ok(next)
      return next
    }),
    { storage, refreshImage: async () => {} },
  )
  const initial = cache.load([genshin])
  await cache.refresh(genshin)
  original.resolve({ [genshin]: avatar })
  await initial
  assert.equal(cache.getSnapshot()[genshin]?.url, nextAvatar)

  const late = cache.load([rail])
  cache.remove(rail)
  removed.resolve({ [rail]: avatar })
  await late
  assert.equal(cache.getSnapshot()[rail], undefined)
  assert.equal(storage.values.size, 1)
  cache.remove(genshin)
  assert.deepEqual(cache.getSnapshot(), {})
  assert.equal(storage.values.size, 0)
})
