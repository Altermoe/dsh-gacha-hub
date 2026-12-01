import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { encryptLoginModule } from '../src/host/login-cipher.js'
import { loadLoginProvider } from '../src/host/login-provider.js'

const fixture = Buffer.from(`
  export function createLoginProvider({ fail }) {
    return { async start({ method }) {
      if (method !== 'qr') throw fail('invalid-credentials')
      return { view: { status: 'roles', roles: [] } }
    } }
  }
`)

test('loads the authenticated adapter only when a matching Host key is configured', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'gacha-hub-login-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const artifact = pathToFileURL(join(dir, 'provider.enc'))
  const keyFile = join(dir, 'key')
  const key = randomBytes(32)
  const envelope = encryptLoginModule(fixture, key)
  assert.notDeepEqual(envelope, encryptLoginModule(fixture, key))
  assert.equal(envelope.includes(Buffer.from('createLoginProvider')), false)
  await writeFile(artifact, envelope)
  assert.equal(await loadLoginProvider('', artifact), undefined)
  await writeFile(keyFile, randomBytes(32))
  await assert.rejects(loadLoginProvider(keyFile, artifact), { code: 'login-unavailable' })

  await writeFile(keyFile, key)
  const provider = await loadLoginProvider(keyFile, artifact)
  assert.ok(provider)
  const signal = new AbortController().signal
  assert.deepEqual(await provider.start({ action: 'start', method: 'qr' }, signal), {
    view: { status: 'roles', roles: [] },
  })
  await assert.rejects(
    provider.start({ action: 'start', method: 'cookie', cookie: 'fixture' }, signal),
    {
      code: 'invalid-credentials',
    },
  )

  for (const offset of [0, 8, 20, envelope.length - 1]) {
    const corrupted = Buffer.from(envelope)
    corrupted.writeUInt8(corrupted.readUInt8(offset) ^ 1, offset)
    await writeFile(artifact, corrupted)
    await assert.rejects(loadLoginProvider(keyFile, artifact), { code: 'login-unavailable' })
  }
})
