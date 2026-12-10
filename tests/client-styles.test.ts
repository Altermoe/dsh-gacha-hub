import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createGenerator } from 'unocss'
import { scopeThemeVariables } from '../src/client/styles/scope.js'
import config from '../uno.config.js'

const root = fileURLToPath(new URL('..', import.meta.url))

async function sourceFiles(dir: string): Promise<string[]> {
  const files: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...(await sourceFiles(path)))
    else files.push(path)
  }
  return files
}

test('colors, radii and shadows resolve from the theme on each plugin surface', async () => {
  const theme = config.theme ?? {}
  const sheet = await readFile(join(root, 'src/client/styles/theme.css'), 'utf8')
  const definitions = new Set<string>()
  for (const [block] of sheet.matchAll(/\.gh-scope\s*\{[^{}]*\}/g)) {
    for (const [name] of block.matchAll(/--gh-[\w-]+(?=\s*:)/g)) definitions.add(name)
  }
  for (const tokens of [theme.colors, theme.radius, theme.shadow]) {
    assert.ok(tokens && Object.keys(tokens).length > 0)
    for (const [name, value] of Object.entries(tokens)) {
      const property = /^var\((--gh-[\w-]+)\)$/.exec(String(value))?.[1]
      assert.ok(property && definitions.has(property), `${name} has no scoped token for ${value}`)
    }
  }
  for (const [name, steps] of Object.entries(theme.text ?? {})) {
    const text = steps as { fontSize?: string; lineHeight?: string }
    assert.match(String(text.fontSize), /^\d+px$/, `text ${name} size`)
    assert.match(String(text.lineHeight), /^\d+px$/, `text ${name} line height`)
  }
  assert.ok(Object.keys(config.shortcuts ?? {}).every((name) => name.startsWith('gh-')))
})

test('client styles depend only on plugin tokens and Radix runtime geometry', async () => {
  const paths = [join(root, 'uno.config.ts'), ...(await sourceFiles(join(root, 'src/client')))]
  for (const path of paths) {
    const source = await readFile(path, 'utf8')
    for (const [, property] of source.matchAll(/var\(\s*(--[\w-]+)/g)) {
      assert.match(property ?? '', /^--(?:gh|radix)-/, `${path}: ${property}`)
    }
  }
})

test('the panel has a top gap and a themed separator above the full layout', async () => {
  const uno = await createGenerator(config)
  const { css } = await uno.generate(new Set(['gh-panel', 'gh-body']), {
    preflights: false,
    minify: true,
  })
  const panel = /\.gh-panel\{([^{}]*)\}/.exec(css)?.[1]
  const body = /\.gh-body\{([^{}]*)\}/.exec(css)?.[1]
  assert.ok(panel && body)
  assert.match(panel, /padding-top:[^;]+/)
  assert.match(body, /border-top-width:1px/)
  assert.match(body, /border-top-style:solid/)
  assert.match(body, /border-color:[^;]*var\(--gh-line-strong\)/)
})

test('the popup backdrop covers the viewport between the dialog and popup', async () => {
  const uno = await createGenerator(config)
  const { css } = await uno.generate(new Set(['gh-popup-backdrop', 'gh-dialog', 'gh-popover']), {
    preflights: false,
    minify: true,
  })
  const backdrop = /\.gh-popup-backdrop\{([^{}]*)\}/.exec(css)?.[1]
  assert.ok(backdrop)
  assert.match(backdrop, /(?:^|;)inset:0(?:;|$)/)
  assert.match(backdrop, /(?:^|;)position:fixed(?:;|$)/)
  assert.match(backdrop, /(?:^|;)pointer-events:auto(?:;|$)/)

  const zIndex = (selector: string) =>
    Number(new RegExp(`\\.${selector}\\{[^{}]*z-index:(\\d+)`).exec(css)?.[1])
  assert.ok(zIndex('gh-dialog') < zIndex('gh-popup-backdrop'))
  assert.ok(zIndex('gh-popup-backdrop') < zIndex('gh-popover'))
})

test('selected navigation and filters use the same fill and foreground as primary buttons', async () => {
  const uno = await createGenerator(config)
  const { css } = await uno.generate(new Set(['gh-btn-primary', 'gh-nav-item', 'gh-chip']), {
    preflights: false,
    minify: true,
  })
  const rules = Array.from(css.replaceAll('"', '').matchAll(/([^{}]+)\{([^{}]*)\}/g))
  for (const selector of [
    '.gh-btn-primary',
    '.gh-nav-item[aria-current=page]',
    '.gh-chip[aria-pressed=true]',
  ]) {
    const rule = rules.find(([, selectors]) =>
      selectors?.trim().split(/,\s*/).includes(selector),
    )?.[2]
    assert.ok(rule, `Missing ${selector}`)
    assert.match(rule, /background-color:[^;]*var\(--gh-primary\)/, selector)
    assert.match(rule, /(?:^|;)color:[^;]*var\(--gh-primary-ink\)/, selector)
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
