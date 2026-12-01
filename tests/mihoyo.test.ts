import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { createMihoyoService } from '../src/host/mihoyo.js'

const session = { aid: '12345', mid: 'fixture-mid', stoken: 'fixture-stoken' }
const response = (data: unknown) => Response.json({ retcode: 0, data })

test('sends each role lookup independently across accounts and repeated calls', async () => {
  const cookies: (string | null)[] = []
  const service = createMihoyoService({
    appHeaders: () => ({}),
    async fetch(input, init) {
      cookies.push(new Request(input, init).headers.get('cookie'))
      await setImmediate()
      return response({ list: [] })
    },
  })
  await Promise.all([
    service.listRoles(session),
    service.listRoles({ ...session, aid: '4321', stoken: 'fixture-other' }),
  ])
  await service.listRoles(session)
  assert.deepEqual(cookies, [
    'stuid=12345; stoken=fixture-stoken; mid=fixture-mid',
    'stuid=4321; stoken=fixture-other; mid=fixture-mid',
    'stuid=12345; stoken=fixture-stoken; mid=fixture-mid',
  ])
})

test('reads the publisher avatar without credentials and accepts only trusted HTTPS image URLs', async () => {
  const avatars = [
    'https://upload-bbs.miyoushe.com/upload/fixture.png',
    'https://bbs-static.miyoushe.com/avatar/fixture.png',
    'http://bbs-static.miyoushe.com/avatar/fixture.png',
    'https://bbs-static.miyoushe.com.example.com/avatar/fixture.png',
    'https://user:pass@bbs-static.miyoushe.com/avatar/fixture.png',
  ]
  const service = createMihoyoService({
    appHeaders: () => assert.fail('the public lookup should not build credential headers'),
    async fetch(input, init) {
      const request = new Request(input, init)
      assert.equal(request.method, 'GET')
      assert.equal(request.url, 'https://bbs-api.miyoushe.com/user/api/getUserFullInfo?uid=12345')
      assert.equal(request.headers.get('cookie'), null)
      assert.equal(request.headers.get('authorization'), null)
      const avatar_url = avatars.shift()
      return response({ user_info: { uid: avatar_url ? session.aid : '54321', avatar_url } })
    },
  })
  const [first, second] = avatars
  assert.equal(await service.getAvatar(session.aid), first)
  assert.equal(await service.getAvatar(session.aid), second)
  for (let attempt = 0; attempt < 3; attempt++) {
    assert.equal(await service.getAvatar(session.aid), undefined)
  }
  await assert.rejects(service.getAvatar(session.aid), { kind: 'invalid-response' })
})

test('distinguishes confirmed avatar absence from an incomplete or invalid response', async () => {
  const avatars = [null, '', undefined, 'unknown', 1, null]
  const service = createMihoyoService({
    async fetch() {
      return response({ user_info: { uid: session.aid, avatar_url: avatars.shift() } })
    },
  })
  assert.equal(await service.lookupAvatar(session.aid), null)
  assert.equal(await service.lookupAvatar(session.aid), null)
  for (let attempt = 0; attempt < 3; attempt++) {
    assert.equal(await service.lookupAvatar(session.aid), undefined)
  }
  assert.equal(await service.getAvatar(session.aid), undefined)
})
