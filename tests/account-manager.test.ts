import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { createElement, type ComponentProps, type ReactElement } from 'react'
import { accountId, type Account } from '../src/archive.js'
import { GachaError, type AccountStatus, type HubCall } from '../src/bridge.js'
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

function renderAccountCard(
  t: Translate,
  check: ComponentProps<typeof AccountCard>['check'],
  reauthMethods: typeof loginMethods | [] = loginMethods,
) {
  return renderToStaticMarkup(
    createElement(AccountCard, {
      t,
      call,
      account,
      avatar: undefined,
      check,
      onCheck: () => assert.fail(),
      reauthMethods,
      onReauth: () => assert.fail(),
      onSave: () => assert.fail(),
      onRefreshInfo: async () => assert.fail(),
      onDelete: () => assert.fail(),
      focusList: () => assert.fail(),
    }),
  )
}

test('account info can be refreshed while credential verification is pending', () => {
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (label, params) =>
      dictionary[label].replace(/\{(\w+)\}/g, (_, key: string) => String(params?.[key] ?? ''))
    const html = renderAccountCard(t, { status: undefined, error: undefined }, [])
    const refreshInfo = /<button\b([^>]*gh-btn-ghost[^>]*)>(.*?)<\/button>/.exec(html)
    assert.ok(refreshInfo)
    assert.match(refreshInfo[1] ?? '', /aria-disabled="false"/)
    assert.equal(refreshInfo[2], t('account.info.refresh'))
    assert.match(html, /<button\b[^>]*gh-account-credential[^>]*aria-disabled="true"/)
  }
})

test('credential check failures expose reauthentication when a fresh sign-in method is available', () => {
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (label, params) =>
      dictionary[label].replace(/\{(\w+)\}/g, (_, key: string) => String(params?.[key] ?? ''))
    const render = (
      status: AccountStatus['state'] | undefined,
      reauthMethods: typeof loginMethods | [],
    ) =>
      renderAccountCard(
        t,
        { status: status === undefined ? undefined : { state: status }, error: undefined },
        reauthMethods,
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

test('credential failures show their localized messages below the account actions', () => {
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (label, params) =>
      dictionary[label].replace(/\{(\w+)\}/g, (_, key: string) => String(params?.[key] ?? ''))
    const failures = [
      {
        check: {
          status: {
            state: 'error',
            errorCode: 'rate-limit',
            requestError: { kind: 'retcode', code: -110 },
          },
          error: undefined,
        },
        message: `${t('error.rate-limit')} ${t('account.status.detail.retcode', { code: -110 })}`,
      },
      {
        check: { status: { state: 'valid' }, error: new GachaError('storage') },
        message: t('error.storage'),
      },
    ] as const
    for (const { check, message } of failures) {
      const html = renderAccountCard(t, check)
      const alert = /<p\b([^>]*role="alert"[^>]*)>(.*?)<\/p>/.exec(html)
      assert.ok(alert)
      assert.equal(alert[2], message)
      assert.ok(alert.index > html.indexOf('gh-account-delete'))
      assert.ok(alert.index < html.indexOf('</article>'))
      const description = /\bid="([^"]+)"/.exec(alert[1] ?? '')?.[1]
      assert.ok(description)
      assert.ok(html.includes(`aria-describedby="${description}"`))
    }

    const valid = renderAccountCard(t, { status: { state: 'valid' }, error: undefined })
    assert.doesNotMatch(valid, /role="alert"/)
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
