import type { Account, AccountId, PlayerId } from './archive.js'
import type { Game } from './preferences.js'

export const loginMethods = ['qr', 'sms', 'cookie'] as const
export type LoginMethod = (typeof loginMethods)[number] | 'shared'

export interface LoginRole {
  game: Game
  uid: string
  region: string
  regionName: string
  nickname: string
}

export type LoginChallenge =
  | { version: 3; id: string; challenge: string }
  | { version: 4; id: string; riskType: string; sessionId: string }

export type LoginProof =
  | { geetest_challenge: string; geetest_validate: string; geetest_seccode: string }
  | { lot_number: string; captcha_output: string; pass_token: string; gen_time: string }

type LoginInput =
  | { method: 'qr' }
  | { method: 'sms'; phone: string }
  | { method: 'cookie'; cookie: string }

export type LoginStart = { action: 'start'; game?: Game | undefined } & LoginInput

type LoginReauth = { action: 'reauth'; target: AccountId } & LoginInput

export type LoginContinuation =
  | { action: 'poll' }
  | { action: 'verify'; code: string }
  | { action: 'challenge'; proof: LoginProof }

export type LoginRequest =
  | LoginStart
  | LoginReauth
  | { action: 'shared'; game?: Game | undefined }
  | (LoginContinuation & { id: string })
  | { action: 'cancel'; id: string }
  | {
      action: 'save'
      id: string
      game: Game
      uid: string
      player: PlayerId
      knownUser?: true | undefined
    }

export type LoginState =
  | { status: 'qr'; url: string; scanned: boolean }
  | { status: 'sms' }
  | { status: 'challenge'; challenge: LoginChallenge }
  | { status: 'roles'; roles: readonly LoginRole[] }

export type LoginProgress =
  | (LoginState & { id: string })
  | { status: 'saved'; account: Account; updated?: true }
  | { status: 'cancelled' }
