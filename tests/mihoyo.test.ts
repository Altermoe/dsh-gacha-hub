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
