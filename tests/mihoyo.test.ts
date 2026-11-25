import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import {
  createMihoyoService,
  MihoyoRequestError,
  type MihoyoAppRequest,
} from '../src/host/mihoyo.js'

const session = { aid: '12345', mid: 'fixture-mid', stoken: 'fixture-stoken' }
const access = { authKey: 'fixture-key+/=&%', authKeyVersion: 1, signType: 2 }
const role = { uid: '100000001', gameBiz: 'hk4e_cn', region: 'cn_gf01' }
const response = (data: unknown) => Response.json({ retcode: 0, data })

test('uses only the credentials needed by each step of QR login and wish history', async () => {
  const requests: Request[] = []
  const appRequests: MihoyoAppRequest[] = []
  const replies = [
    { url: 'https://example.test/qr', ticket: 'fixture-ticket' },
    { status: 'Scanned' },
    {
      status: 'Confirmed',
      tokens: [
        { token_type: 2, token: 'fixture-ltoken' },
        { token_type: 1, token: session.stoken },
      ],
      user_info: { aid: Number(session.aid), mid: session.mid, email: 'fixture@example.test' },
    },
    {
      list: [
        {
          game_biz: role.gameBiz,
          game_uid: role.uid,
          region: role.region,
          region_name: 'fixture-region',
          nickname: 'fixture-role',
          is_chosen: true,
        },
      ],
    },
    { authkey: access.authKey, authkey_ver: 1, sign_type: 2 },
    {
      list: [
        {
          uid: role.uid,
          id: '9500000000000000001',
          gacha_type: '301',
          item_id: '',
          name: 'Fixture Item',
          item_type: 'Fixture Type',
          rank_type: '5',
          time: '2026-11-25 12:00:00',
          count: '1',
        },
      ],
    },
  ]
  const service = createMihoyoService({
    appHeaders(request) {
      appRequests.push(request)
      return { 'x-fixture-app': 'yes', cookie: 'unrelated=ignored' }
    },
    async fetch(input, init) {
      requests.push(new Request(input, init))
      return response(replies.shift())
    },
  })

  const qr = await service.createQrLogin()
  assert.equal(qr.url, 'https://example.test/qr')
  assert.deepEqual(await service.queryQrLogin(qr.ticket), { status: 'Scanned' })
  const loggedIn = await service.queryQrLogin(qr.ticket)
  assert.equal(loggedIn.status, 'Confirmed')
  assert.deepEqual(loggedIn.session, session)

  const [boundRole] = await service.listRoles(loggedIn.session)
  assert.deepEqual(boundRole, {
    ...role,
    regionName: 'fixture-region',
    nickname: 'fixture-role',
    isChosen: true,
  })
  const wishAccess = await service.createGenshinWishAccess(loggedIn.session, boundRole)
  assert.deepEqual(wishAccess, access)
  const page = await service.getGenshinWishPage(wishAccess, '301', '9500000000000000002')
  assert.equal(page[0]?.id, '9500000000000000001')
  assert.equal(page[0]?.itemId, '')
  assert.equal(page[0]?.uid, role.uid)

  assert.deepEqual(
    requests.map(({ method, url }) => {
      const endpoint = new URL(url)
      return [method, endpoint.hostname, endpoint.pathname.split('/').at(-1)]
    }),
    [
      ['POST', 'passport-api.mihoyo.com', 'createQRLogin'],
      ['POST', 'passport-api.mihoyo.com', 'queryQRLoginStatus'],
      ['POST', 'passport-api.mihoyo.com', 'queryQRLoginStatus'],
      ['GET', 'api-takumi.miyoushe.com', 'getUserGameRolesByStoken'],
      ['POST', 'api-takumi.mihoyo.com', 'genAuthKey'],
      ['GET', 'public-operation-hk4e.mihoyo.com', 'getGachaLog'],
    ],
  )
  assert.deepEqual(
    requests.map((request) => request.headers.get('cookie')),
    [
      null,
      null,
      null,
      'stuid=12345; stoken=fixture-stoken; mid=fixture-mid',
      'stoken=fixture-stoken; mid=fixture-mid',
      null,
    ],
  )
  assert.ok(
    requests.every((request) => request.redirect === 'error' && request.cache === 'no-store'),
  )
  assert.equal(appRequests.length, 5)
  assert.equal(await requests[1]?.text(), appRequests[1]?.body)
  assert.equal(await requests[4]?.text(), appRequests[4]?.body)
  assert.deepEqual(JSON.parse(appRequests[4]?.body ?? ''), {
    auth_appid: 'webview_gacha',
    game_biz: role.gameBiz,
    game_uid: role.uid,
    region: role.region,
  })
  const historyUrl = new URL(requests[5]!.url)
  assert.equal(historyUrl.searchParams.get('authkey'), access.authKey)
  assert.equal(historyUrl.searchParams.get('end_id'), '9500000000000000002')
  assert.equal(requests[5]?.headers.has('x-fixture-app'), false)
})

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

test('reports HTTP, retcode, malformed-response and transport failures without upstream details', async () => {
  const cases: [() => Response, MihoyoRequestError['kind'], number?][] = [
    [() => new Response('fixture-private-body', { status: 401 }), 'http', 401],
    [() => Response.json({ retcode: -106, message: 'fixture-private-body' }), 'retcode', -106],
    [() => response({ list: [{}] }), 'invalid-response'],
    [
      () => {
        throw new Error('fixture-private-body')
      },
      'transport',
    ],
  ]
  for (const [reply, kind, code] of cases) {
    const service = createMihoyoService({ fetch: async () => reply() })
    await assert.rejects(service.getGenshinWishPage(access, '301'), (error) => {
      assert.ok(error instanceof MihoyoRequestError)
      assert.equal(error.kind, kind)
      assert.equal(error.code, code)
      assert.doesNotMatch(error.message, /fixture/)
      return true
    })
  }
})

test('propagates cancellation and rejects invalid credential scope before making a request', async () => {
  let fetches = 0
  const service = createMihoyoService({
    async fetch(_input, init) {
      fetches++
      const signal = init?.signal
      assert.ok(signal)
      signal.throwIfAborted()
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
    },
  })
  await assert.rejects(service.createQrLogin(), { kind: 'app-headers-required' })
  await assert.rejects(service.createGenshinWishAccess(session, { ...role, gameBiz: 'hkrpg_cn' }), {
    kind: 'unsupported-game',
  })
  await assert.rejects(service.listRoles({ ...session, stoken: 'invalid;cookie=foo' }), {
    kind: 'invalid-credentials',
  })
  assert.equal(fetches, 0)

  const controller = new AbortController()
  const pending = service.getGenshinWishPage(access, '301', '0', controller.signal)
  await setImmediate()
  assert.equal(fetches, 1)
  controller.abort()
  await assert.rejects(pending, { kind: 'cancelled' })
})
