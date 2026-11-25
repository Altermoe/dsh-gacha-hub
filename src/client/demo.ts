import type { Game, Page } from '../preferences.js'

export const players = ['a', 'b', 'me'] as const
export const months = ['2026-09', '2026-10', '2026-11'] as const
export type Player = (typeof players)[number]
export type AccountId = `${Game}:${string}`
type Pool = 'featured' | 'standard'
type Item = 'starlight' | 'compass' | 'blade' | 'keepsake' | 'echo'

export interface DemoAccount {
  id: AccountId
  game: Game
  player: Player
  uid: string
  defaultAlias?: 'main' | 'alt'
  alias?: string
}

export interface SampleDraw {
  id: string
  date: string
  item: Item
  pool: Pool
  rarity: 3 | 4 | 5
}

export interface DemoDraw extends SampleDraw {
  account: DemoAccount
}

export interface DemoArchive {
  accounts: readonly DemoAccount[]
  history: ReadonlyMap<AccountId, readonly SampleDraw[]>
}

export const demoUids = {
  main: '600000101',
  alt: '600000102',
  other: '500000103',
  empty: '500000104',
  rail: '800000201',
}

export function accountId(game: Game, uid: string): AccountId {
  return `${game}:${uid}`
}

const main = accountId('genshin', demoUids.main)
const other = accountId('genshin', demoUids.other)
const rail = accountId('star-rail', demoUids.rail)

function sampleDraws(
  series: string,
  rows: readonly (readonly [SampleDraw['date'], Item, Pool, SampleDraw['rarity']])[],
): SampleDraw[] {
  return rows.map(([date, item, pool, rarity], index) => ({
    id: `${series}-${index + 1}`,
    date,
    item,
    pool,
    rarity,
  }))
}

const mainFile = sampleDraws('main-file', [
  ['2026-09-19', 'compass', 'featured', 4],
  ['2026-11-02', 'blade', 'standard', 3],
  ['2026-10-02', 'blade', 'featured', 3],
  ['2026-10-02', 'compass', 'featured', 4],
  ['2026-10-18', 'keepsake', 'featured', 3],
  ['2026-10-18', 'blade', 'featured', 3],
  ['2026-11-08', 'keepsake', 'standard', 3],
  ['2026-11-21', 'blade', 'featured', 3],
  ['2026-11-21', 'compass', 'featured', 4],
  ['2026-11-21', 'starlight', 'featured', 5],
])
const altDraws = sampleDraws('alt-file', [
  ['2026-11-07', 'blade', 'standard', 3],
  ['2026-11-07', 'keepsake', 'standard', 3],
  ['2026-11-07', 'compass', 'standard', 4],
])
const otherDraws = sampleDraws('other-seed', [
  ['2026-09-03', 'blade', 'standard', 3],
  ['2026-09-03', 'compass', 'standard', 4],
  ['2026-10-01', 'keepsake', 'featured', 3],
  ['2026-10-01', 'echo', 'featured', 5],
  ['2026-11-15', 'blade', 'featured', 3],
])
const railDraws = sampleDraws('rail-file', [
  ['2026-10-01', 'keepsake', 'featured', 3],
  ['2026-10-01', 'echo', 'featured', 5],
  ['2026-11-12', 'keepsake', 'standard', 3],
  ['2026-11-12', 'compass', 'standard', 4],
])

export const genshinSyncDraws: ReadonlyMap<string, readonly SampleDraw[]> = new Map([
  [
    demoUids.main,
    [
      ...mainFile.slice(0, 2),
      ...sampleDraws('main-online', [
        ['2026-11-22', 'blade', 'featured', 3],
        ['2026-11-23', 'keepsake', 'standard', 3],
        ['2026-11-24', 'echo', 'featured', 5],
      ]),
    ],
  ],
  [demoUids.alt, altDraws],
  [demoUids.other, otherDraws.slice(-2)],
])

export function createDemoArchive(): DemoArchive {
  return {
    accounts: [
      { id: main, game: 'genshin', player: 'a', uid: demoUids.main, defaultAlias: 'main' },
      { id: rail, game: 'star-rail', player: 'a', uid: demoUids.rail, defaultAlias: 'main' },
      { id: other, game: 'genshin', player: 'b', uid: demoUids.other, defaultAlias: 'main' },
    ],
    history: new Map([
      [main, mainFile.slice(0, 2)],
      [other, otherDraws],
    ]),
  }
}

export function ensureDemoAccount(
  archive: DemoArchive,
  game: Game,
  uid: string,
  player: Player | undefined,
): { archive: DemoArchive; account: DemoAccount } {
  const id = accountId(game, uid)
  const existing = archive.accounts.find((account) => account.id === id)
  if (existing) return { archive, account: existing }

  const account: DemoAccount = { id, game, uid, player: player ?? 'me' }
  return { archive: { ...archive, accounts: [...archive.accounts, account] }, account }
}

export function getDraws(
  accounts: readonly DemoAccount[],
  history: DemoArchive['history'],
): DemoDraw[] {
  return accounts
    .flatMap((account) => (history.get(account.id) ?? []).map((draw) => ({ ...draw, account })))
    .sort((left, right) => right.date.localeCompare(left.date))
}

function compareDraws(saved: readonly SampleDraw[], incoming: readonly SampleDraw[]) {
  const ids = new Set(saved.map(({ id }) => id))
  const fresh = incoming.filter(({ id }) => {
    if (ids.has(id)) return false
    ids.add(id)
    return true
  })
  return { fresh, added: fresh.length, duplicates: incoming.length - fresh.length }
}

export function mergeDemoDraws(
  archive: DemoArchive,
  id: AccountId,
  incoming: readonly SampleDraw[],
) {
  const saved = archive.history.get(id) ?? []
  const { fresh, added, duplicates } = compareDraws(saved, incoming)
  const history = added ? new Map(archive.history).set(id, [...saved, ...fresh]) : archive.history
  return { archive: { ...archive, history }, added, duplicates }
}

// The synthetic file includes both games and one skipped row in the new Genshin account.
const sampleFile = {
  genshin: [
    { uid: demoUids.main, draws: mainFile, invalid: 0 },
    { uid: demoUids.alt, draws: altDraws, invalid: 1 },
  ],
  'star-rail': [{ uid: demoUids.rail, draws: railDraws, invalid: 0 }],
}

export function getImportPreview(game: Game, archive: DemoArchive) {
  return sampleFile[game].map(({ uid, draws, invalid }) => {
    const id = accountId(game, uid)
    const account = archive.accounts.find((entry) => entry.id === id)
    const { added, duplicates } = compareDraws(archive.history.get(id) ?? [], draws)
    return { uid, account, added, duplicates, invalid }
  })
}

export interface ImportSelection {
  uid: string
  player: Player
}

export function applySampleImport(
  archive: DemoArchive,
  game: Game,
  selection: readonly ImportSelection[],
) {
  let next = archive
  let added = 0
  for (const { uid, draws } of sampleFile[game]) {
    const item = selection.find((entry) => entry.uid === uid)
    if (!item) continue

    const ensured = ensureDemoAccount(next, game, uid, item.player)
    const merged = mergeDemoDraws(ensured.archive, ensured.account.id, draws)
    next = merged.archive
    added += merged.added
  }
  return { archive: next, added }
}

export function getActionGame(page: Page, selectedGames: readonly Game[]): Game | undefined {
  if (page !== 'overview') return page
  return selectedGames.length === 1 ? selectedGames[0] : undefined
}

// Star Rail has no sample estimate, so the prototype can show partial coverage.
const sampleRates: Record<Game, { equivalent: number; yuan?: number }> = {
  genshin: { equivalent: 160, yuan: 10 },
  'star-rail': { equivalent: 160 },
}

export function summarizeOverview(draws: readonly DemoDraw[], selectedGames: readonly Game[]) {
  return selectedGames.map((game) => {
    const gameDraws = draws.filter((draw) => draw.account.game === game)
    const count = gameDraws.length
    const rate = sampleRates[game]
    return {
      game,
      count,
      resources: count * rate.equivalent,
      value: count > 0 && rate.yuan !== undefined ? count * rate.yuan : undefined,
      trend: months.map((month) => gameDraws.filter((draw) => draw.date.startsWith(month)).length),
    }
  })
}
