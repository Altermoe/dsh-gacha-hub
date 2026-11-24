import type { Game } from '../preferences.js'

export const players = ['a', 'b'] as const
export const months = ['2026-09', '2026-10', '2026-11'] as const
export type Player = (typeof players)[number]
type AccountId = 'genshin-main' | 'genshin-alt' | 'rail-main' | 'genshin-other'
type Pool = 'featured' | 'standard'
type Item = 'starlight' | 'compass' | 'blade' | 'keepsake' | 'echo'

export interface DemoAccount {
  id: AccountId
  game: Game
  player: Player
  uidTail: string
  defaultAlias: 'main' | 'alt'
  alias?: string
}

export const demoAccounts: readonly DemoAccount[] = [
  { id: 'genshin-main', game: 'genshin', player: 'a', uidTail: '0101', defaultAlias: 'main' },
  { id: 'genshin-alt', game: 'genshin', player: 'a', uidTail: '0102', defaultAlias: 'alt' },
  { id: 'rail-main', game: 'star-rail', player: 'a', uidTail: '0201', defaultAlias: 'main' },
  { id: 'genshin-other', game: 'genshin', player: 'b', uidTail: '0103', defaultAlias: 'main' },
]

// These rows only describe the prototype's sample data.
type SampleDraw = readonly [date: string, item: Item, pool: Pool, rarity: 3 | 4 | 5]
type DrawsByAccount = Partial<Record<AccountId, readonly SampleDraw[]>>

const initialDraws: DrawsByAccount = {
  'genshin-main': [
    ['2026-09-19', 'compass', 'featured', 4],
    ['2026-11-02', 'blade', 'standard', 3],
  ],
  'genshin-other': [
    ['2026-09-03', 'blade', 'standard', 3],
    ['2026-09-03', 'compass', 'standard', 4],
    ['2026-10-01', 'keepsake', 'featured', 3],
    ['2026-10-01', 'echo', 'featured', 5],
    ['2026-11-15', 'blade', 'featured', 3],
  ],
}

const importedDraws: DrawsByAccount = {
  'genshin-main': [
    ['2026-10-02', 'blade', 'featured', 3],
    ['2026-10-02', 'compass', 'featured', 4],
    ['2026-10-18', 'keepsake', 'featured', 3],
    ['2026-10-18', 'blade', 'featured', 3],
    ['2026-11-08', 'keepsake', 'standard', 3],
    ['2026-11-21', 'blade', 'featured', 3],
    ['2026-11-21', 'compass', 'featured', 4],
    ['2026-11-21', 'starlight', 'featured', 5],
  ],
  'genshin-alt': [
    ['2026-11-07', 'blade', 'standard', 3],
    ['2026-11-07', 'keepsake', 'standard', 3],
    ['2026-11-07', 'compass', 'standard', 4],
  ],
  'rail-main': [
    ['2026-10-01', 'keepsake', 'featured', 3],
    ['2026-10-01', 'echo', 'featured', 5],
    ['2026-11-12', 'keepsake', 'standard', 3],
    ['2026-11-12', 'compass', 'standard', 4],
  ],
}

export interface DemoDraw {
  id: string
  account: DemoAccount
  date: string
  item: Item
  pool: Pool
  rarity: 3 | 4 | 5
}

export function getDraws(
  accounts: readonly DemoAccount[],
  imported: ReadonlySet<AccountId>,
): DemoDraw[] {
  return accounts
    .flatMap((account) => {
      const initial = initialDraws[account.id] ?? []
      const extra = imported.has(account.id) ? (importedDraws[account.id] ?? []) : []
      return [...initial, ...extra].map(([date, item, pool, rarity], index) => ({
        id: `${account.id}-${index}`,
        account,
        date,
        item,
        pool,
        rarity,
      }))
    })
    .sort((left, right) => right.date.localeCompare(left.date))
}

export function getImportPreview(
  game: Game,
  accounts: readonly DemoAccount[],
  imported: ReadonlySet<AccountId>,
) {
  return accounts.flatMap((account) => {
    const extra = importedDraws[account.id]
    if (account.game !== game || !extra) return []

    const duplicates = initialDraws[account.id]?.length ?? 0
    return [
      imported.has(account.id)
        ? { account, added: 0, duplicates: duplicates + extra.length }
        : { account, added: extra.length, duplicates },
    ]
  })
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
