import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import { build, createServer, normalizePath, type ViteDevServer } from 'vite'
import { games } from '../src/preferences.js'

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

test('Vite dev publishes DSH-compatible Client bundles on stylesheet, locale, icon and banner edits', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'gacha-vite-'))
  const src = join(root, 'src/client')
  const css = join(src, 'base.css')
  const locale = join(root, 'locale/en.json')
  const banner = join(root, 'assets/banners/genshin.json')
  const icon = join(root, 'assets/game-icons/game.webp')
  const iconCss = 'background-image: url(../../assets/game-icons/game.webp);'
  const firstIcon = Buffer.from('initial icon')
  const nextIcon = Buffer.from('updated icon')
  const drawIconDir = join(root, 'assets/draw-items/genshin')
  const drawIcon = join(drawIconDir, '10000021.webp')
  const firstDrawIcon = Buffer.from('initial draw icon')
  const nextDrawIcon = Buffer.from('updated draw icon')
  const typeIconDir = join(drawIconDir, 'types')
  const typeIcon = join(typeIconDir, 'sword.webp')
  const firstTypeIcon = Buffer.from('initial type icon')
  const starRailIconDir = join(root, 'assets/draw-items/star-rail')
  const starRailIcon = join(starRailIconDir, '1224.webp')
  const firstStarRailIcon = Buffer.from('initial Star Rail icon')
  const output = join(root, 'lib/client.js')
  let vite: ViteDevServer | undefined
  t.after(async () => {
    await vite?.close()
    await rm(root, { recursive: true, force: true })
  })
  await Promise.all([
    mkdir(src, { recursive: true }),
    mkdir(join(root, 'locale')),
    mkdir(join(root, 'assets/game-icons'), { recursive: true }),
    mkdir(join(root, 'assets/banners'), { recursive: true }),
    mkdir(drawIconDir, { recursive: true }),
    mkdir(typeIconDir, { recursive: true }),
    mkdir(starRailIconDir, { recursive: true }),
  ])
  await Promise.all([
    writeFile(css, `.fixture { color: red; ${iconCss} }`),
    writeFile(locale, '{"title":"Before"}'),
    writeFile(icon, firstIcon),
    writeFile(banner, '[{"start":"before"}]'),
    copyFile(
      join(repositoryRoot, 'assets/banners/items.json'),
      join(root, 'assets/banners/items.json'),
    ),
    copyFile(join(repositoryRoot, 'src/client/items.ts'), join(src, 'items.ts')),
    writeFile(drawIcon, firstDrawIcon),
    writeFile(typeIcon, firstTypeIcon),
    writeFile(starRailIcon, firstStarRailIcon),
    copyFile(join(repositoryRoot, 'src/client/item-icons.ts'), join(src, 'item-icons.ts')),
    copyFile(
      join(repositoryRoot, 'src/client/draw-item-names.json'),
      join(src, 'draw-item-names.json'),
    ),
    copyFile(
      join(repositoryRoot, 'src/client/draw-item-weapon-types.json'),
      join(src, 'draw-item-weapon-types.json'),
    ),
    copyFile(
      join(repositoryRoot, 'src/client/star-rail-item-names.json'),
      join(src, 'star-rail-item-names.json'),
    ),
    writeFile(
      join(src, 'index.tsx'),
      `import { useState } from 'react'
import base from './base.css?inline'
import utilities from 'virtual:uno.css?inline'
import en from '../../locale/en.json'
import banners from '../../assets/banners/genshin.json'
import { drawItemIcons, drawItemTypeIcons } from './item-icons.js'
export const firstBanner = banners[0].start
export const css = \`\${base}\\n\${utilities}\`
export const title = en.title
export const drawIcon = drawItemIcons.genshin.get('10000021')
export const missingDrawIcon = drawItemIcons.genshin.get('0')
export const starRailIcon = drawItemIcons['star-rail'].get('10000021')
export const starRailDrawIcon = drawItemIcons['star-rail'].get('1224')
export const typeIcon = drawItemTypeIcons.get('sword')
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
  assert.equal(initial.firstBanner, 'before')
  assert.match(String(initial.css), /color:\s*red/)
  // The fixture imports both halves of the real style pipeline, so a missing
  // UnoCSS plugin in the linked rebuild fails here instead of only in dev.
  assert.match(String(initial.css), /display:\s*flex/)
  assert.ok(String(initial.css).includes(firstIcon.toString('base64')))
  assert.equal(initial.drawIcon, `data:image/webp;base64,${firstDrawIcon.toString('base64')}`)
  assert.equal(initial.typeIcon, `data:image/webp;base64,${firstTypeIcon.toString('base64')}`)
  assert.equal(initial.missingDrawIcon, undefined)
  assert.equal(initial.starRailIcon, undefined)
  assert.equal(
    initial.starRailDrawIcon,
    `data:image/webp;base64,${firstStarRailIcon.toString('base64')}`,
  )
  const map = JSON.parse(await readFile(`${output}.map`, 'utf8')) as { sources: string[] }
  assert.ok(map.sources.includes('../src/client/index.tsx'))

  async function waitForUpdate(matches: (client: Record<string, unknown>) => boolean) {
    for (let i = 0; i < 100; i++) {
      const updated = loadDshClient(await readFile(output, 'utf8'), fixtureModules)
      if (matches(updated)) return
      await setTimeout(50)
    }
    assert.fail('Vite did not publish the updated linked Client bundle')
  }

  await Promise.all([
    writeFile(css, `.fixture { color: blue; ${iconCss} }`),
    writeFile(locale, '{"title":"After"}'),
  ])
  await waitForUpdate(
    (client) => client.title === 'After' && /color:\s*blue/.test(String(client.css)),
  )

  await writeFile(banner, '[{"start":"after"}]')
  await waitForUpdate((client) => client.firstBanner === 'after')

  await writeFile(icon, nextIcon)
  await waitForUpdate((client) => String(client.css).includes(nextIcon.toString('base64')))

  await writeFile(drawIcon, nextDrawIcon)
  await waitForUpdate(
    (client) => client.drawIcon === `data:image/webp;base64,${nextDrawIcon.toString('base64')}`,
  )
})

test('Vite dev denies direct and raw requests for private login and history sources', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'gacha-vite-private-'))
  const client = join(root, 'src/client')
  const privateDir = join(root, 'login/private')
  const privateFiles = ['provider.mjs', 'history.mjs', 'legacy-history.mjs']
  let vite: ViteDevServer | undefined
  t.after(async () => {
    await vite?.close()
    await rm(root, { recursive: true, force: true })
  })
  await Promise.all([mkdir(client, { recursive: true }), mkdir(privateDir, { recursive: true })])
  await Promise.all([
    writeFile(join(client, 'index.tsx'), 'export const fixture = "client"'),
    ...privateFiles.map((file) =>
      writeFile(join(privateDir, file), 'export const fixture = "private"'),
    ),
  ])
  vite = await createServer({ root, configFile, logLevel: 'silent' })
  await vite.listen(0)
  const address = vite.httpServer?.address()
  assert.ok(address && typeof address !== 'string')
  const origin = `http://127.0.0.1:${address.port}`
  const ordinary = await fetch(`${origin}/src/client/index.tsx`)
  await ordinary.body?.cancel()
  assert.equal(ordinary.status, 200)
  const paths = privateFiles.flatMap((file) => [
    `/login/private/${file}`,
    `/login/private/${file}?raw`,
    `/@fs/${normalizePath(join(privateDir, file))}`,
  ])
  for (const path of paths) {
    const response = await fetch(`${origin}${path}`)
    await response.body?.cancel()
    assert.equal(response.status, 403, path)
  }
})

test('Client bundle requests only host platform modules and inlines its stylesheet and icons', async (t) => {
  const output = await mkdtemp(join(tmpdir(), 'gacha-client-'))
  t.after(() => rm(output, { recursive: true, force: true }))
  await build({
    root: repositoryRoot,
    configFile,
    logLevel: 'silent',
    // Keep the loader wrapper readable so the external module ids are asserted
    // from the shipped factory contract instead of minified call sites.
    build: { outDir: output, emptyOutDir: true, minify: false, cssMinify: true },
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
      /GITCRYPT|login\/private\/|createLoginProvider|createOpenHistory/,
    )
  }
  // The standalone theme and its utilities are delivered with the client.
  assert.match(code, /\.gh-scope\s*\{[^{}]*--gh-[\w-]+\s*:/)
  // Preserve native color-scheme resolution when the host supplies no theme variables.
  assert.match(code, /light-dark\(\s*#0f1115\s*,\s*#f9fafb\s*\)/i)
  assert.doesNotMatch(code, /var\(\s*--(?:dsw|dsh|ds)-/)
  assert.match(code, /\.gh-panel\s*\{/)
  assert.match(code, /--text-base-fontSize:\s*13px/)
  for (const game of games) {
    const icon = await readFile(join(repositoryRoot, 'assets/game-icons', `${game}.webp`))
    assert.ok(code.includes(`data:image/webp;base64,${icon.toString('base64')}`), game)
  }
  const amberIcon = await readFile(join(repositoryRoot, 'assets/draw-items/genshin/10000021.webp'))
  assert.ok(code.includes(`data:image/webp;base64,${amberIcon.toString('base64')}`))
  const swordTypeIcon = await readFile(
    join(repositoryRoot, 'assets/draw-items/genshin/types/sword.webp'),
  )
  assert.ok(code.includes(`data:image/webp;base64,${swordTypeIcon.toString('base64')}`))
  const marchSeventhIcon = await readFile(
    join(repositoryRoot, 'assets/draw-items/star-rail/1224.webp'),
  )
  assert.ok(code.includes(`data:image/webp;base64,${marchSeventhIcon.toString('base64')}`))
  // The Radix dialog must expose the host's foreground modal marker.
  assert.match(code, /aria-modal/)
})

test('prepare rebuilds lib without replacing the watched Host paths', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'gacha-prepare-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const output = join(root, 'lib')
  const host = join(output, 'host')
  const entry = join(host, 'index.js')
  const obsolete = join(host, 'obsolete.js')
  const dependencies = join(root, 'node_modules')
  const script = join(root, 'scripts/prepare.mjs')
  await Promise.all([
    mkdir(host, { recursive: true }),
    mkdir(join(root, 'src/host'), { recursive: true }),
    mkdir(join(root, 'scripts')),
    mkdir(dependencies),
  ])
  await Promise.all([
    copyFile(join(repositoryRoot, 'scripts/prepare.mjs'), script),
    symlink(
      join(repositoryRoot, 'node_modules/typescript'),
      join(dependencies, 'typescript'),
      'junction',
    ),
    symlink(join(repositoryRoot, 'node_modules/vite'), join(dependencies, 'vite'), 'junction'),
    writeFile(
      join(root, 'package.json'),
      '{"type":"module","exports":{"./client":"./lib/client.js"}}',
    ),
    writeFile(
      join(root, 'tsconfig.build.json'),
      '{"compilerOptions":{"rootDir":"src","types":[]},"include":["src/host/index.ts"]}',
    ),
    writeFile(
      join(root, 'vite.config.mjs'),
      `export default { build: { emptyOutDir: false, lib: { entry: 'src/client.ts', formats: ['es'], fileName: () => 'client.js' } } }`,
    ),
    writeFile(join(root, 'src/host/index.ts'), 'export const revision = "current Host"'),
    writeFile(join(root, 'src/client.ts'), 'export const revision = "current Client"'),
    writeFile(entry, 'old Host'),
    writeFile(join(output, 'client.js'), 'old Client'),
    writeFile(obsolete, 'obsolete Host file'),
  ])
  const watchedPaths = [output, host, entry]
  const identities = () => Promise.all(watchedPaths.map(async (path) => (await stat(path)).ino))
  const before = await identities()

  await promisify(execFile)(process.execPath, [script], { cwd: root })

  assert.deepEqual(await identities(), before)
  assert.match(await readFile(entry, 'utf8'), /current Host/)
  assert.match(await readFile(join(output, 'client.js'), 'utf8'), /current Client/)
  await assert.rejects(stat(obsolete), { code: 'ENOENT' })
})
