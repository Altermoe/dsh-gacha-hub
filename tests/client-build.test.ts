import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import { createServer, type ViteDevServer } from 'vite'

const configFile = fileURLToPath(new URL('../vite.config.mjs', import.meta.url))

function loadDshClient(code: string) {
  let registration:
    | { id: string; factory(require: (id: string) => unknown): Record<string, unknown> }
    | undefined
  runInNewContext(code, {
    window: {
      __ModuleLoader__: {
        load: (value: typeof registration) => {
          registration = value
        },
      },
    },
  })
  assert.ok(registration)
  assert.equal(registration.id, 'dsh-gacha-hub')
  const imports: string[] = []
  const client = registration.factory((id) => {
    imports.push(id)
    return {}
  })
  assert.deepEqual(imports.toSorted(), ['react', 'react/jsx-runtime'])
  return client
}

test('Vite dev publishes DSH-compatible Client bundles on stylesheet and locale edits', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'gacha-vite-'))
  const src = join(root, 'src/client')
  const css = join(src, 'panel.css')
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
import styles from './panel.css?inline'
import en from '../../locale/en.json'
export const css = styles
export const title = en.title
export function Panel() {
  return <span>{useState(title)[0]}</span>
}`,
    ),
  ])
  vite = await createServer({
    root,
    configFile,
    logLevel: 'silent',
    server: { middlewareMode: true },
  })

  const initial = loadDshClient(await readFile(output, 'utf8'))
  assert.equal(initial.title, 'Before')
  assert.match(String(initial.css), /color:\s*red/)
  const revision = (await stat(output)).mtimeMs
  const map = JSON.parse(await readFile(`${output}.map`, 'utf8')) as { sources: string[] }
  assert.ok(map.sources.includes('../src/client/index.tsx'))

  await Promise.all([
    writeFile(css, '.fixture { color: blue; }'),
    writeFile(locale, '{"title":"After"}'),
  ])
  for (let i = 0; i < 100; i++) {
    const updated = loadDshClient(await readFile(output, 'utf8'))
    if (updated.title === 'After' && /color:\s*blue/.test(String(updated.css))) {
      assert.notEqual((await stat(output)).mtimeMs, revision)
      return
    }
    await setTimeout(50)
  }
  assert.fail('Vite did not publish the updated linked Client bundle')
})
