import { z } from 'zod'
import { accountId, poolTypes, profileNameLimit, type DrawRecord } from '../archive.js'
import { games, type Game } from '../preferences.js'

export const gameSchema = z.enum(games)
export const uidSchema = z.string().regex(/^[1-9]\d{0,14}$/)
export const inputUidSchema = z.union([z.string(), z.int().transform(String)]).pipe(uidSchema)
export const accountIdSchema = z.templateLiteral([gameSchema, '_', uidSchema])
export const timezoneSchema = z.int().min(-12).max(14)
export const profileNameSchema = z.string().trim().max(profileNameLimit)
export const userNameSchema = profileNameSchema.min(1)
// Legacy accounts used a user name as the identifier. New users get opaque, longer IDs.
export const userIdSchema = z.union([profileNameSchema, z.uuidv4()])
export const playerIdSchema = userIdSchema.nullable()
export const userProfileSchema = z.object({ id: userIdSchema, name: userNameSchema })

const recordFields = {
  id: z.string().regex(/^\d{1,19}$/),
  pool: z.string(),
  itemId: z.string(),
  gachaId: z.string().optional(),
  name: z.string().optional(),
  itemType: z.string().optional(),
  rank: z.string().regex(/^\d+$/).optional(),
  count: z.string().optional(),
}
const recordSchema = z.object({ ...recordFields, time: z.iso.datetime() })
const rawRecordSchema = z.object({
  id: recordFields.id,
  gacha_type: recordFields.pool,
  item_id: recordFields.itemId,
  gacha_id: recordFields.gachaId,
  name: recordFields.name,
  item_type: recordFields.itemType,
  rank_type: z.string().optional(),
  count: recordFields.count,
  uid: inputUidSchema.optional(),
  time: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
})

export const hoursInMs = 60 * 60 * 1000

function validPool(game: Game, pool: string, gachaId: string | undefined): boolean {
  const pools: readonly string[] = poolTypes[game]
  return pools.includes(pool) && (game === 'genshin' || gachaId !== undefined)
}

export function readRecord(
  game: Game,
  value: unknown,
  timezone: number,
  uid: string,
): DrawRecord | undefined {
  const parsed = rawRecordSchema.safeParse(value)
  if (!parsed.success) return
  const raw = parsed.data
  if (raw.uid !== undefined && raw.uid !== uid) return
  if (!validPool(game, raw.gacha_type, raw.gacha_id)) return

  const localTime = `${raw.time.replace(' ', 'T')}.000Z`
  const ms = Date.parse(localTime)
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== localTime) return
  const time = new Date(ms - timezone * hoursInMs).toISOString()
  if (time.length !== localTime.length) return
  return {
    id: raw.id,
    pool: raw.gacha_type,
    itemId: raw.item_id,
    time,
    gachaId: raw.gacha_id,
    name: raw.name,
    itemType: raw.item_type,
    rank: raw.rank_type && /^\d+$/.test(raw.rank_type) ? raw.rank_type : undefined,
    count: raw.count,
  }
}

export const accountSchema = z
  .object({
    id: accountIdSchema,
    game: gameSchema,
    uid: uidSchema,
    timezone: timezoneSchema,
    lang: z.string().optional(),
    player: playerIdSchema,
    alias: profileNameSchema,
    lastSync: z.iso.datetime().optional(),
    historyHeads: z.record(z.string(), recordFields.id).optional(),
    records: z.array(recordSchema),
  })
  .refine(
    ({ id, game, uid, records }) =>
      id === accountId(game, uid) &&
      records.every(({ pool, gachaId }) => validPool(game, pool, gachaId)),
  )
