import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { createElement, type ReactElement } from 'react'
import type { HubCall } from '../src/bridge.js'
import { AccountLogin } from '../src/client/AccountLogin.js'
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
    createElement(AccountManager, {
      t,
      call,
      accounts: [],
      initialPlayer: undefined,
      onAdded: () => assert.fail(),
      onSave: () => assert.fail(),
    }),
  )
  const trigger = html.match(/<button\b[^>]*aria-haspopup="menu"[^>]*>[^<]*/)?.[0]
  assert.ok(trigger)
  assert.ok(trigger.endsWith(`>${t('account.add')}`))
  assert.doesNotMatch(trigger, /\sdisabled=/)
  assert.ok(html.indexOf(trigger) < html.indexOf(t('account.none')))
})

test('login entry points present only the inputs needed to start their own flow', () => {
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (label) => dictionary[label]
    const renderLogin = (method: 'qr' | 'sms' | 'cookie') =>
      renderToStaticMarkup(
        createElement(AccountLogin, {
          t,
          call,
          method,
          initialPlayer: undefined,
          onBack: () => assert.fail(),
          onAdded: () => assert.fail(),
        }),
      )

    const cookie = renderLogin('cookie')
    assert.ok(cookie.includes(t('account.login.cookie')))
    assert.match(cookie, /<input\b[^>]+type="password"[^>]+autoComplete="off"/)
    assert.ok(!cookie.includes(t('account.login.phone')))

    const sms = renderLogin('sms')
    assert.ok(sms.includes(t('account.login.phone')))
    assert.match(sms, /<input\b[^>]+type="tel"[^>]+autoComplete="tel-national"/)
    assert.ok(sms.includes(t('account.login.sendCode')))
    assert.ok(!sms.includes(t('account.login.codeSent')))

    const qr = renderLogin('qr')
    assert.ok(qr.includes(t('account.login.qrStart')))
    assert.doesNotMatch(qr, /<input\b/)
  }
})
