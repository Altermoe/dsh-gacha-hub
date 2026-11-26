import { z } from 'zod'
import packageInfo from '../../package.json' with { type: 'json' }
import { poolGroup, type Account, type AccountHistory, type DrawRecord } from '../archive.js'
import { GachaError } from '../bridge.js'
import type { Game } from '../preferences.js'
import { hoursInMs, inputUidSchema, readRecord, timezoneSchema } from './records.js'

const gameKey = { genshin: 'hk4e', 'star-rail': 'hkrpg' } as const
const fileSchema = z.object({
  info: z.object({ version: z.string().regex(/^v4\.[012]$/) }),
  hk4e: z.unknown().optional(),
  hkrpg: z.unknown().optional(),
})
const accountHistorySchema = z.object({
  uid: inputUidSchema,
  timezone: timezoneSchema,
  lang: z.string().optional(),
  list: z.array(z.unknown()),
})
const languages = [
  'de-de',
  'en-us',
  'es-es',
  'fr-fr',
  'id-id',
  'it-it',
  'ja-jp',
  'ko-kr',
  'pt-pt',
  'ru-ru',
  'th-th',
  'tr-tr',
  'vi-vn',
  'zh-cn',
  'zh-tw',
]

export function readUigf(game: Game, contents: string) {
  let data: unknown
  try {
    data = JSON.parse(contents.replace(/^\uFEFF/, ''))
  } catch {
    throw new GachaError('invalid-file')
  }
  const file = fileSchema.safeParse(data)
  if (!file.success) throw new GachaError('invalid-file')
  const other = game === 'genshin' ? file.data.hkrpg : file.data.hk4e
  const otherGame = Array.isArray(other) && other.length > 0
  const accounts = file.data[gameKey[game]] ?? []
  if (!Array.isArray(accounts)) throw new GachaError('invalid-file')
  if (accounts.length === 0 && !otherGame) throw new GachaError('no-game-in-file')

  const histories = new Map<string, AccountHistory & { records: DrawRecord[]; invalid: number }>()
  for (const value of accounts as unknown[]) {
    const parsed = accountHistorySchema.safeParse(value)
    if (!parsed.success) throw new GachaError('invalid-file')
    const { uid, timezone, lang, list } = parsed.data
    const history = histories.get(uid) ?? { uid, timezone, lang, records: [], invalid: 0 }
    if (history.lang !== lang) history.lang = undefined
    for (const row of list) {
      const record = readRecord(game, row, timezone, uid)
      if (record) history.records.push(record)
      else history.invalid++
    }
    histories.set(uid, history)
  }
  return { histories, otherGame }
}

export function exportUigf(game: Game, accounts: readonly Account[], now = Date.now()): string {
  return JSON.stringify(
    {
      info: {
        version: 'v4.2',
        export_app: 'Gacha Hub',
        export_app_version: packageInfo.version,
        export_timestamp: Math.floor(now / 1000),
      },
      [gameKey[game]]: accounts.map(({ uid, timezone, lang, records }) => ({
        uid,
        timezone,
        lang:
          lang &&
          (languages.includes(lang) ? lang : languages.find((code) => code.startsWith(`${lang}-`))),
        list: records.map((record) => ({
          id: record.id,
          gacha_type: record.pool,
          ...(game === 'genshin'
            ? { uigf_gacha_type: poolGroup(game, record.pool) }
            : { gacha_id: record.gachaId }),
          item_id: record.itemId,
          name: record.name,
          item_type: record.itemType,
          rank_type: record.rank,
          count: record.count,
          time: new Date(Date.parse(record.time) + timezone * hoursInMs)
            .toISOString()
            .slice(0, 19)
            .replace('T', ' '),
        })),
      })),
    },
    null,
    2,
  )
}
