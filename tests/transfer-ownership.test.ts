import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { createElement, type ReactElement } from 'react'
import { accountId, type Account } from '../src/archive.js'
import type { HubCall } from '../src/bridge.js'
import { TransferPanel } from '../src/client/Actions.js'
import { dictionaries, type Translate } from '../src/client/copy.js'

const { renderToStaticMarkup } = createRequire(import.meta.url)('react-dom/server') as {
  renderToStaticMarkup: (element: ReactElement) => string
}
const call: HubCall = async (endpoint) => assert.fail(`Unexpected RPC: ${endpoint}`)

test('export shows the current user name and unassigned game accounts', () => {
  const game = 'genshin'
  const accounts = ['stable-local-user-id', null, 'Legacy owner'].map((player, index): Account => {
    const uid = String(100000001 + index)
    return { id: accountId(game, uid), game, uid, alias: '', player, timezone: 8, records: [] }
  })

  for (const dictionary of Object.values(dictionaries)) {
    const t: Translate = (label, params) =>
      dictionary[label].replace(/\{(\w+)\}/g, (_, key: string) => String(params?.[key] ?? ''))
    const html = renderToStaticMarkup(
      createElement(TransferPanel, {
        t,
        call,
        action: 'export',
        initialGame: game,
        initialAccount: undefined,
        player: undefined,
        users: [{ id: 'stable-local-user-id', name: 'Renamed owner' }],
        accounts,
        onImported: () => assert.fail(),
        onExported: () => assert.fail(),
      }),
    )
    for (const player of ['Renamed owner', t('user.unassigned'), 'Legacy owner']) {
      assert.ok(html.includes(t('account.owner', { player })))
    }
    assert.ok(!html.includes('stable-local-user-id'))
  }
})
