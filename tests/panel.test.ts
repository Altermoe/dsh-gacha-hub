import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { createElement, type ReactElement } from 'react'
import { accountId, type Account } from '../src/archive.js'
import { GachaError, type HubCall, type RefreshProgress } from '../src/bridge.js'
import { AccountLogin } from '../src/client/AccountLogin.js'
import { AccountManager } from '../src/client/AccountManager.js'
import {
  dictionaries,
  navName,
  pageName,
  playerFromOption,
  playerName,
  playerOptions,
  playerOptionValue,
  type Translate,
} from '../src/client/copy.js'
import { GameDetails } from '../src/client/Dashboard.js'
import { DiagnosticEntries, DiagnosticsPanel } from '../src/client/DiagnosticsPanel.js'
import { GameAccountSelect } from '../src/client/GameAccountSelect.js'
import { drawItemIcons, drawItemTypeIcons } from '../src/client/item-icons.js'
import { Panel } from '../src/client/Panel.js'
import { RefreshActivity, RefreshForm, RefreshPanel } from '../src/client/RefreshPanel.js'
import { updateOpenPopup } from '../src/client/ui/Popup.js'
import { getDraws, getPlayerScope } from '../src/client/view.js'
import type { DiagnosticEntry } from '../src/diagnostics.js'
import { games, pages } from '../src/preferences.js'

const { renderToStaticMarkup } = createRequire(import.meta.url)('react-dom/server') as {
  renderToStaticMarkup: (element: ReactElement) => string
}
const call: HubCall = async (endpoint) => assert.fail(`Unexpected RPC: ${endpoint}`)

test('opening a popup replaces the active popup and a stale close preserves its replacement', () => {
  const options = updateOpenPopup(undefined, 'account', true)
  assert.equal(options, 'account')

  const menu = updateOpenPopup(options, 'refresh', true)
  assert.equal(menu, 'refresh')
  assert.equal(updateOpenPopup(menu, 'account', false), 'refresh')
  assert.equal(updateOpenPopup(menu, 'refresh', false), undefined)
})

test('the overview can filter by a user with no accounts or by unassigned accounts', () => {
  const [first, second, unnamed, unassigned] = ['AAA', 'AAA', '', null].map(
    (player, index): Account => {
      const game = 'genshin'
      const uid = String(100000001 + index)
      return { id: accountId(game, uid), game, uid, alias: '', player, timezone: 8, records: [] }
    },
  )
  assert.ok(first && second && unnamed && unassigned)
  const namedAccounts = [first, second]
  const allAccounts = [...namedAccounts, unnamed]

  assert.deepEqual(getPlayerScope([], undefined), { players: [], player: undefined, accounts: [] })
  assert.deepEqual(getPlayerScope(namedAccounts, 'AAA'), {
    players: ['AAA'],
    player: 'AAA',
    accounts: namedAccounts,
  })
  assert.deepEqual(getPlayerScope(allAccounts, ''), {
    players: ['AAA', ''],
    player: '',
    accounts: [unnamed],
  })
  assert.deepEqual(getPlayerScope(namedAccounts, ''), {
    players: ['AAA'],
    player: undefined,
    accounts: namedAccounts,
  })
  const users = [
    { id: '', name: '' },
    { id: 'AAA', name: 'Renamed AAA' },
    { id: 'BBB', name: 'B' },
  ]
  const accounts = [...allAccounts, unassigned]
  const available = ['', 'AAA', 'BBB', null]
  assert.deepEqual(getPlayerScope(accounts, undefined, users), {
    players: available,
    player: undefined,
    accounts,
  })
  assert.deepEqual(getPlayerScope(accounts, 'BBB', users), {
    players: available,
    player: 'BBB',
    accounts: [],
  })
  assert.deepEqual(getPlayerScope(accounts, null, users), {
    players: available,
    player: null,
    accounts: [unassigned],
  })
  assert.deepEqual(getPlayerScope(allAccounts, null, users), {
    players: ['', 'AAA', 'BBB'],
    player: undefined,
    accounts: allAccounts,
  })
  assert.deepEqual(getPlayerScope(allAccounts, 'BBB', users.slice(0, 2)), {
    players: ['', 'AAA'],
    player: undefined,
    accounts: allAccounts,
  })
  assert.deepEqual(getPlayerScope([], undefined, users.slice(0, 1)), {
    players: [''],
    player: undefined,
    accounts: [],
  })

  const t: Translate = (label) => dictionaries.en[label]
  assert.equal(playerName(t, 'AAA', users), 'Renamed AAA')
  const options = playerOptions(t, users)
  assert.deepEqual(
    options.map(({ value }) => playerFromOption(value)),
    available,
  )
  assert.deepEqual(
    available.map(playerOptionValue),
    options.map(({ value }) => value),
  )
})

test('overview puts user management beside the user filter and keeps game account management in the toolbar', () => {
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (label) => dictionary[label]
    const markup = renderToStaticMarkup(createElement(Panel, { t, config: undefined, call }))
    const controls = /<div class="gh-header-selector gh-user-controls">(.*?)<\/div>/.exec(
      markup,
    )?.[1]
    assert.ok(controls)
    assert.match(controls, /aria-haspopup="menu"/)
    assert.ok(controls.includes(t('user.all')))
    const manage = controls.match(/<button\b[^>]*\bgh-user-manage\b[^>]*>/)?.[0]
    assert.ok(manage)
    assert.ok(manage.includes(`aria-label="${t('user.manage')}"`))
    assert.match(manage, /aria-haspopup="dialog"/)
    assert.ok(markup.includes(`aria-label="${t('account.manage')}"`))
  }
})

test('both refresh buttons pair their dialog trigger with a separately named source menu', () => {
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (label, params) =>
      dictionary[label].replace('{mode}', String(params?.mode))
    const html = renderToStaticMarkup(createElement(Panel, { t, config: undefined, call }))
    const header = /<\/nav><section class="gh-main"[^>]*><header\b[^>]*>(.*?)<\/header>/.exec(
      html,
    )?.[1]
    assert.ok(header, 'The toolbar belongs to the content section beside the game navigation')
    const buttons = header.match(/<button\b[^>]*>/g)
    assert.ok(buttons)

    for (const label of ['refresh.incremental', 'refresh.full'] as const) {
      const refresh = buttons.find((button) => button.includes(`aria-label="${t(label)}"`))
      assert.ok(refresh, `Missing toolbar control ${t(label)}`)
      assert.match(refresh, /\sdisabled=""/)
      assert.match(refresh, /aria-haspopup="dialog"/)
      const options = buttons.find((button) =>
        button.includes(`aria-label="${t('refresh.options', { mode: t(label) })}"`),
      )
      assert.ok(options)
      assert.match(options, /\sdisabled=""/)
      assert.match(options, /aria-haspopup="menu"/)
    }

    assert.ok(buttons.every((button) => !/aria-label="(?:Sync|同步)(?:"| ·)/.test(button)))
  }
})

test('page navigation shows decorative icons alongside localized page labels', () => {
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (label) => dictionary[label]
    const markup = renderToStaticMarkup(createElement(Panel, { t, config: undefined, call }))
    const navigation = markup.match(/<nav\b[^>]*>(.*?)<\/nav>/)?.[1]
    assert.ok(navigation)
    const buttons = [...navigation.matchAll(/<button\b[^>]*>.*?<\/button>/g)].map(
      ([button]) => button,
    )
    assert.equal(buttons.length, pages.length)
    for (const [index, page] of pages.entries()) {
      const button = buttons[index]
      assert.ok(button)
      assert.ok(button.includes(`data-game="${page}"`))
      assert.ok(button.includes(`title="${pageName(t, page)}"`))
      assert.ok(button.includes(`<span class="gh-nav-icon" aria-hidden="true">`))
      assert.ok(button.endsWith(`${navName(t, page)}</button>`))
    }
  }
})

test('game details show the first page of localized records with empty icon slots', () => {
  const account: Account = {
    id: 'genshin_100000001',
    game: 'genshin',
    uid: '100000001',
    alias: '',
    player: '',
    timezone: 8,
    records: [
      {
        id: '1234567890123456781',
        pool: '301',
        itemId: '1001',
        time: '2026-01-01T00:00:00.000Z',
        name: 'Older item',
      },
      {
        id: '1234567890123456782',
        pool: '400',
        itemId: '999999999999',
        time: '2026-01-02T00:00:00.000Z',
        name: 'Unmapped item',
        rank: '5',
      },
      {
        id: '1234567890123456783',
        pool: '400',
        itemId: '',
        time: '2026-01-03T00:00:00.000Z',
        name: 'Item without an ID',
      },
    ],
  }
  const draws = getDraws([account])
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (label, params) =>
      dictionary[label].replace(/\{(\w+)\}/g, (_, key: string) => String(params?.[key] ?? ''))
    const html = renderToStaticMarkup(
      createElement(GameDetails, {
        t,
        game: account.game,
        accountCount: 1,
        draws,
        historyLimit: 2,
      }),
    )

    const tabList = html.match(/<div\b[^>]*role="tablist"[^>]*>/)?.[0]
    assert.ok(tabList?.includes(`aria-label="${t('game.views')}"`))
    const tabs = html.match(/<button\b[^>]*role="tab"[^>]*>.*?<\/button>/g) ?? []
    assert.equal(tabs.length, 2)
    const [history, charts] = tabs
    assert.ok(
      history?.includes('aria-selected="true"') && history.endsWith(`${t('history')}</button>`),
    )
    assert.ok(
      charts?.includes('aria-selected="false"') && charts.endsWith(`${t('charts')}</button>`),
    )
    const historyId = history.match(/aria-controls="([^"]+)"/)?.[1]
    assert.ok(historyId && html.includes(`id="${historyId}"`))
    assert.ok(html.includes(t('history.search')))
    const rows = html.match(/<li class="gh-history-row">.*?<\/li>/g) ?? []
    assert.equal(rows.length, 2)
    for (const row of rows) {
      assert.ok(
        row.startsWith(
          '<li class="gh-history-row"><span class="gh-history-icon" aria-hidden="true"></span>',
        ),
      )
      assert.doesNotMatch(row, /<img\b/)
    }
    assert.ok(rows[0]?.includes('Item without an ID'))
    assert.ok(rows[1]?.includes('Unmapped item'))
    assert.ok(!html.includes('Older item'))
    assert.ok(html.includes(t('history.recordId', { id: '1234567890123456782' })))
    assert.ok(html.includes(t('history.page', { page: 1, total: 2 })))
    assert.ok(!html.includes(t('pools')))
  }
})

test('draw history uses the icon for the item ID in its own game', (context) => {
  const itemId = '999999999999'
  const uid = '100000001'
  const t: Translate = (label) => dictionaries.en[label]
  for (const game of games) {
    const src = `/fixtures/${game}.webp`
    context.mock.method(drawItemIcons[game], 'get', (id: string) =>
      id === itemId ? src : undefined,
    )
  }
  for (const game of games) {
    const account: Account = {
      id: accountId(game, uid),
      game,
      uid,
      timezone: 8,
      alias: '',
      player: '',
      records: [
        {
          id: '1',
          pool: game === 'genshin' ? '301' : '11',
          gachaId: '1',
          itemId,
          time: '2026-01-01T00:00:00.000Z',
        },
      ],
    }
    const html = renderToStaticMarkup(
      createElement(GameDetails, {
        t,
        game,
        accountCount: 1,
        draws: getDraws([account]),
        historyLimit: 1,
      }),
    )
    assert.ok(
      html.includes(
        `<span class="gh-history-icon" aria-hidden="true"><img src="/fixtures/${game}.webp" alt=""`,
      ),
    )
  }
})

test('draw history falls back to the item name when a record has no item ID', (context) => {
  const src = '/fixtures/genshin-amber.webp'
  context.mock.method(drawItemIcons.genshin, 'get', (itemId: string) =>
    itemId === '10000021' ? src : undefined,
  )
  const account: Account = {
    id: accountId('genshin', '100000001'),
    game: 'genshin',
    uid: '100000001',
    timezone: 8,
    alias: '',
    player: '',
    records: [
      {
        id: '1',
        pool: '301',
        gachaId: '1',
        itemId: '',
        name: '安柏',
        rank: '4',
        time: '2026-01-01T00:00:00.000Z',
      },
    ],
  }
  const t: Translate = (label) => dictionaries.en[label]
  const html = renderToStaticMarkup(
    createElement(GameDetails, {
      t,
      game: account.game,
      accountCount: 1,
      draws: getDraws([account]),
      historyLimit: 1,
    }),
  )
  assert.ok(
    html.includes(
      '<span class="gh-history-icon" aria-hidden="true"><img src="/fixtures/genshin-amber.webp" alt=""',
    ),
  )
})

test('Star Rail draw history resolves characters and light cones by name', (context) => {
  const character = '/fixtures/star-rail-character.webp'
  const lightCone = '/fixtures/star-rail-light-cone.webp'
  context.mock.method(drawItemIcons['star-rail'], 'get', (itemId: string) => {
    if (itemId === '1224') return character
    if (itemId === '23000') return lightCone
    return undefined
  })
  const account: Account = {
    id: accountId('star-rail', '100000001'),
    game: 'star-rail',
    uid: '100000001',
    timezone: 8,
    alias: '',
    player: '',
    records: [
      {
        id: '1',
        pool: '11',
        gachaId: '1',
        itemId: '',
        name: '三月七',
        itemType: '角色',
        rank: '4',
        time: '2026-01-01T00:00:00.000Z',
      },
      {
        id: '2',
        pool: '12',
        gachaId: '1',
        itemId: '',
        name: '银河铁道之夜',
        itemType: '光锥',
        rank: '5',
        time: '2026-01-02T00:00:00.000Z',
      },
    ],
  }
  const t: Translate = (label) => dictionaries.en[label]
  const html = renderToStaticMarkup(
    createElement(GameDetails, {
      t,
      game: account.game,
      accountCount: 1,
      draws: getDraws([account]),
      historyLimit: 2,
    }),
  )
  assert.match(
    html,
    /<span class="gh-history-icon" aria-hidden="true"><img src="\/fixtures\/star-rail-character\.webp"/,
  )
  assert.match(
    html,
    /<span class="gh-history-icon" aria-hidden="true"><img src="\/fixtures\/star-rail-light-cone\.webp"/,
  )
})

test('draw history uses a weapon type fallback when the item has no specific icon', (context) => {
  const src = '/fixtures/genshin-sword-type.webp'
  context.mock.method(drawItemIcons.genshin, 'get', () => undefined)
  context.mock.method(drawItemTypeIcons, 'get', (weaponType: string) =>
    weaponType === 'sword' ? src : undefined,
  )
  const account: Account = {
    id: accountId('genshin', '100000001'),
    game: 'genshin',
    uid: '100000001',
    timezone: 8,
    alias: '',
    player: '',
    records: [
      {
        id: '1',
        pool: '301',
        gachaId: '1',
        itemId: '',
        name: '冷刃',
        itemType: '武器',
        rank: '3',
        time: '2026-01-01T00:00:00.000Z',
      },
    ],
  }
  const t: Translate = (label) => dictionaries.en[label]
  const html = renderToStaticMarkup(
    createElement(GameDetails, {
      t,
      game: account.game,
      accountCount: 1,
      draws: getDraws([account]),
      historyLimit: 1,
    }),
  )
  assert.ok(
    html.includes(
      '<span class="gh-history-icon" data-type-icon="" aria-hidden="true"><img src="/fixtures/genshin-sword-type.webp"',
    ),
  )
})

test('the footer offers log navigation from the default overview', () => {
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (label) => dictionary[label]
    const markup = renderToStaticMarkup(createElement(Panel, { t, config: undefined, call }))
    const footer = markup.match(/<div class="gh-nav-footer">(.*?)<\/div>/)?.[1]
    assert.ok(footer)
    assert.ok(footer.includes(t('logs.title')))
    assert.match(footer, /<button\b[^>]*aria-pressed="false"/)
    assert.ok(markup.indexOf('gh-nav-footer') > markup.indexOf('gh-main'))
    assert.match(markup, /<nav\b[^>]*>.*?data-game="overview"[^>]*aria-current="page"/)

    const logPanel = renderToStaticMarkup(createElement(DiagnosticsPanel, { t, call }))
    assert.ok(logPanel.includes(t('logs.loading')))
    assert.ok(logPanel.includes(t('logs.refresh')))
    assert.ok(logPanel.includes(t('logs.copy')))
    assert.match(logPanel, /<section\b[^>]*aria-labelledby=/)
  }
})

test('diagnostic rows show correlations, timing, outcomes and interface status codes', () => {
  const startedAt = '2026-11-30T12:01:23.000Z'
  const entries: DiagnosticEntry[] = [
    {
      kind: 'request',
      id: 'request-1',
      operationId: 'operation-1',
      endpoint: 'history.page',
      method: 'GET',
      startedAt,
      durationMs: 0,
      httpStatus: 429,
      retcode: -100,
      errorCode: 'rate-limit',
      outcome: 'error',
    },
    {
      kind: 'operation',
      id: 'operation-1',
      operationId: 'operation-1',
      operation: 'refresh',
      context: { game: 'star-rail', mode: 'incremental' },
      startedAt,
      outcome: 'cancelled',
    },
  ]
  const t: Translate = (label, params) =>
    dictionaries.en[label].replace(/\{(\w+)\}/g, (_, key: string) => String(params?.[key] ?? ''))
  const html = renderToStaticMarkup(createElement(DiagnosticEntries, { t, entries }))
  assert.equal(html.match(/class="gh-log-entry"/g)?.length, 2)
  assert.equal(html.match(/Operation ID operation-1/g)?.length, 2)
  assert.ok(html.includes(`dateTime="${startedAt}"`))
  for (const detail of [
    'GET history.page',
    'HTTP 429',
    'API code -100',
    '0 ms',
    'rate-limit',
    t('logs.outcome.error'),
    t('logs.outcome.cancelled'),
    t('game.star-rail'),
    t('refresh.incremental'),
  ]) {
    assert.ok(html.includes(detail), `Missing diagnostic detail ${detail}`)
  }
})

test('the game account selector displays one identity with an avatar slot, alias and full UID', () => {
  const t: Translate = (key, params) =>
    dictionaries.zh[key].replace('{uid}', String(params?.uid ?? ''))
  const game = 'genshin'
  const [primary, secondary] = ['常用账号', ''].map((alias, index): Account => {
    const uid = String(100000001 + index)
    return { id: accountId(game, uid), game, uid, alias, player: '', timezone: 8, records: [] }
  })
  assert.ok(primary && secondary)
  const avatar = 'https://example.com/avatar.png'
  const render = (accounts: Account[], account?: Account) =>
    renderToStaticMarkup(
      createElement(GameAccountSelect, {
        t,
        game,
        accounts,
        account,
        avatars: { [primary.id]: { url: avatar, revision: 1 } },
        onChange: () => assert.fail(),
      }),
    )

  for (const html of [render([primary]), render([primary, secondary], primary)]) {
    assert.equal(html.match(/role="combobox"/g)?.length, 1)
    assert.ok(html.includes(primary.alias))
    assert.ok(html.includes(t('account.uid', { uid: primary.uid })))
    assert.match(html, /gh-selector-avatar[^>]*><svg\b/)
    assert.doesNotMatch(html, new RegExp(secondary.uid))
  }
  assert.ok(render([primary, secondary]).includes(t('allAccounts')))
  const withoutAliasOrAvatar = render([secondary])
  assert.ok(withoutAliasOrAvatar.includes(t('account.uid', { uid: secondary.uid })))
  assert.doesNotMatch(withoutAliasOrAvatar, /<img\b/)
  assert.match(withoutAliasOrAvatar, /gh-selector-avatar[^>]*><svg\b/)
  assert.match(render([]), /<button\b[^>]*disabled/)
})

test('refresh uses only signed-in roles in the visible scope and requires a choice for multiple roles', () => {
  const accounts = games.map((game, i): Account => {
    const uid = String(100000001 + i)
    return { id: accountId(game, uid), game, uid, alias: '', player: '', timezone: 8, records: [] }
  })
  const [genshin, starRail] = accounts
  assert.ok(genshin && starRail)
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (key, params) =>
      dictionary[key].replace('{uid}', String(params?.uid ?? ''))
    for (const mode of ['full', 'incremental'] as const) {
      const render = (
        visible: Account[],
        eligible: Account[],
        failed?: { account: Account; error: unknown },
      ) =>
        renderToStaticMarkup(
          createElement(RefreshForm, {
            t,
            mode,
            source: 'miyoushe',
            accounts: visible,
            availableIds: eligible.map(({ id }) => id),
            failed,
            onManage: () => assert.fail(),
            onStart: () => assert.fail(),
          }),
        )

      for (const html of [render([starRail], [genshin]), render([], accounts)]) {
        assert.ok(html.includes(t('refresh.noAccounts')))
        assert.ok(html.includes(t('account.manage')))
        assert.doesNotMatch(html, /type="submit"/)
      }
      for (const html of [render([genshin], accounts), render(accounts, [genshin])]) {
        assert.ok(html.includes(t('account.uid', { uid: genshin.uid })))
        assert.ok(!html.includes(starRail.uid))
        assert.ok(html.includes(t(`refresh.${mode}`)))
        assert.ok(
          html.includes(t(mode === 'full' ? 'refresh.fullHint' : 'refresh.incrementalHint')),
        )
        assert.doesNotMatch(html, /disabled|role="combobox"/)
      }
      const multiple = render(accounts, accounts)
      assert.match(multiple, /role="combobox"/)
      assert.ok(multiple.includes(t('account.login.rolePlaceholder')))
      assert.match(multiple, /<button\b[^>]*type="submit"[^>]*disabled/)
      const failed = render(accounts, accounts, {
        account: starRail,
        error: new GachaError('invalid-credentials'),
      })
      assert.ok(failed.includes(t('account.uid', { uid: starRail.uid })))
      assert.ok(failed.includes(t('refresh.signInAgain')))
      assert.ok(failed.includes(t('account.manage')))
      assert.doesNotMatch(failed, /<button\b[^>]*type="submit"[^>]*disabled/)
    }
  }
})

test('client refresh accepts archived roles, keeps a failed directory for retry, and uses game-specific guidance', () => {
  const accounts = games.map((game, i): Account => {
    const uid = String(100000001 + i)
    return { id: accountId(game, uid), game, uid, alias: '', player: '', timezone: 8, records: [] }
  })
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (key, params) =>
      dictionary[key].replace('{uid}', String(params?.uid ?? ''))
    for (const account of accounts) {
      const gamePath = '/mnt/c/Games/Game'
      const render = (
        available: Account[],
        failed?: { account: Account; gamePath: string; error: unknown },
      ) =>
        renderToStaticMarkup(
          createElement(RefreshPanel, {
            t,
            call,
            mode: 'full',
            source: 'client',
            accounts: available,
            failed,
            onManage: () => assert.fail(),
            onStart: () => assert.fail(),
          }),
        )
      const single = render([account])
      assert.ok(single.includes(t('refresh.clientHint')))
      assert.ok(single.includes(t('refresh.clientPath')))
      assert.ok(single.includes(t('account.uid', { uid: account.uid })))
      assert.doesNotMatch(single, /<button\b[^>]*type="submit"[^>]*disabled/)

      const multiple = render(accounts)
      assert.ok(multiple.includes(t('refresh.clientRolePlaceholder')))
      assert.match(multiple, /<button\b[^>]*type="submit"[^>]*disabled/)

      const failed = render(accounts, {
        account,
        error: new GachaError('login-account-mismatch'),
        gamePath,
      })
      assert.ok(failed.includes(t('refresh.clientMismatch').replaceAll("'", '&#x27;')))
      assert.ok(failed.includes(`value="${gamePath}"`))
      assert.ok(!failed.includes(t('refresh.signInAgain')))
      assert.doesNotMatch(failed, /<button\b[^>]*type="submit"[^>]*disabled/)

      assert.ok(render([]).includes(t('refresh.clientNoAccounts')))
    }
  }
})

test('refresh activity shows current work, accessible pool progress and separate hide and cancel buttons', () => {
  const game = 'star-rail'
  const uid = '100000001'
  const account: Account = {
    id: accountId(game, uid),
    game,
    uid,
    alias: 'Test role',
    player: '',
    timezone: 8,
    records: [],
  }
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (key, params) =>
      dictionary[key].replace(/\{(\w+)\}/g, (_, key: string) => String(params?.[key] ?? ''))
    const render = (
      progress: RefreshProgress,
      canCancel: boolean,
      cancelError?: GachaError,
      source: 'miyoushe' | 'client' = 'miyoushe',
    ) =>
      renderToStaticMarkup(
        createElement(RefreshActivity, {
          t,
          account,
          source,
          progress,
          canCancel,
          cancelError,
          onCancel: () => assert.fail(),
          onClose: () => assert.fail(),
        }),
      )

    const fetching = render(
      { stage: 'fetching', pool: '12', page: 3, completedPools: 2, totalPools: 6 },
      true,
    )
    assert.ok(fetching.includes(account.alias))
    assert.ok(fetching.includes(t('refresh.fetching', { pool: t('pool.lightCone'), page: 3 })))
    assert.ok(fetching.includes(`aria-label="${t('refresh.progress')}"`))
    assert.match(fetching, /role="progressbar"[^>]*aria-valuemax="6"[^>]*aria-valuenow="2"/)
    assert.ok(
      fetching.includes(
        `aria-valuetext="${t('refresh.poolsComplete', { completed: 2, total: 6 })}"`,
      ),
    )
    assert.equal(fetching.match(/data-state="complete"/g)?.length, 2)
    assert.equal(fetching.match(/data-state="active"/g)?.length, 1)
    assert.ok(fetching.includes(t('refresh.background')))
    assert.ok(fetching.includes(t('refresh.cancel')))
    assert.doesNotMatch(fetching, /disabled/)
    assert.ok(fetching.indexOf(t('refresh.background')) < fetching.indexOf(t('refresh.cancel')))

    for (const stage of ['authorizing', 'cancelling'] as const) {
      const indeterminate = render({ stage }, false)
      assert.ok(indeterminate.includes(t(`refresh.${stage}`)))
      assert.doesNotMatch(indeterminate, /aria-valuenow/)
      assert.match(indeterminate, /<button\b[^>]*gh-btn-danger[^>]*disabled/)
    }
    assert.ok(
      render({ stage: 'authorizing' }, true, undefined, 'client').includes(
        t('refresh.clientReading'),
      ),
    )
    const saving = render({ stage: 'saving' }, false)
    assert.ok(saving.includes(t('refresh.saving')))
    assert.match(saving, /role="progressbar"[^>]*aria-valuemax="6"[^>]*aria-valuenow="6"/)
    assert.match(saving, /<button\b[^>]*gh-btn-danger[^>]*disabled/)
    const cancelFailed = render({ stage: 'authorizing' }, true, new GachaError('unavailable'))
    assert.match(cancelFailed, /role="alert"/)
    assert.ok(cancelFailed.includes(t('error.unavailable')))
    assert.doesNotMatch(cancelFailed, /disabled/)
  }
})

test('the empty account manager still exposes its login methods menu', () => {
  const t: Translate = (label) => dictionaries.zh[label]
  const html = renderToStaticMarkup(
    createElement(AccountManager, {
      t,
      call,
      accounts: [],
      avatars: {},
      game: undefined,
      initialPlayer: undefined,
      onAdded: () => assert.fail(),
      onSave: () => assert.fail(),
      onDelete: () => assert.fail(),
      onRefreshInfo: async () => assert.fail(),
    }),
  )
  const trigger = html.match(/<button\b[^>]*aria-haspopup="menu"[^>]*>.*?<\/button>/)?.[0]
  assert.ok(trigger)
  assert.match(trigger, /class="[^"]*\bgh-account-add\b/)
  assert.ok(trigger.includes(t('account.add')))
  assert.doesNotMatch(trigger, /\sdisabled=/)
})

test('account manager shows scoped read-only aliases, UIDs and card actions before editing', () => {
  const t: Translate = (label, params) =>
    dictionaries.zh[label].replace(/\{(\w+)\}/g, (_, key: string) => String(params?.[key] ?? ''))
  const accounts = [...games, games[0]].map((game, index): Account => {
    const uid = String(100000001 + index)
    return {
      id: accountId(game, uid),
      game,
      uid,
      alias: index === 0 ? '' : `Alias ${index}`,
      player: 'Hidden owner',
      timezone: 8,
      records: [],
    }
  })

  for (const game of [undefined, ...games]) {
    const html = renderToStaticMarkup(
      createElement(AccountManager, {
        t,
        call,
        accounts,
        avatars: {},
        game,
        initialPlayer: undefined,
        onAdded: () => assert.fail(),
        onSave: () => assert.fail(),
        onDelete: () => assert.fail(),
        onRefreshInfo: async () => assert.fail(),
      }),
    )
    for (const candidate of games) {
      assert.equal(html.includes(`data-game="${candidate}"`), !game || game === candidate)
    }
    const visibleAccounts = (game ? [game] : games).flatMap((candidate) =>
      accounts.filter((account) => account.game === candidate),
    )
    const cards = html.match(/<article\b[^>]*>.*?<\/article>/g) ?? []
    assert.equal(cards.length, visibleAccounts.length)
    for (const [index, { uid, alias }] of visibleAccounts.entries()) {
      const card = cards[index]
      assert.ok(card)
      assert.ok(card.includes(`>${alias || uid}<`))
      assert.ok(card.includes(t('account.uid', { uid })))
      assert.ok(card.includes(t('account.alias.edit')))
      assert.match(card, /role="status"/)
      assert.ok(
        card.includes(t('account.status.refresh', { status: t('account.status.checking') })),
      )
      assert.ok(card.includes(t('account.delete')))
      assert.match(card, /class="[^"]*\bgh-account-avatar\b/)
      assert.doesNotMatch(card, /<input\b|<img\b|role="group"|Hidden owner/)
    }
    const addTriggers = html.match(/<button\b[^>]*aria-haspopup="menu"[^>]*>/g)
    assert.equal(addTriggers?.length, 1)
    assert.ok(addTriggers?.[0])
    assert.ok(html.indexOf(addTriggers[0]) > html.lastIndexOf('</article>'))
  }
})

test('login entry points present only the inputs needed to start their own flow', () => {
  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (label) => dictionary[label]
    const renderLogin = (method: 'qr' | 'sms' | 'cookie' | 'shared') =>
      renderToStaticMarkup(
        createElement(AccountLogin, {
          t,
          call,
          game: undefined,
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

    const shared = renderLogin('shared')
    assert.ok(shared.includes(t('account.add.shared')))
    assert.doesNotMatch(shared, /<input\b/)
    assert.ok(!shared.includes(t('account.login.qrStart')))
  }
})
