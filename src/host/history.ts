import { setTimeout } from 'node:timers/promises'
import {
  poolGroup,
  poolTypes,
  type Account,
  type AccountHistory,
  type DrawRecord,
} from '../archive.js'
import { GachaError, type RefreshMode, type RefreshProgress } from '../bridge.js'
import type { Game } from '../preferences.js'
import { readHistoryLink } from './history-source.js'
import type { ClientHistoryAccess, HistoryPageReader } from './login-provider.js'
import { createMihoyoService, MihoyoRequestError } from './mihoyo.js'
import { inputUidSchema, readRecord, timezoneSchema } from './records.js'

const linkPools = {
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

interface HistorySource {
  game: Game
  market: 'cn' | 'global'
  lang: string
  region?: string | null
  uid?: string
  pools: readonly string[]
  checkpoints?: ReadonlyMap<string, string>
}

type ObserveHistoryPage = (progress: Extract<RefreshProgress, { stage: 'fetching' }>) => void

async function readPages(
  source: HistorySource,
  getPage: HistoryPageReader,
  signal: AbortSignal,
  onPage?: ObserveHistoryPage,
) {
  let uid = source.uid
  let region = source.region
  let offset: number | undefined
  const rows = new Map<string, Record<string, unknown>>()
  const heads: Record<string, string> = {}

  function identify(value: unknown) {
    const parsed = inputUidSchema.safeParse(value)
    if (!parsed.success || (uid !== undefined && parsed.data !== uid))
      throw new GachaError('sync-failed')
    uid = parsed.data
  }

  for (const [completedPools, pool] of source.pools.entries()) {
    const checkpoint = source.checkpoints?.get(pool)
    let cursor = '0'
    for (let page = 1; ; page++) {
      signal.throwIfAborted()
      onPage?.({ stage: 'fetching', pool, page, completedPools, totalPools: source.pools.length })
      const reply = await getPage(pool, cursor, page, signal)
      const list: unknown = reply.list
      if (!Array.isArray(list) || list.length > 20) throw new GachaError('sync-failed')
      if (reply.uid !== undefined && reply.uid !== '' && reply.uid !== '0' && reply.uid !== 0)
        identify(reply.uid)
      if (typeof reply.region === 'string' && reply.region) region = reply.region
      if (reply.region_time_zone !== undefined && reply.region_time_zone !== '') {
        const zone = timezoneSchema.safeParse(
          typeof reply.region_time_zone === 'string'
            ? Number(reply.region_time_zone)
            : reply.region_time_zone,
        )
        if (!zone.success || (offset !== undefined && offset !== zone.data))
          throw new GachaError('sync-failed')
        offset = zone.data
      }

      let found = false
      for (const value of list as unknown[]) {
        if (!value || typeof value !== 'object' || !('uid' in value))
          throw new GachaError('sync-failed')
        const row: Record<string, unknown> = { ...value }
        identify(row.uid)
        const id = row.id
        if (
          typeof id !== 'string' ||
          !/^[1-9]\d{0,18}$/.test(id) ||
          (cursor !== '0' && BigInt(id) >= BigInt(cursor))
        )
          throw new GachaError('sync-failed')
        if (
          typeof row.gacha_type !== 'string' ||
          poolGroup(source.game, row.gacha_type) !== poolGroup(source.game, pool)
        ) {
          throw new GachaError('sync-failed')
        }
        if (cursor === '0') heads[pool] = id
        cursor = id
        rows.set(id, row)
        if (id === checkpoint) found = true
      }
      if (found || !list.length || (!source.uid && list.length < 20)) break
    }
  }

  signal.throwIfAborted()
  if (!uid) throw new GachaError('no-account')
  const timezone = offset ?? (source.market === 'cn' ? 8 : regions.get(region ?? ''))
  if (timezone === undefined) throw new GachaError('sync-failed')
  const records: DrawRecord[] = []
  for (const row of rows.values()) {
    const record = readRecord(source.game, row, timezone, uid)
    if (!record) throw new GachaError('sync-failed')
    records.push(record)
  }
  return { history: { uid, timezone, lang: source.lang, records }, heads }
}

export function readAccountHistory(
  account: Account,
  mode: RefreshMode,
  source: HistoryPageReader | ClientHistoryAccess,
  signal: AbortSignal,
  onPage?: ObserveHistoryPage,
) {
  const { getPage, ...metadata } =
    typeof source === 'function'
      ? { getPage: source, market: 'cn' as const, lang: 'zh-cn' }
      : source
  const checkpoints = new Map<string, string>()
  if (mode === 'incremental') {
    for (const { pool, id } of account.records) {
      const latest = checkpoints.get(pool)
      if (!latest || BigInt(id) > BigInt(latest)) checkpoints.set(pool, id)
    }
    // The game may return rows tagged 301 and 400 in both character-banner queries.
    // After the first sync, resume each query from its own observed head.
    for (const [pool, id] of Object.entries(account.historyHeads ?? {})) checkpoints.set(pool, id)
  }
  return readPages(
    {
      ...metadata,
      game: account.game,
      uid: account.uid,
      pools: poolTypes[account.game],
      checkpoints,
    },
    getPage,
    signal,
    onPage,
  )
}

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
    let first = true
    try {
      const { history } = await readPages(
        { ...access, pools: linkPools[game] },
        async (pool, cursor, page, signal) => {
          if (!first) await pause(signal)
          first = false
          return service.getHistoryPage(access, pool, cursor, page, signal)
        },
        signal,
      )
      return history
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof GachaError) throw error
      if (error instanceof MihoyoRequestError && error.kind === 'http' && error.code === 429)
        throw new GachaError('rate-limit')
      if (error instanceof MihoyoRequestError && error.kind === 'retcode') {
        if (error.code === -100 || error.code === -101) throw new GachaError('expired-link')
        if (error.code === -110) throw new GachaError('rate-limit')
      }
      throw new GachaError('sync-failed')
    }
  }
}
