import type { Account, DrawRecord, PlayerId, UserProfile } from '../archive.js'
import type { Game, Page } from '../preferences.js'
import { fiveStarId } from './items.js'

export type Draw = DrawRecord & { account: Account }

export function getPlayerScope(
  accounts: readonly Account[],
  selectedPlayer: PlayerId | undefined,
  users?: readonly UserProfile[],
) {
  const players: PlayerId[] = users
    ? users.map(({ id }) => id)
    : [...new Set(accounts.map(({ player }) => player))]
  if (users && accounts.some(({ player }) => player === null)) players.push(null)
  const player =
    selectedPlayer !== undefined && players.includes(selectedPlayer) ? selectedPlayer : undefined
  return {
    players,
    player,
    accounts:
      player === undefined ? accounts : accounts.filter((account) => account.player === player),
  }
}

export function getDraws(accounts: readonly Account[]): Draw[] {
  return accounts
    .flatMap((account) =>
      account.records.map((record) => ({
        ...record,
        account,
        // UIGF makes rank optional. Only the client view infers known five-stars.
        rank: record.rank ?? (fiveStarId(account.game, record) ? '5' : undefined),
      })),
    )
    .sort(compareNewestDraws)
}

export function compareNewestDraws(left: DrawRecord, right: DrawRecord): number {
  // Newly archived timestamps use YYYY-MM-DDTHH:mm:ss.sssZ. Compare legacy lengths as dates.
  const byTime =
    left.time.length === 24 && right.time.length === 24
      ? right.time.localeCompare(left.time)
      : Date.parse(right.time) - Date.parse(left.time)
  return byTime || right.id.length - left.id.length || right.id.localeCompare(left.id)
}

export function getActionGame(page: Page, selectedGames: readonly Game[]): Game | undefined {
  if (page !== 'overview') return page
  return selectedGames.length === 1 ? selectedGames[0] : undefined
}

function monthKey(date: Date): number {
  return date.getFullYear() * 12 + date.getMonth()
}

export function summarizeOverview(draws: readonly Draw[], selectedGames: readonly Game[]) {
  const totals = selectedGames.map((game) => {
    const records = draws.filter(({ account }) => account.game === game)
    const months = new Map<number, number>()
    for (const { time } of records) {
      const month = monthKey(new Date(time))
      months.set(month, (months.get(month) ?? 0) + 1)
    }
    return { game, count: records.length, months }
  })
  const latest = Math.max(...totals.flatMap(({ months }) => [...months.keys()]))
  const timeline = Number.isFinite(latest)
    ? Array.from({ length: 6 }, (_, index) => {
        const month = latest - 5 + index
        const date = new Date(Math.floor(month / 12), month % 12, 1)
        const counts = totals.map(({ game, months }) => ({ game, count: months.get(month) ?? 0 }))
        return { date, counts, total: counts.reduce((sum, { count }) => sum + count, 0) }
      })
    : []
  return { totals, timeline }
}
