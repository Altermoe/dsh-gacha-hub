import { z } from 'zod'
import { accountId, type AccountId } from '../archive.js'
import { GachaError } from '../bridge.js'
import type { LoginRole } from '../login.js'
import type { Game } from '../preferences.js'
import type { LoginProvider } from './login-provider.js'
import type { MiyousheSession } from './mihoyo.js'
import { gameSchema, uidSchema } from './records.js'

// Subset of the DSH 0.2.3-alpha.2 credentials service used by the Host.
export type CredentialRecord = { kind: 'grant'; payload: unknown } | { kind: 'api-key' }

export interface HostCredentials {
  listRecords(): Promise<readonly { key: string; kind: CredentialRecord['kind'] }[]>
  readRecord(key: string): Promise<CredentialRecord | undefined>
  modifyRecord(
    key: string,
    mutate: (current: CredentialRecord | undefined) => Promise<CredentialRecord | undefined>,
  ): Promise<CredentialRecord | undefined>
}

const publisherByGame = {
  genshin: 'miyoushe',
  'star-rail': 'miyoushe',
} as const satisfies Record<Game, string>

export const roleSchema = z.object({
  game: gameSchema,
  uid: uidSchema,
  region: z.string().min(1).max(64),
  regionName: z.string().max(128),
  nickname: z.string().max(128),
})

const token = z
  .string()
  .min(1)
  .max(2048)
  .regex(/^[!-~]+$/)
  .refine((value) => !/[;,]/.test(value))
export const grantSchema = z.object({
  publisher: z.literal('miyoushe'),
  session: z.object({ aid: z.string().regex(/^\d{1,32}$/), mid: token, stoken: token }),
  roles: z.array(roleSchema).max(64),
})
export type PublisherGrant = z.infer<typeof grantSchema>

function grantKey(grant: PublisherGrant) {
  return `gacha-hub/${grant.publisher}-${grant.session.aid}`
}

export async function saveGrant(
  credentials: HostCredentials,
  grant: PublisherGrant,
  signal: AbortSignal,
) {
  await credentials.modifyRecord(grantKey(grant), async () => {
    signal.throwIfAborted()
    return { kind: 'grant', payload: grant }
  })
}

function readGrant(key: string, record: CredentialRecord | undefined) {
  if (record?.kind !== 'grant') return undefined
  const parsed = grantSchema.safeParse(record.payload)
  return parsed.success && key === grantKey(parsed.data) ? parsed.data : undefined
}

export async function storedGrants(credentials: HostCredentials, signal: AbortSignal) {
  const grants: PublisherGrant[] = []
  signal.throwIfAborted()
  for (const { key, kind } of await credentials.listRecords()) {
    signal.throwIfAborted()
    if (kind !== 'grant' || !/^gacha-hub\/miyoushe-\d{1,32}$/.test(key)) continue
    const grant = readGrant(key, await credentials.readRecord(key))
    if (grant) grants.push(grant)
  }
  signal.throwIfAborted()
  return grants
}

async function updateRoles(
  credentials: HostCredentials,
  previous: PublisherGrant,
  roles: LoginRole[],
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  const key = grantKey(previous)
  const previousRoles = JSON.stringify(previous.roles)
  // Even an unchanged lookup may have raced a new sign-in while waiting for the publisher.
  if (JSON.stringify(roles) === previousRoles)
    return readGrant(key, await credentials.readRecord(key))
  const saved = await credentials.modifyRecord(key, async (record) => {
    signal.throwIfAborted()
    const current = readGrant(key, record)
    if (
      !current ||
      current.session.mid !== previous.session.mid ||
      current.session.stoken !== previous.session.stoken ||
      JSON.stringify(current.roles) !== previousRoles
    ) {
      // DSH leaves the current record untouched when its mutator returns undefined.
      return undefined
    }
    return { kind: 'grant', payload: { ...current, roles } }
  })
  return readGrant(key, saved)
}

export async function verifiedRoles(
  credentials: HostCredentials,
  signal: AbortSignal,
  discover?: LoginProvider['listRoles'],
  game?: Game,
) {
  const roles = new Map<AccountId, { role: LoginRole; session: MiyousheSession }>()
  const ambiguous = new Set<AccountId>()
  let failure: GachaError | undefined
  for (const saved of await storedGrants(credentials, signal)) {
    if (game && publisherByGame[game] !== saved.publisher) continue
    let grant = saved
    if (discover) {
      signal.throwIfAborted()
      let found: LoginRole[]
      try {
        found = grantSchema.shape.roles.parse(await discover(saved.session, signal))
      } catch (error) {
        signal.throwIfAborted()
        failure = error instanceof GachaError ? error : new GachaError('login-failed')
        if (failure.code !== 'invalid-credentials' && failure.code !== 'no-account') continue
        found = []
      }
      const current = await updateRoles(credentials, saved, found, signal)
      if (!current) continue
      grant = current
    }
    for (const role of grant.roles) {
      if (publisherByGame[role.game] !== grant.publisher || (game && role.game !== game)) continue
      const id = accountId(role.game, role.uid)
      const previous = roles.get(id)
      if (previous && previous.session.aid !== grant.session.aid) ambiguous.add(id)
      roles.set(id, { role, session: grant.session })
    }
  }
  signal.throwIfAborted()
  // A role reported by two distinct publisher accounts cannot identify a unique credential.
  for (const id of ambiguous) roles.delete(id)
  if (!roles.size && failure) throw failure
  return roles
}
