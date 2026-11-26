import en from '../../locale/en.json' with { type: 'json' }
import zh from '../../locale/zh.json' with { type: 'json' }
import type { Account } from '../archive.js'
import { GachaError } from '../bridge.js'
import type { Page } from '../preferences.js'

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

export function pageName(t: Translate, page: Page): string {
  return t(page === 'overview' ? 'overview' : `game.${page}`)
}

export function navName(t: Translate, page: Page): string {
  return t(page === 'overview' ? 'overview' : `game.short.${page}`)
}

export function playerName(t: Translate, player: string): string {
  return player || t('player.me')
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
