import assert from 'node:assert/strict'
import test from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import { apply, Config, name } from '../src/index.js'

test('exports the stable plugin name', () => {
  assert.equal(name, 'gacha-hub')
})

test('loads preferences in a profile without the optional Web services', async (t) => {
  const root = new Context()
  const plugin = root.plugin({ apply, Config })
  t.after(() => plugin.dispose())
  await plugin
})

test('exposes validated live preferences with zero-configuration defaults', () => {
  const defaults = Config({})
  assert.equal(defaults.defaultPage.get(), 'overview')
  assert.equal(defaults.historyLimit.get(), 6)

  const options = Config({ defaultPage: 'star-rail', historyLimit: 3 })
  assert.equal(options.defaultPage.get(), 'star-rail')
  assert.equal(options.historyLimit.get(), 3)
  assert.throws(() => Config(JSON.parse('{"defaultPage":"unknown"}')))
  assert.throws(() => Config({ historyLimit: 0 }))
  assert.throws(() => Config({ historyLimit: 1.5 }))
  assert.throws(() => Config({ historyLimit: 51 }))
})
