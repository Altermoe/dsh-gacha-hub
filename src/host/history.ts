import { setTimeout } from 'node:timers/promises'
import { type AccountHistory } from '../archive.js'
import { GachaError } from '../bridge.js'
import type { Game } from '../preferences.js'
import { readHistoryLink } from './history-source.js'
import { createMihoyoService, MihoyoRequestError } from './mihoyo.js'
import { inputUidSchema, readRecord, timezoneSchema } from './records.js'

const queryPools = {
  // The 301 query includes both Genshin character banners, including rows tagged 400.
  genshin: ['301', '302', '500', '200', '100'],
  'star-rail': ['11', '12', '21', '22', '1', '2'],
} as const

const regions = new Map([
  ['os_usa', -5],
  ['os_euro', 1],
  ['os_asia', 8],
  ['os_cht', 8],
  ['prod_official_usa', -5],
  ['prod_official_eur', 1],
  ['prod_official_asia', 8],
  ['prod_official_cht', 8],
])

export type HistoryReader = (
  game: Game,
  link: string,
  signal: AbortSignal,
) => Promise<AccountHistory>

export function createHistoryReader(
  service: Pick<ReturnType<typeof createMihoyoService>, 'getHistoryPage'> = createMihoyoService(),
  pause: (signal: AbortSignal) => Promise<void> = (signal) =>
    setTimeout(500, undefined, { signal }),
): HistoryReader {
  return async (game, link, signal) => {
    const access = readHistoryLink(game, link)
    let uid: string | undefined
    let offset: number | undefined
    let region = access.region ?? undefined
    const rows: unknown[] = []
    let firstRequest = true

    function identify(value: unknown) {
      const parsed = inputUidSchema.safeParse(value)
      if (!parsed.success || (uid !== undefined && uid !== parsed.data)) {
        throw new GachaError('sync-failed')
      }
      uid = parsed.data
    }

    try {
      for (const pool of queryPools[game]) {
        let endId = '0'
        for (let page = 1; ; page++) {
          signal.throwIfAborted()
          if (!firstRequest) await pause(signal)
          firstRequest = false
          const reply = await service.getHistoryPage(access, pool, endId, page, signal)
          const list: unknown = reply.list
          if (!Array.isArray(list) || list.length > 20) throw new GachaError('sync-failed')
          if (reply.uid !== undefined && reply.uid !== '' && reply.uid !== '0' && reply.uid !== 0) {
            identify(reply.uid)
          }
          if (typeof reply.region === 'string' && reply.region) region = reply.region
          if (reply.region_time_zone !== undefined && reply.region_time_zone !== '') {
            const zone = timezoneSchema.safeParse(
              typeof reply.region_time_zone === 'string'
                ? Number(reply.region_time_zone)
                : reply.region_time_zone,
            )
            if (!zone.success || (offset !== undefined && offset !== zone.data)) {
              throw new GachaError('sync-failed')
            }
            offset = zone.data
          }
          let cursor: unknown
          for (const row of list as unknown[]) {
            if (typeof row !== 'object' || row === null || !('uid' in row) || !('id' in row)) {
              throw new GachaError('sync-failed')
            }
            identify(row.uid)
            cursor = row.id
            rows.push(row)
          }
          if (
            cursor !== undefined &&
            (typeof cursor !== 'string' ||
              !/^[1-9]\d{0,18}$/.test(cursor) ||
              (endId !== '0' && BigInt(cursor) >= BigInt(endId)))
          )
            throw new GachaError('sync-failed')
          if (list.length < 20) break
          if (typeof cursor !== 'string') throw new GachaError('sync-failed')
          endId = cursor
        }
      }
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof MihoyoRequestError && error.kind === 'retcode') {
        if (error.code === -100 || error.code === -101) throw new GachaError('expired-link')
        if (error.code === -110) throw new GachaError('rate-limit')
      }
      throw new GachaError('sync-failed')
    }

    signal.throwIfAborted()
    const accountUid = uid
    if (!accountUid) throw new GachaError('no-account')
    const timezone = offset ?? (access.market === 'cn' ? 8 : regions.get(region ?? ''))
    if (timezone === undefined) throw new GachaError('sync-failed')
    const records = rows.map((row) => {
      const record = readRecord(game, row, timezone, accountUid)
      if (!record) throw new GachaError('sync-failed')
      return record
    })
    return { uid: accountUid, timezone, lang: access.lang, records }
  }
}
