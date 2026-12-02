import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { accountId, type Account, type AccountId } from '../archive.js'
import { GachaError, type AccountStatus } from '../bridge.js'
import {
  loginMethods,
  type LoginMethod,
  type LoginProgress,
  type LoginRequest,
  type LoginRole,
  type LoginStart,
  type LoginState,
} from '../login.js'
import type { Game } from '../preferences.js'
import type { ArchiveStore } from './archive-store.js'
import {
  accountAvatars,
  accountStatuses,
  grantSchema,
  roleSchema,
  saveGrant,
  storedGrants,
  verifiedRoles,
  type HostCredentials,
  type PublisherGrant,
} from './credentials.js'
import type { LoginProvider, ProviderStep } from './login-provider.js'
import { createMihoyoService } from './mihoyo.js'
import { accountIdSchema, gameSchema, playerIdSchema, uidSchema } from './records.js'

const opaque = z.string().min(1).max(8192)
const geetestProof = z.union([
  z.strictObject({
    geetest_challenge: opaque,
    geetest_validate: opaque,
    geetest_seccode: opaque,
  }),
  z.strictObject({
    lot_number: opaque,
    captcha_output: opaque,
    pass_token: opaque,
    gen_time: opaque,
  }),
])
const flowId = z.uuidv4()
const phone = z
  .string()
  .trim()
  .regex(/^(?:\+86[ -]?)?1[3-9]\d{9}$/)
  .transform((value) => value.slice(-11))
const cookie = z
  .string()
  .max(8192)
  .refine((value) => !value.includes('\0'))
  .trim()
  .min(1)
const loginStart = { action: z.literal('start'), game: gameSchema.optional() }
const loginReauth = { action: z.literal('reauth'), target: accountIdSchema }

export const loginRequestSchema = z.union([
  z.object({ ...loginStart, method: z.literal('qr') }),
  z.object({ ...loginStart, method: z.literal('sms'), phone }),
  z.object({ ...loginStart, method: z.literal('cookie'), cookie }),
  z.object({ ...loginReauth, method: z.literal('qr') }),
  z.object({ ...loginReauth, method: z.literal('sms'), phone }),
  z.object({ ...loginReauth, method: z.literal('cookie'), cookie }),
  z.object({ action: z.literal('shared'), game: gameSchema.optional() }),
  z.object({ action: z.literal('poll'), id: flowId }),
  z.object({
    action: z.literal('verify'),
    id: flowId,
    code: z
      .string()
      .trim()
      .regex(/^\d{4,8}$/),
  }),
  z.object({ action: z.literal('challenge'), id: flowId, proof: geetestProof }),
  z.object({ action: z.literal('cancel'), id: flowId }),
  z.object({
    action: z.literal('save'),
    id: flowId,
    game: gameSchema,
    uid: uidSchema,
    player: playerIdSchema,
    knownUser: z.literal(true).optional(),
  }),
]) satisfies z.ZodType<LoginRequest>

const qrUrl = opaque.refine((value) => {
  const url = URL.parse(value)
  return url?.protocol === 'https:' && !url.username && !url.password
})
const challenge = z.discriminatedUnion('version', [
  z.object({ version: z.literal(3), id: opaque, challenge: opaque }),
  z.object({ version: z.literal(4), id: opaque, riskType: opaque, sessionId: opaque }),
])
const state = z.discriminatedUnion('status', [
  z.object({ status: z.literal('qr'), url: qrUrl, scanned: z.boolean() }),
  z.object({ status: z.literal('sms') }),
  z.object({ status: z.literal('challenge'), challenge }),
  z.object({ status: z.literal('roles'), roles: z.array(roleSchema).max(64) }),
])

const continuationAction = { qr: 'poll', sms: 'verify', challenge: 'challenge' } as const
const providerErrorCodes = [
  'login-failed',
  'login-expired',
  'invalid-credentials',
  'rate-limit',
  'no-account',
]
const flowTtl = 5 * 60_000
const flowLimit = 16
const smsInterval = 30_000
const pollInterval = 1_000

type RolesView = Extract<LoginState, { status: 'roles' }>
type HostStep =
  | Extract<ProviderStep, { resume: unknown }>
  | { view: RolesView; grant?: PublisherGrant }

function rolesForFlow(
  all: readonly LoginRole[],
  { game, target }: Pick<Flow, 'game' | 'target'>,
): RolesView {
  if (target !== undefined) {
    const role = all.find((role) => accountId(role.game, role.uid) === target)
    if (!role) throw new GachaError('no-account')
    return { status: 'roles', roles: [role] }
  }
  const roles = game === undefined ? all : all.filter((role) => role.game === game)
  if (!roles.length) throw new GachaError('no-account')
  return { status: 'roles', roles }
}

interface Flow {
  game: Game | undefined
  target: AccountId | undefined
  controller: AbortController
  timeout: NodeJS.Timeout
  step?: HostStep
  busy: boolean
  pollAfter: number
}

async function requestStep(
  request: () => Promise<ProviderStep>,
  signal: AbortSignal,
  flow: Flow,
): Promise<HostStep> {
  try {
    signal.throwIfAborted()
    const step = await request()
    signal.throwIfAborted()
    const view = state.parse(step.view)
    if (view.status === 'roles') {
      const scoped = rolesForFlow(view.roles, flow)
      const grant = grantSchema.parse({
        publisher: 'miyoushe',
        session: 'session' in step ? step.session : undefined,
        roles: view.roles,
      })
      return { view: scoped, grant }
    }
    if ('resume' in step && typeof step.resume === 'function') {
      return { view, resume: step.resume.bind(step) }
    }
    throw new GachaError('login-failed')
  } catch (error) {
    signal.throwIfAborted()
    if (flow.target && error instanceof GachaError && error.code === 'no-account') {
      throw new GachaError('login-account-mismatch')
    }
    throw new GachaError(
      error instanceof GachaError && providerErrorCodes.includes(error.code)
        ? error.code
        : 'login-failed',
    )
  }
}

export function createLoginHandler(
  provider: Promise<LoginProvider | undefined>,
  lifetime: AbortSignal,
  credentials?: HostCredentials,
  readAvatar = createMihoyoService().lookupAvatar,
) {
  const ready = provider.catch(() => undefined)
  const flows = new Map<string, Flow>()
  let smsAfter = 0

  function finish(id: string) {
    const flow = flows.get(id)
    if (!flow) return
    flows.delete(id)
    clearTimeout(flow.timeout)
    flow.controller.abort(new GachaError('login-expired'))
  }

  lifetime.addEventListener('abort', () => flows.forEach((_flow, id) => finish(id)), { once: true })

  async function start(
    input: LoginStart | Extract<LoginRequest, { action: 'shared' }>,
    signal: AbortSignal,
    target?: AccountId,
  ): Promise<LoginProgress> {
    const adapter = await ready
    signal.throwIfAborted()
    if (!adapter || !credentials) throw new GachaError('login-unavailable')
    if (flows.size >= flowLimit) throw new GachaError('rate-limit')
    if (input.action === 'start' && input.method === 'sms') {
      const now = performance.now()
      if (now < smsAfter) throw new GachaError('rate-limit')
      smsAfter = now + smsInterval
    }

    const id = randomUUID()
    const flow: Flow = {
      game: input.game,
      target,
      controller: new AbortController(),
      timeout: setTimeout(() => finish(id), flowTtl).unref(),
      busy: false,
      pollAfter: 0,
    }
    flows.set(id, flow)
    const operation = AbortSignal.any([signal, flow.controller.signal])
    try {
      if (input.action === 'shared') {
        const authorized = await verifiedRoles(
          credentials,
          operation,
          adapter.listRoles?.bind(adapter),
          input.game,
        )
        const roles = Array.from(authorized.values(), ({ role }) => role)
        flow.step = { view: rolesForFlow(roles, flow) }
      } else {
        flow.step = await requestStep(() => adapter.start(input, operation), operation, flow)
      }
      operation.throwIfAborted()
      return { ...flow.step.view, id }
    } catch (error) {
      finish(id)
      throw error
    }
  }

  return {
    async accountAvatars(ids: readonly AccountId[], signal: AbortSignal, includeMissing = false) {
      return credentials ? accountAvatars(ids, credentials, readAvatar, signal, includeMissing) : {}
    },
    async accountStatus(
      ids: readonly AccountId[],
      signal: AbortSignal,
      includeAvatar = true,
    ): Promise<Partial<Record<AccountId, AccountStatus>>> {
      const adapter = await ready
      signal.throwIfAborted()
      if (!credentials || !adapter?.listRoles) {
        return Object.fromEntries(
          ids.map((id) => [id, { state: 'unavailable', errorCode: 'login-unavailable' }]),
        )
      }
      return accountStatuses(
        ids,
        credentials,
        adapter.listRoles.bind(adapter),
        includeAvatar ? readAvatar : undefined,
        signal,
      )
    },
    async methods(): Promise<readonly LoginMethod[]> {
      if (!(await ready) || lifetime.aborted || !credentials) return []
      return (await storedGrants(credentials, lifetime)).length
        ? ['shared', ...loginMethods]
        : loginMethods
    },
    async refreshAccounts(store: ArchiveStore) {
      if (!(await ready)?.openHistory || lifetime.aborted || !credentials) return []
      const authorized = await verifiedRoles(credentials, lifetime)
      return store
        .list()
        .map(({ id }) => id)
        .filter((id) => authorized.has(id))
    },
    async openHistory(account: Account, signal: AbortSignal) {
      const adapter = await ready
      if (!credentials || !adapter?.openHistory) throw new GachaError('login-unavailable')
      const verified = (await verifiedRoles(credentials, signal)).get(
        accountId(account.game, account.uid),
      )
      if (!verified) throw new GachaError('invalid-credentials')
      signal.throwIfAborted()
      return adapter.openHistory(verified.session, verified.role, signal)
    },
    async openClientHistory(account: Account, gamePath: string | undefined, signal: AbortSignal) {
      const adapter = await ready
      signal.throwIfAborted()
      if (!adapter?.openClientHistory) throw new GachaError('client-refresh-unavailable')
      try {
        return await adapter.openClientHistory(
          { game: account.game, uid: account.uid },
          gamePath,
          signal,
        )
      } catch (error) {
        signal.throwIfAborted()
        if (error instanceof GachaError) throw error
        throw new GachaError('sync-failed')
      }
    },
    async run(
      input: LoginRequest,
      store: ArchiveStore,
      transport: AbortSignal,
    ): Promise<LoginProgress> {
      const signal = AbortSignal.any([transport, lifetime])
      signal.throwIfAborted()
      if (input.action === 'start' || input.action === 'shared') return start(input, signal)
      if (input.action === 'reauth') {
        const { target, ...request } = input
        const account = store.get(target)
        if (!account) throw new GachaError('no-account')
        return start({ ...request, action: 'start', game: account.game }, signal, target)
      }
      const { id } = input
      if (input.action === 'cancel') {
        finish(id)
        return { status: 'cancelled' }
      }
      const flow = flows.get(id)
      const step = flow?.step
      if (!flow || !step) throw new GachaError('login-expired')
      if (flow.busy) throw new GachaError('rate-limit')

      const operation = AbortSignal.any([signal, flow.controller.signal])
      flow.busy = true
      try {
        if (input.action === 'save') {
          const { game, uid, player, knownUser } = input
          const key = accountId(game, uid)
          if (
            'resume' in step ||
            (flow.target !== undefined && flow.target !== key) ||
            !step.view.roles.some((role) => role.game === game && role.uid === uid)
          ) {
            throw new GachaError('invalid-request')
          }
          if (!credentials) throw new GachaError('login-unavailable')
          const existing = store.get(key)
          if (flow.target && !existing) throw new GachaError('no-account')
          if (!existing) store.validatePlayer(player, knownUser)
          if (step.grant) {
            await saveGrant(credentials, step.grant, operation)
          } else if (!(await verifiedRoles(credentials, operation)).has(key)) {
            throw new GachaError('invalid-credentials')
          }
          if (!flow.target) {
            await store.merge(game, { uid, timezone: 8, records: [] }, player, operation, {
              knownUser,
            })
          }
          operation.throwIfAborted()
          const account = store.get(key)
          if (!account) throw new GachaError(flow.target ? 'no-account' : 'storage')
          finish(id)
          return { status: 'saved', account, ...(existing && step.grant ? { updated: true } : {}) }
        }

        if (!('resume' in step) || input.action !== continuationAction[step.view.status]) {
          throw new GachaError('invalid-request')
        }
        if (input.action === 'challenge' && step.view.status === 'challenge') {
          const isV3Proof = 'geetest_challenge' in input.proof
          if (isV3Proof !== (step.view.challenge.version === 3)) {
            throw new GachaError('invalid-request')
          }
        }
        if (input.action === 'poll') {
          const now = performance.now()
          if (now < flow.pollAfter) throw new GachaError('rate-limit')
          flow.pollAfter = now + pollInterval
        }
        const { id: _id, ...continuation } = input
        flow.step = await requestStep(() => step.resume(continuation, operation), operation, flow)
        operation.throwIfAborted()
        return { ...flow.step.view, id }
      } catch (error) {
        if (
          signal.aborted ||
          (error instanceof GachaError &&
            ['login-expired', 'no-account', 'login-account-mismatch'].includes(error.code))
        ) {
          finish(id)
        }
        throw error
      } finally {
        flow.busy = false
      }
    },
  }
}
