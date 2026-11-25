import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { scopeThemeVariables } from '../src/client/styles/scope.js'
import config from '../uno.config.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const themeTokens = /^var\(--(?:dsw|dsh|ds|gh)-/
// Radix publishes its own runtime variables (e.g. the select trigger width).
const customProperties = /var\((--[a-z0-9-]+)/gi
const allowedProperty = /^--(?:dsw|dsh|ds|gh|radix)-/

async function sourceFiles(dir: string): Promise<string[]> {
  const files: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...(await sourceFiles(path)))
    else files.push(path)
  }
  return files
}

test('design tokens map onto host theme variables', () => {
  const theme = config.theme ?? {}
  for (const [name, value] of Object.entries(theme.colors ?? {})) {
    assert.match(String(value), themeTokens, `color ${name}`)
  }
  for (const [name, value] of Object.entries(theme.radius ?? {})) {
    assert.match(String(value), /^var\(--dsw-radius-/, `radius ${name}`)
  }
  for (const [name, steps] of Object.entries(theme.text ?? {})) {
    const text = steps as { fontSize?: string; lineHeight?: string }
    assert.match(String(text.fontSize), /^\d+px$/, `text ${name} size`)
    assert.match(String(text.lineHeight), /^\d+px$/, `text ${name} line height`)
  }
  assert.ok(Object.keys(config.shortcuts ?? {}).every((name) => name.startsWith('gh-')))
})

test('design-system sources reference only host and plugin variables', async () => {
  for (const path of [join(root, 'uno.config.ts'), join(root, 'src/client/styles/base.css')]) {
    const source = await readFile(path, 'utf8')
    for (const match of source.matchAll(customProperties)) {
      assert.match(match[1] ?? '', allowedProperty, `${path}: ${match[1]}`)
    }
  }
})

test('utilities theme variables are scoped to the plugin surfaces', () => {
  const pretty = ':root, :host { --spacing: 0.25rem; }\n.m-1 { margin: 4px; }'
  assert.equal(
    scopeThemeVariables(pretty),
    '.gh-scope{ --spacing: 0.25rem; }\n.m-1 { margin: 4px; }',
  )
  const minified = ':root,:host{--text-base-fontSize:13px}.flex{display:flex}'
  assert.equal(
    scopeThemeVariables(minified),
    '.gh-scope{--text-base-fontSize:13px}.flex{display:flex}',
  )
  // A stylesheet without the theme preflight is left untouched.
  assert.equal(scopeThemeVariables('.flex{display:flex}'), '.flex{display:flex}')
})

test('client code does not import Harness Client packages', async () => {
  for (const path of await sourceFiles(join(root, 'src'))) {
    const source = await readFile(path, 'utf8')
    assert.ok(
      !/from\s+'@deepseek-ai\/dsh-client-/.test(source),
      `${path} imports a Harness Client package`,
    )
  }
})
