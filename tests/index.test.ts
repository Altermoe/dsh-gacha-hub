import assert from 'node:assert/strict'
import test from 'node:test'
import type { Context } from '@deepseek-ai/cordis'
import { apply, name } from '../src/index.js'

test('exports the stable plugin name', () => {
  assert.equal(name, 'gacha-hub')
})

test('initializes without runtime side effects', () => {
  assert.doesNotThrow(() => apply({} as Context))
})
