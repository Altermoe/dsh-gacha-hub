import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { createElement, type ReactElement } from 'react'
import { accountId, type Account } from '../src/archive.js'
import type { AccountStatus, HubCall } from '../src/bridge.js'
import { AccountLogin } from '../src/client/AccountLogin.js'
import { AccountCard } from '../src/client/AccountManager.js'
import { dictionaries, pageName, type Translate } from '../src/client/copy.js'
import { loginMethods } from '../src/login.js'

const { renderToStaticMarkup } = createRequire(import.meta.url)('react-dom/server') as {
  renderToStaticMarkup: (element: ReactElement) => string
}
const call: HubCall = async (endpoint) => assert.fail(`Unexpected RPC: ${endpoint}`)
const account: Account = {
  id: accountId('genshin', '100000001'),
  game: 'genshin',
  uid: '100000001',
  alias: 'Lantern',
  player: 'Owner',
  timezone: 8,
  records: [],
}

test('credential check failures expose reauthentication when a fresh sign-in method is available', () => {
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (label, params) =>
      dictionary[label].replace(/\{(\w+)\}/g, (_, key: string) => String(params?.[key] ?? ''))
    const render = (
      status: AccountStatus['state'] | undefined,
      reauthMethods: typeof loginMethods | [],
    ) =>
      renderToStaticMarkup(
        createElement(AccountCard, {
          t,
          call,
          account,
          check: { status: status === undefined ? undefined : { state: status }, error: undefined },
          onCheck: () => assert.fail(),
          reauthMethods,
          onReauth: () => assert.fail(),
          onSave: () => assert.fail(),
          onDelete: () => assert.fail(),
          focusList: () => assert.fail(),
        }),
      )

    for (const state of ['error', 'expired', 'missing', 'unavailable'] as const) {
      const html = render(state, loginMethods)
      assert.match(html, /class="gh-account-reauth"[^>]*aria-haspopup="menu"/)
      assert.ok(html.includes(t('account.reauth')))
      assert.ok(
        html.includes(t('account.status.refresh', { status: t(`account.status.${state}`) })),
      )
    }
    for (const html of [
      render('valid', loginMethods),
      render(undefined, loginMethods),
      render('expired', []),
    ]) {
      assert.doesNotMatch(html, /aria-haspopup="menu"/)
    }
  }
})

test('each reauthentication method identifies the target account throughout sign-in', () => {
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (label, params) =>
      dictionary[label].replace(/\{(\w+)\}/g, (_, key: string) => String(params?.[key] ?? ''))
    const labels = {
      qr: 'account.login.qrStart',
      sms: 'account.login.sendCode',
      cookie: 'account.login.cookie',
    } as const
    for (const method of loginMethods) {
      const html = renderToStaticMarkup(
        createElement(AccountLogin, {
          t,
          call,
          game: account.game,
          target: account,
          method,
          initialPlayer: undefined,
          onBack: () => assert.fail(),
          onAdded: () => assert.fail(),
        }),
      )
      assert.ok(
        html.includes(
          t('account.reauth.target', { game: pageName(t, account.game), uid: account.uid }),
        ),
      )
      assert.ok(html.includes(t(labels[method])))
      assert.ok(html.includes(t('account.login.back')))
      assert.ok(!html.includes(t('account.login.shareHint')))
    }
  }
})
