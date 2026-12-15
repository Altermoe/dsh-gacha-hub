import en from '../../locale/en.json' with { type: 'json' }
import zh from '../../locale/zh.json' with { type: 'json' }
import { poolGroup, type Account, type PlayerId, type UserProfile } from '../archive.js'
import { GachaError } from '../bridge.js'
import type { Game, Page } from '../preferences.js'
import { fiveStarNames } from './items.js'

const english = { ...en.ui, panelTitle: en.meta.title, panelDescription: en.meta.description }
const chinese: typeof english = {
  ...zh.ui,
  panelTitle: zh.meta.title,
  panelDescription: zh.meta.description,
}

export const dictionaries = { en: english, zh: chinese }
export type Label = keyof typeof english
export type Translate = (key: Label, params?: Record<string, string | number>) => string

export const formatCount = new Intl.NumberFormat('en').format

const poolLabels: Record<Game, Record<string, Label>> = {
  genshin: {
    '100': 'pool.beginner',
    '200': 'pool.standard',
    '301': 'pool.character',
    '302': 'pool.weapon',
    '500': 'pool.chronicled',
  },
  'star-rail': {
    '1': 'pool.standard',
    '2': 'pool.beginner',
    '11': 'pool.character',
    '12': 'pool.lightCone',
    '21': 'pool.collabCharacter',
    '22': 'pool.collabLightCone',
  },
}

export function poolName(t: Translate, game: Game, pool: string): string {
  const label = poolLabels[game][poolGroup(game, pool)]
  return label ? t(label) : t('pool.unknown', { pool })
}

export function pageName(t: Translate, page: Page): string {
  return t(page === 'overview' ? 'overview' : `game.${page}`)
}

export function navName(t: Translate, page: Page): string {
  return t(page === 'overview' ? 'overview' : `game.short.${page}`)
}

export function playerName(t: Translate, player: PlayerId, users?: readonly UserProfile[]): string {
  if (player === null) return t('user.unassigned')
  return users?.find(({ id }) => id === player)?.name || player || t('player.me')
}

export function playerOptionValue(player: PlayerId): string {
  return player === null ? 'unassigned' : `user:${player}`
}

export function playerFromOption(value: string): PlayerId {
  return value === 'unassigned' ? null : value.slice('user:'.length)
}

export function playerOptions(t: Translate, users: readonly UserProfile[]) {
  return [
    ...users.map(({ id, name }) => ({
      value: playerOptionValue(id),
      label: name || t('player.me'),
    })),
    { value: playerOptionValue(null), label: t('user.unassigned') },
  ]
}

export function accountName(account: Pick<Account, 'alias' | 'uid'>): string {
  return account.alias || account.uid
}

export function accountLabel(t: Translate, account: Pick<Account, 'alias' | 'uid'>): string {
  if (!account.alias) return t('account.uid', { uid: account.uid })
  return t('account.label', {
    alias: accountName(account),
    tail: account.uid.slice(-4),
  })
}

export function errorLabel(t: Translate, error: unknown): string {
  return t(`error.${error instanceof GachaError ? error.code : 'unavailable'}`)
}

export function fiveStarName(t: Translate, game: Game, itemId: string): string {
  const names = fiveStarNames(game, itemId)
  return names ? t('charts.itemName', names) : t('history.itemId', { itemId })
}

export function featuredLabel(t: Translate, game: Game, featured: readonly string[]): string {
  return t('charts.featured', {
    items: featured.map((id) => fiveStarName(t, game, id)).join(' / '),
  })
}
