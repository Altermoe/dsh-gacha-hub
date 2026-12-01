import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import { build, createServer, normalizePath, type ViteDevServer } from 'vite'

const configFile = fileURLToPath(new URL('../vite.config.mjs', import.meta.url))
const repositoryRoot = fileURLToPath(new URL('..', import.meta.url))
// Baseline platform modules the DSH module loader seeds. The Fixture bundle
// imports only React while the shipped bundle also needs React DOM for the
// Radix portals; both lists stay inside the shell's frozen table.
const fixtureModules = ['react', 'react/jsx-runtime']
const bundleModules = ['react', 'react-dom', 'react/jsx-runtime']

interface ClientRegistration {
  id: string
  factory(require: (id: string) => unknown): Record<string, unknown>
}

function readClientRegistration(code: string): ClientRegistration {
  let registration: ClientRegistration | undefined
  runInNewContext(code, {
    window: {
      __ModuleLoader__: {
        load: (value: ClientRegistration) => {
          registration = value
        },
      },
    },
  })
  assert.ok(registration)
  return registration
}

/** Modules the shipped bundle asks the DSH module loader for, read statically. */
function requestedModules(code: string): string[] {
  const ids = new Set<string>()
  for (const match of code.matchAll(/require\((["'])([^"']+)\1\)/g)) {
    if (match[2]) ids.add(match[2])
  }
  return [...ids].sort()
}

function loadDshClient(code: string, expectedModules: readonly string[]) {
  const registration = readClientRegistration(code)
  assert.equal(registration.id, 'dsh-gacha-hub')
  const imports: string[] = []
  const client = registration.factory((id) => {
    imports.push(id)
    return {}
  })
  assert.deepEqual(imports.toSorted(), [...expectedModules].toSorted())
  return client
}

test('Vite dev publishes DSH-compatible Client bundles on stylesheet and locale edits', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'gacha-vite-'))
  const src = join(root, 'src/client')
  const css = join(src, 'base.css')
  const locale = join(root, 'locale/en.json')
  const output = join(root, 'lib/client.js')
  let vite: ViteDevServer | undefined
  t.after(async () => {
    await vite?.close()
    await rm(root, { recursive: true, force: true })
  })
  await Promise.all([mkdir(src, { recursive: true }), mkdir(join(root, 'locale'))])
  await Promise.all([
    writeFile(css, '.fixture { color: red; }'),
    writeFile(locale, '{"title":"Before"}'),
    writeFile(
      join(src, 'index.tsx'),
      `import { useState } from 'react'
import base from './base.css?inline'
import utilities from 'virtual:uno.css?inline'
import en from '../../locale/en.json'
export const css = \`\${base}\\n\${utilities}\`
export const title = en.title
export function Panel() {
  return <span className="flex">{useState(title)[0]}</span>
}`,
    ),
  ])
  vite = await createServer({
    root,
    configFile,
    logLevel: 'silent',
    server: { middlewareMode: true },
  })

  const initial = loadDshClient(await readFile(output, 'utf8'), fixtureModules)
  assert.equal(initial.title, 'Before')
  assert.match(String(initial.css), /color:\s*red/)
  // The fixture imports both halves of the real style pipeline, so a missing
  // UnoCSS plugin in the linked rebuild fails here instead of only in dev.
  assert.match(String(initial.css), /display:\s*flex/)
  const revision = (await stat(output)).mtimeMs
  const map = JSON.parse(await readFile(`${output}.map`, 'utf8')) as { sources: string[] }
  assert.ok(map.sources.includes('../src/client/index.tsx'))

  await Promise.all([
    writeFile(css, '.fixture { color: blue; }'),
    writeFile(locale, '{"title":"After"}'),
  ])
  for (let i = 0; i < 100; i++) {
    const updated = loadDshClient(await readFile(output, 'utf8'), fixtureModules)
    if (updated.title === 'After' && /color:\s*blue/.test(String(updated.css))) {
      assert.notEqual((await stat(output)).mtimeMs, revision)
      return
    }
    await setTimeout(50)
  }
  assert.fail('Vite did not publish the updated linked Client bundle')
})

test('Vite dev denies direct and raw requests for private login source', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'gacha-vite-private-'))
  const client = join(root, 'src/client')
  const privateDir = join(root, 'login/private')
  const provider = join(privateDir, 'provider.mjs')
  let vite: ViteDevServer | undefined
  t.after(async () => {
    await vite?.close()
    await rm(root, { recursive: true, force: true })
  })
  await Promise.all([mkdir(client, { recursive: true }), mkdir(privateDir, { recursive: true })])
  await Promise.all([
    writeFile(join(client, 'index.tsx'), 'export const fixture = "client"'),
    writeFile(provider, 'export const fixture = "private"'),
  ])
  vite = await createServer({ root, configFile, logLevel: 'silent' })
  await vite.listen(0)
  const address = vite.httpServer?.address()
  assert.ok(address && typeof address !== 'string')
  const origin = `http://127.0.0.1:${address.port}`
  const ordinary = await fetch(`${origin}/src/client/index.tsx`)
  await ordinary.body?.cancel()
  assert.equal(ordinary.status, 200)
  for (const path of [
    '/login/private/provider.mjs',
    '/login/private/provider.mjs?raw',
    `/@fs/${normalizePath(provider)}`,
  ]) {
    const response = await fetch(`${origin}${path}`)
    await response.body?.cancel()
    assert.equal(response.status, 403, path)
  }
})

test('Client bundle requests only host platform modules and inlines its stylesheet', async (t) => {
  const output = await mkdtemp(join(tmpdir(), 'gacha-client-'))
  t.after(() => rm(output, { recursive: true, force: true }))
  await build({
    root: repositoryRoot,
    configFile,
    logLevel: 'silent',
    // Keep the loader wrapper readable so the external module ids are asserted
    // from the shipped factory contract instead of minified call sites.
    build: { outDir: output, emptyOutDir: true, minify: false },
  })
  const files = (await readdir(output)).sort()
  assert.deepEqual(files, ['client.js', 'client.js.map'])
  const code = await readFile(join(output, 'client.js'), 'utf8')
  const registration = readClientRegistration(code)
  assert.equal(registration.id, 'dsh-gacha-hub')
  // Radix primitives are bundled; only the shell's React modules stay external.
  assert.deepEqual(requestedModules(code), bundleModules)
  assert.ok(!code.includes('@deepseek-ai/dsh-client-ui-primitives'))
  for (const name of ['client.js', 'client.js.map']) {
    assert.doesNotMatch(
      await readFile(join(output, name), 'utf8'),
      /GITCRYPT|login\/private\/provider\.mjs|createLoginProvider/,
    )
  }
  // Utilities and the scoped normalize sheet are compiled into the bundle;
  // no separate CSS asset is emitted.
  assert.match(code, /--dsw-alias-bg-base/)
  assert.match(code, /\.gh-panel\s*\{/)
  assert.match(code, /--text-base-fontSize:\s*13px/)
  // The Radix dialog must expose the host's foreground modal marker.
  assert.match(code, /aria-modal/)
})
