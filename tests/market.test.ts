import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { matchesGlob } from 'node:path'
import test from 'node:test'
import { parse } from 'yaml'
import en from '../locale/en.json' with { type: 'json' }
import zh from '../locale/zh.json' with { type: 'json' }
import manifest from '../package.json' with { type: 'json' }
import gallery from '../screenshots.json' with { type: 'json' }

const root = new URL('../', import.meta.url)
const repository = 'Altermoe/dsh-gacha-hub'

test('market entry matches the public package, its DSH bundle and both descriptions', async () => {
  const draft = new URL('docs/market/Altermoe__dsh-gacha-hub.yml', root)
  const url = `https://github.com/${repository}`
  assert.deepEqual(parse(await readFile(draft, 'utf8')), {
    url,
    name: repository,
    category: 'fun',
    description: { en: en.meta.description, zh: zh.meta.description },
    icon: `https://raw.githubusercontent.com/${repository}/main/${manifest.icon}`,
  })
  assert.match(en.meta.description, /^.+\.$/)
  assert.match(zh.meta.description, /^.+。$/)
  assert.equal(manifest.repository.url, `git+${url}.git`)
  assert.equal(manifest.publishConfig.access, 'public')
  assert.notEqual(Reflect.get(manifest, 'private'), true)
  const patch = new URL(manifest.dsh.bundle.patch, root)
  assert.equal(patch.href, new URL(manifest.exports['./cordis.patch.yml'], root).href)
  assert.equal(parse(await readFile(patch, 'utf8'))[0].insert[0].name, manifest.name)
})

test('the storefront icon and gallery resolve to packaged PNGs within the repository', async () => {
  const { screenshots } = gallery
  assert.ok(screenshots.length >= 1 && screenshots.length <= 8)
  assert.equal(new Set(screenshots).size, screenshots.length)
  for (const path of [manifest.icon, ...screenshots]) {
    assert.match(path, /^(?:[\w-]+\/)*[\w-]+\.png$/)
    assert.ok(
      manifest.files.some((pattern) => matchesGlob(path, pattern)),
      path,
    )
    const data = await readFile(new URL(path, root))
    assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', path)
    if (path === manifest.icon) {
      assert.ok(data.length <= 256 * 1024)
      assert.equal(data.readUInt32BE(16), 180)
      assert.equal(data.readUInt32BE(20), 180)
    }
  }
})
