import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { createElement, type ReactElement } from 'react'
import type { HubCall } from '../src/bridge.js'
import { AccountManager } from '../src/client/Actions.js'
import { dictionaries, type Translate } from '../src/client/copy.js'
import { Panel } from '../src/client/Panel.js'

const { renderToStaticMarkup } = createRequire(import.meta.url)('react-dom/server') as {
  renderToStaticMarkup: (element: ReactElement) => string
}
const call: HubCall = async (endpoint) => assert.fail(`Unexpected RPC: ${endpoint}`)

test('the toolbar exposes two disabled refresh controls instead of history-link sync', () => {
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (label) => dictionary[label]
    const buttons = renderToStaticMarkup(
      createElement(Panel, { t, config: undefined, call }),
    ).match(/<button\b[^>]*>/g)
    assert.ok(buttons)

    for (const label of ['refresh.incremental', 'refresh.full'] as const) {
      const refresh = buttons.find((button) => button.includes(`aria-label="${t(label)}"`))
      assert.ok(refresh, `Missing toolbar control ${t(label)}`)
      assert.match(refresh, /\sdisabled=""/)
      assert.ok(refresh.includes(`aria-description="${t('refresh.unavailable')}"`))
    }

    assert.ok(buttons.every((button) => !/aria-label="(?:Sync|同步)(?:"| ·)/.test(button)))
  }
})

test('the empty account manager still exposes its login methods menu', () => {
  const t: Translate = (label) => dictionaries.zh[label]
  const html = renderToStaticMarkup(
    createElement(AccountManager, { t, call, accounts: [], onSave: () => assert.fail() }),
  )
  const trigger = html.match(/<button\b[^>]*aria-haspopup="menu"[^>]*>[^<]*/)?.[0]
  assert.ok(trigger)
  assert.ok(trigger.endsWith(`>${t('account.add')}`))
  assert.doesNotMatch(trigger, /\sdisabled=/)
  assert.ok(html.indexOf(trigger) < html.indexOf(t('account.none')))
})
