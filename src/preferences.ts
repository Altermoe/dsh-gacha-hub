export const games = ['genshin', 'star-rail'] as const
export const pages = ['overview', ...games] as const

export type Page = (typeof pages)[number]
export type Game = (typeof games)[number]

export const defaultPage: Page = 'overview'
export const defaultHistoryLimit = 6
export const historyLimitRange = { min: 1, max: 50 }
