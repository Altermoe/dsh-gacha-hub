import { createAlova, type AlovaRequestAdapter } from 'alova'
import adapterFetch, { type FetchRequestInit } from 'alova/fetch'
import { startRequest } from './diagnostics.js'
import { privateHistory, type MihoyoHistoryService } from './history-source.js'
import { abortOutcome, observePrivateFetch } from './request-diagnostics.js'

const passport = 'https://passport-api.mihoyo.com/account/ma-cn-passport/app'
const roleList = 'https://api-takumi.miyoushe.com/binding/api/getUserGameRolesByStoken'
const profileDetail = 'https://bbs-api.miyoushe.com/user/api/getUserFullInfo'
const avatarHosts = new Set([
  'bbs-static.miyoushe.com',
  'upload-bbs.miyoushe.com',
  'bbs-static.mihoyo.com',
  'upload-bbs.mihoyo.com',
])
const noPersistentCache = { get: () => undefined, set() {}, remove() {}, clear() {} }

export interface MihoyoAppRequest {
  method: 'GET' | 'POST'
  url: string
  body?: string
}

export interface MihoyoServiceOptions {
  /** App protocol headers supplied by the Host's authorization integration. */
  appHeaders?: (request: MihoyoAppRequest) => HeadersInit | Promise<HeadersInit>
  fetch?: typeof fetch
}

export interface MiyousheSession {
  aid: string
  mid: string
  stoken: string
}

export interface MiyousheRole {
  gameBiz: string
  uid: string
  region: string
  regionName: string
  nickname: string
  isChosen: boolean
}

export type QrLoginStatus =
  | { status: 'Init' | 'Created' | 'Scanned' }
  | { status: 'Confirmed'; session: MiyousheSession }

export interface GenshinWishAccess {
  authKey: string
  authKeyVersion: number
  signType: number
}

export type GenshinWishPool = '100' | '200' | '301' | '302' | '400' | '500'

export interface GenshinWishRecord {
  uid: string
  id: string
  gachaType: string
  itemId: string
  name: string
  itemType: string
  rankType: string
  time: string
  count: string
}

type ErrorKind =
  | 'app-headers-required'
  | 'cancelled'
  | 'http'
  | 'invalid-credentials'
  | 'invalid-response'
  | 'retcode'
  | 'transport'
  | 'unsupported-game'

export class MihoyoRequestError extends Error {
  constructor(
    readonly kind: ErrorKind,
    readonly code?: number,
  ) {
    super(code === undefined ? `miHoYo ${kind}` : `miHoYo ${kind} (${code})`)
    this.name = 'MihoyoRequestError'
  }
}

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new MihoyoRequestError('invalid-response')
  }
  return value as Record<string, unknown>
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new MihoyoRequestError('invalid-response')
  return value
}

function string(value: unknown, allowEmpty = false): string {
  if (typeof value !== 'string' || (!allowEmpty && value.trim() === '')) {
    throw new MihoyoRequestError('invalid-response')
  }
  return value
}

function integer(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new MihoyoRequestError('invalid-response')
  }
  return value
}

function uid(value: unknown): string {
  const id = typeof value === 'number' ? String(integer(value)) : string(value)
  if (!/^\d+$/.test(id)) throw new MihoyoRequestError('invalid-response')
  return id
}

function cookie(fields: Record<string, string>): string {
  return Object.entries(fields)
    .map(([name, value]) => {
      if (!value || /[\s;,]/.test(value)) throw new MihoyoRequestError('invalid-credentials')
      return `${name}=${value}`
    })
    .join('; ')
}

function readQrStatus(value: unknown): QrLoginStatus {
  const data = object(value)
  const status = data.status
  if (status === 'Init' || status === 'Created' || status === 'Scanned') return { status }
  if (status !== 'Confirmed') throw new MihoyoRequestError('invalid-response')
  const user = object(data.user_info)
  const tokens = list(data.tokens).map(object)
  const token = tokens.find(({ token_type }) => token_type === 1)
  return {
    status,
    session: { aid: uid(user.aid), mid: string(user.mid), stoken: string(token?.token) },
  }
}

function readRole(value: unknown): MiyousheRole {
  const role = object(value)
  return {
    gameBiz: string(role.game_biz),
    uid: uid(role.game_uid),
    region: string(role.region),
    regionName: string(role.region_name, true),
    nickname: string(role.nickname, true),
    isChosen: role.is_chosen === true,
  }
}

function readAvatar(value: unknown, aid: string): string | null | undefined {
  const profile = object(object(value).user_info)
  if (uid(profile.uid) !== aid) throw new MihoyoRequestError('invalid-response')
  if (profile.avatar_url === '' || profile.avatar_url === null) return null
  if (typeof profile.avatar_url !== 'string' || profile.avatar_url.length > 2048) return
  const url = URL.parse(profile.avatar_url)
  if (
    url?.protocol === 'https:' &&
    avatarHosts.has(url.hostname) &&
    !url.port &&
    !url.username &&
    !url.password
  ) {
    return url.href
  }
}

interface RequestDetails {
  httpStatus?: number
  retcode?: number
}

interface RequestTrace {
  details: RequestDetails
  requestSignal?: AbortSignal
}

async function sendRequest<T>(
  endpoint: string,
  method: 'GET' | 'POST',
  send: (meta?: RequestTrace) => PromiseLike<T>,
): Promise<T> {
  const span = startRequest(endpoint, method)
  if (!span) return send()
  const meta: RequestTrace = { details: {} }
  try {
    const value = await send(meta)
    span.finish('success', meta.details)
    return value
  } catch (error) {
    const aborted = abortOutcome(meta.requestSignal)
    if (aborted?.outcome === 'cancelled') span.finish('cancelled', meta.details)
    else {
      const code = error instanceof MihoyoRequestError ? error.kind : 'unexpected'
      span.finish('error', { ...meta.details, errorCode: aborted?.errorCode ?? code })
    }
    throw error
  }
}

/** Creates a Host-side request service. Each call carries only its own credentials. */
export function createMihoyoService({
  appHeaders,
  fetch: fetchRequest = globalThis.fetch,
}: MihoyoServiceOptions = {}) {
  const requestAdapter: AlovaRequestAdapter<FetchRequestInit, Response, Headers> = (
    elements,
    method,
  ) =>
    adapterFetch({
      customFetch: (input, init) => {
        // Alova's fetch adapter supplies its own signal for Method.abort().
        const signals = [AbortSignal.timeout(15_000)]
        if (init?.signal) signals.push(init.signal)
        if (method.config.signal) signals.push(method.config.signal)
        const signal = AbortSignal.any(signals)
        const trace = method.meta as RequestTrace | undefined
        if (trace) trace.requestSignal = signal
        return fetchRequest(input, {
          ...init,
          signal,
          cache: 'no-store',
          redirect: 'error',
        })
      },
    })(elements, method)

  const alova = createAlova({
    requestAdapter,
    cacheFor: null,
    cacheLogger: false,
    shareRequest: false,
    snapshots: 0,
    l2Cache: noPersistentCache,
    responded: {
      async onSuccess(response, method): Promise<unknown> {
        const trace = method.meta as RequestTrace | undefined
        if (trace) trace.details.httpStatus = response.status
        if (!response.ok) throw new MihoyoRequestError('http', response.status)
        const payload: unknown = await response.json().catch(() => {
          throw new MihoyoRequestError(
            method.config.signal?.aborted ? 'cancelled' : 'invalid-response',
          )
        })
        const envelope = object(payload)
        const code = integer(envelope.retcode)
        if (trace) trace.details.retcode = code
        if (code !== 0) throw new MihoyoRequestError('retcode', code)
        return envelope.data
      },
      onError(_error, method) {
        throw new MihoyoRequestError(method.config.signal?.aborted ? 'cancelled' : 'transport')
      },
    },
  })

  async function headersFor(request: MihoyoAppRequest, accountCookie?: string) {
    if (!appHeaders) throw new MihoyoRequestError('app-headers-required')
    const headers = new Headers(await appHeaders(request))
    if (accountCookie === undefined) headers.delete('cookie')
    else headers.set('cookie', accountCookie)
    const result: Record<string, string> = {}
    headers.forEach((value, name) => {
      result[name] = value
    })
    return result
  }

  async function postApp<T>(
    endpoint: string,
    url: string,
    data: Record<string, string>,
    transform: (value: unknown) => T,
    signal?: AbortSignal,
    accountCookie?: string,
  ): Promise<T> {
    const body = JSON.stringify(data)
    const headers = await headersFor({ method: 'POST', url, body }, accountCookie)
    return sendRequest(endpoint, 'POST', (meta) =>
      alova.Post(url, body, { headers, signal: signal ?? null, transform, meta }),
    )
  }

  let history: MihoyoHistoryService | undefined
  function getHistory() {
    return (history ??= privateHistory().createHistoryService({
      fetch: observePrivateFetch(fetchRequest),
      error: (kind, code) => new MihoyoRequestError(kind, code),
      headersFor: (request, cookies) => headersFor(request, cookie(cookies)),
    }))
  }

  function lookupAvatar(aid: string, signal?: AbortSignal): Promise<string | null | undefined> {
    const url = new URL(profileDetail)
    url.searchParams.set('uid', aid)
    return sendRequest('mihoyo.avatar', 'GET', (meta) =>
      alova.Get(url.href, {
        signal: signal ?? null,
        transform: (value) => readAvatar(value, aid),
        meta,
      }),
    )
  }

  return {
    async getHistoryPage(...args: Parameters<MihoyoHistoryService['getHistoryPage']>) {
      return getHistory().getHistoryPage(...args)
    },
    createQrLogin(signal?: AbortSignal) {
      return postApp(
        'mihoyo.qr-create',
        `${passport}/createQRLogin`,
        {},
        (value) => {
          const data = object(value)
          return { url: string(data.url), ticket: string(data.ticket) }
        },
        signal,
      )
    },
    queryQrLogin(ticket: string, signal?: AbortSignal) {
      return postApp(
        'mihoyo.qr-status',
        `${passport}/queryQRLoginStatus`,
        { ticket },
        readQrStatus,
        signal,
      )
    },
    async listRoles(session: MiyousheSession, signal?: AbortSignal): Promise<MiyousheRole[]> {
      const accountCookie = cookie({ stuid: session.aid, stoken: session.stoken, mid: session.mid })
      const headers = await headersFor({ method: 'GET', url: roleList }, accountCookie)
      return sendRequest('mihoyo.roles', 'GET', (meta) =>
        alova.Get(roleList, {
          headers,
          signal: signal ?? null,
          transform: (value) => list(object(value).list).map(readRole),
          meta,
        }),
      )
    },
    lookupAvatar,
    async getAvatar(aid: string, signal?: AbortSignal): Promise<string | undefined> {
      return (await lookupAvatar(aid, signal)) ?? undefined
    },
    async createGenshinWishAccess(
      ...args: Parameters<MihoyoHistoryService['createGenshinWishAccess']>
    ) {
      return getHistory().createGenshinWishAccess(...args)
    },
    async getGenshinWishPage(...args: Parameters<MihoyoHistoryService['getGenshinWishPage']>) {
      return getHistory().getGenshinWishPage(...args)
    },
  }
}
