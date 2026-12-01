import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { loadLoginProvider } from '../src/host/login-provider.js'

const fixture = `
  export function createLoginProvider({ fail }) {
    return { async start({ method }) {
      if (method !== 'qr') throw fail('invalid-credentials')
      return { view: { status: 'roles', roles: [] } }
    } }
  }
`

test('loads the Host adapter from an unlocked checkout and skips missing or locked files', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'gacha-hub-login-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const locked = pathToFileURL(join(dir, 'locked.mjs'))
  const unlocked = pathToFileURL(join(dir, 'unlocked.mjs'))
  assert.equal(await loadLoginProvider(locked), undefined)
  await writeFile(locked, '\0GITCRYPT\0fixture ciphertext')
  assert.equal(await loadLoginProvider(locked), undefined)

  await writeFile(unlocked, fixture)
  const provider = await loadLoginProvider(unlocked)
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
})

test('reports malformed or failed private modules without their underlying errors', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'gacha-hub-login-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const missingExport = pathToFileURL(join(dir, 'missing-export.mjs'))
  const rejected = pathToFileURL(join(dir, 'rejected.mjs'))
  await writeFile(missingExport, 'export const empty = true')
  await writeFile(rejected, 'throw new Error("private fixture details")')
  for (const file of [missingExport, rejected]) {
    await assert.rejects(loadLoginProvider(file), {
      code: 'login-unavailable',
      message: 'login-unavailable',
    })
  }
})
