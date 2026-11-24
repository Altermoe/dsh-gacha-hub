import Schema from '@deepseek-ai/schemastery'
import { defaultHistoryLimit, defaultPage, historyLimitRange, pages } from './preferences.js'

export const name = 'gacha-hub'

export const Config = Schema.object({
  defaultPage: Schema.union([...pages])
    .default(defaultPage)
    .volatile(),
  historyLimit: Schema.natural()
    .min(historyLimitRange.min)
    .max(historyLimitRange.max)
    .default(defaultHistoryLimit)
    .volatile(),
})

export function apply(): void {}
