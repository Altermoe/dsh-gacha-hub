import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { createElement, type ReactElement } from 'react'
import type { Account, UserProfile } from '../src/archive.js'
import type { HubCall } from '../src/bridge.js'
import { dictionaries, type Translate } from '../src/client/copy.js'
import { UserManager } from '../src/client/UserManager.js'

const { renderToStaticMarkup } = createRequire(import.meta.url)('react-dom/server') as {
  renderToStaticMarkup: (element: ReactElement) => string
}
const call: HubCall = async (endpoint) => assert.fail(`Unexpected RPC: ${endpoint}`)
const users: UserProfile[] = [
  { id: '', name: '' },
  { id: 'user-1', name: '明' },
  { id: 'user-2', name: '星' },
]
const accounts: Account[] = [
  {
    id: 'genshin_123456789',
    game: 'genshin',
    uid: '123456789',
    alias: '主号',
    player: 'user-1',
    records: [],
    timezone: 8,
  },
  {
    id: 'star-rail_987654321',
    game: 'star-rail',
    uid: '987654321',
    alias: '',
    player: null,
    records: [],
    timezone: 8,
  },
]
const t: Translate = (key, params) =>
  dictionaries.zh[key].replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? ''))

function render(gameAccounts: readonly Account[]) {
  return renderToStaticMarkup(
    createElement(UserManager, {
      t,
      call,
      users,
      accounts: gameAccounts,
      avatars: {},
      onUserSaved: () => assert.fail(),
      onUserDeleted: () => assert.fail(),
      onAccountAssigned: () => assert.fail(),
    }),
  )
}

test('user management lists independent users and groups account ownership by game', () => {
  const html = render(accounts)
  assert.ok(html.includes(`>${t('user.list')}</h2>`))
  assert.ok(html.includes(`>${t('user.gameAccounts')}</h2>`))
  assert.ok(html.includes(`>${t('user.add')}</button>`))

  const users = html.match(/<li class="gh-user-row"[\s\S]*?<\/li>/g) ?? []
  assert.equal(users.length, 3)
  assert.ok(users[0]?.includes(`>${t('player.me')}</strong>`))
  assert.doesNotMatch(users[0] ?? '', /<button\b/)
  assert.ok(users[1]?.includes(`>${t('user.accountCount', { count: 1 })}</span>`))
  assert.ok(users[1]?.includes('aria-disabled="true"'))
  assert.ok(users[2]?.includes(`>${t('user.accountCount', { count: 0 })}</span>`))
  assert.doesNotMatch(users[2] ?? '', /aria-disabled="true"/)

  assert.ok(html.includes('data-game="genshin"'))
  assert.ok(html.includes('data-game="star-rail"'))
  const accountRows = html.match(/<li class="gh-user-account-row"[\s\S]*?<\/li>/g) ?? []
  assert.equal(accountRows.length, accounts.length)
  assert.ok(accountRows[0]?.includes('>主号</strong>'))
  assert.ok(accountRows[0]?.includes('>UID 123456789</span>'))
  assert.ok(accountRows[0]?.includes(`>${t('user.ownership')}</span>`))
  assert.ok(accountRows[0]?.includes('role="combobox"'))
  assert.ok(accountRows[0]?.includes('>明</span>'))
  assert.ok(accountRows[1]?.includes('>UID 987654321</strong>'))
  assert.ok(accountRows[1]?.includes(`>${t('user.unassigned')}</span>`))
})

test('user management can add users before any game accounts exist', () => {
  const html = render([])
  assert.ok(html.includes(`>${t('user.add')}</button>`))
  assert.ok(html.includes(`>${t('user.accountsEmpty')}</p>`))
  assert.doesNotMatch(html, /role="combobox"/)
})
