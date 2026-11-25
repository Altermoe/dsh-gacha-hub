import en from '../../locale/en.json' with { type: 'json' }
import zh from '../../locale/zh.json' with { type: 'json' }
import type { Page } from '../preferences.js'
import type { DemoAccount } from './demo.js'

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

export function accountName(t: Translate, account: DemoAccount): string {
  return (
    account.alias || (account.defaultAlias ? t(`account.${account.defaultAlias}`) : account.uid)
  )
}

export function accountLabel(t: Translate, account: DemoAccount): string {
  if (!account.alias && !account.defaultAlias) return t('account.uid', { uid: account.uid })
  return t('account.label', {
    alias: accountName(t, account),
    tail: account.uid.slice(-4),
  })
}
