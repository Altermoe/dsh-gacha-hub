import { createRequire } from 'node:module'
import { GachaError, linkLimit } from '../bridge.js'
import type { Game } from '../preferences.js'

import type {
  GenshinWishAccess,
  GenshinWishPool,
  GenshinWishRecord,
  MihoyoAppRequest,
  MihoyoRequestError,
  MiyousheRole,
  MiyousheSession,
} from './mihoyo.js'

type Market = 'cn' | 'global'

export interface HistoryAccess {
  game: Game
  market: Market
  authkey: string
  authkeyVersion: string
  signType: string
  lang: string
  region: string | null
}

export interface MihoyoHistoryService {
  getHistoryPage(
    access: HistoryAccess,
    pool: string,
    endId: string,
    page: number,
    signal: AbortSignal,
  ): Promise<Record<string, unknown>>
  createGenshinWishAccess(
    session: MiyousheSession,
    role: Pick<MiyousheRole, 'gameBiz' | 'uid' | 'region'>,
    signal?: AbortSignal,
  ): Promise<GenshinWishAccess>
  getGenshinWishPage(
    access: GenshinWishAccess,
    pool: GenshinWishPool,
    endId?: string,
    signal?: AbortSignal,
  ): Promise<GenshinWishRecord[]>
}

interface PrivateHistoryModule {
  readHistoryLink(
    game: Game,
    link: string,
    limit: number,
    fail: (code: 'wrong-game' | 'invalid-link') => GachaError,
  ): HistoryAccess
  createHistoryService(options: {
    fetch: typeof fetch
    error: (kind: MihoyoRequestError['kind'], code?: number) => MihoyoRequestError
    headersFor: (request: MihoyoAppRequest, cookies: Record<string, string>) => Promise<HeadersInit>
  }): MihoyoHistoryService
}

const require = createRequire(import.meta.url)

export function privateHistory(): PrivateHistoryModule {
  try {
    return require('../../login/private/legacy-history.mjs') as PrivateHistoryModule
  } catch {
    throw new GachaError('login-unavailable')
  }
}

export function readHistoryLink(game: Game, link: string): HistoryAccess {
  return privateHistory().readHistoryLink(game, link, linkLimit, (code) => new GachaError(code))
}
