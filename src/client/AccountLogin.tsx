import { QRCodeCanvas } from 'qrcode.react'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  accountId,
  defaultPlayer,
  profileNameLimit,
  type Account,
  type PlayerId,
  type UserProfile,
} from '../archive.js'
import { GachaError, type HubCall } from '../bridge.js'
import type { LoginMethod, LoginProgress, LoginProof, LoginRequest } from '../login.js'
import type { Game } from '../preferences.js'
import { useRequest } from './bridge.js'
import {
  errorLabel,
  pageName,
  playerFromOption,
  playerName,
  playerOptionValue,
  playerOptions,
  type Label,
  type Translate,
} from './copy.js'
import { LoginChallenge } from './LoginChallenge.js'
import { Button } from './ui/Button.js'
import { Select } from './ui/Select.js'
import { TextField } from './ui/TextField.js'

export const loginMethodLabels = {
  shared: 'account.add.shared',
  qr: 'account.add.qr',
  sms: 'account.add.code',
  cookie: 'account.add.cookie',
} as const satisfies Record<LoginMethod, Label>

const roleKey = (role: { game: Account['game']; uid: string }) => accountId(role.game, role.uid)
const phonePattern = /^(?:\+86[ -]?)?1[3-9]\d{9}$/
const codePattern = /^\d{4,8}$/
const cookieLimit = 8192

export function AccountLogin({
  t,
  call,
  game,
  method,
  target,
  initialPlayer,
  users,
  knownAccounts,
  onBack,
  onAdded,
}: {
  t: Translate
  call: HubCall
  game: Game | undefined
  method: LoginMethod
  target?: Account | undefined
  initialPlayer: PlayerId | undefined
  users?: readonly UserProfile[] | undefined
  knownAccounts?: readonly Account[] | undefined
  onBack: () => void
  onAdded: (account: Account, updated?: boolean) => void
}) {
  const [progress, setProgress] = useState<LoginProgress>()
  const [error, setError] = useState<unknown>()
  const [pending, setPending] = useState<LoginRequest['action'] | undefined>(
    method === 'shared' ? 'shared' : undefined,
  )
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [cookie, setCookie] = useState('')
  const [roleId, setRoleId] = useState<Account['id']>()
  const [player, setPlayer] = useState<PlayerId>(
    initialPlayer === undefined ? defaultPlayer : initialPlayer,
  )
  const session = useRef<string>(undefined)
  const step = useRef<HTMLElement>(null)
  const startRequest = useRequest()
  const busy = pending !== undefined

  useEffect(() => step.current?.focus(), [])

  useEffect(() => {
    return () => {
      if (session.current)
        void call('login', { action: 'cancel', id: session.current }).catch(() => {})
    }
  }, [call])

  const requestLogin = useCallback(
    (request: LoginRequest) => {
      const signal = startRequest()
      const input =
        request.action === 'start' && target
          ? { ...request, action: 'reauth' as const, target: target.id }
          : (request.action === 'start' || request.action === 'shared') && game !== undefined
            ? { ...request, game }
            : request
      return call('login', input, signal)
        .then((result) => {
          if (signal.aborted) return
          session.current = 'id' in result ? result.id : undefined
          if (result.status === 'roles') {
            const roles = result.roles.filter((role) =>
              target ? roleKey(role) === target.id : game === undefined || role.game === game,
            )
            const [onlyRole] = roles
            setProgress({ ...result, roles })
            setRoleId(roles.length === 1 && onlyRole ? roleKey(onlyRole) : undefined)
          } else {
            setProgress(result)
          }
          if (result.status === 'saved') onAdded(result.account, result.updated)
        })
        .catch((cause: unknown) => {
          if (!signal.aborted) setError(cause)
        })
        .finally(() => {
          if (!signal.aborted) setPending(undefined)
        })
    },
    [call, game, onAdded, startRequest, target],
  )

  const run = useCallback(
    (request: LoginRequest) => {
      setError(undefined)
      setPending(request.action)
      return requestLogin(request)
    },
    [requestLogin],
  )

  useEffect(() => {
    if (method === 'shared') void requestLogin({ action: 'shared' })
  }, [method, requestLogin])

  useEffect(() => {
    if (progress?.status !== 'qr' || error !== undefined || busy) return
    const timer = setTimeout(() => void run({ action: 'poll', id: progress.id }), 1500)
    return () => clearTimeout(timer)
  }, [busy, error, progress, run])

  const onProof = useCallback(
    (proof: LoginProof) => {
      if (progress?.status === 'challenge')
        void run({ action: 'challenge', id: progress.id, proof })
    },
    [progress, run],
  )

  const noRoles =
    (progress?.status === 'roles' && progress.roles.length === 0) ||
    (error instanceof GachaError && error.code === 'no-account')
  const ended =
    noRoles ||
    (error instanceof GachaError &&
      (error.code === 'login-expired' || error.code === 'login-account-mismatch'))
  const role =
    progress?.status === 'roles' && progress.roles.find((value) => roleKey(value) === roleId)
  const savedAccount = target ?? knownAccounts?.find(({ id }) => roleId === id)

  return (
    <section
      ref={step}
      tabIndex={-1}
      className="gh-dialog-stack"
      aria-label={t(loginMethodLabels[method])}
    >
      <div className="gh-toolbar items-center justify-between gap-x-3 gap-y-2 border-b border-b-solid border-line pb-3">
        <h3 className="text-base font-medium">{t(loginMethodLabels[method])}</h3>
        <Button variant="ghost" onClick={onBack}>
          {t('account.login.back')}
        </Button>
      </div>
      {target && (
        <p className="gh-muted">
          {t('account.reauth.target', { game: pageName(t, target.game), uid: target.uid })}
        </p>
      )}
      {!target && method !== 'shared' && !ended && progress === undefined && (
        <p className="gh-muted">{t('account.login.shareHint')}</p>
      )}
      {method === 'shared' && error !== undefined && !ended && !progress && (
        <Button className="justify-self-start" onClick={() => void run({ action: 'shared' })}>
          {t('retry')}
        </Button>
      )}
      {progress === undefined && method === 'qr' && (
        <Button
          className="justify-self-start"
          variant="primary"
          disabled={busy}
          onClick={() => void run({ action: 'start', method: 'qr' })}
        >
          {t('account.login.qrStart')}
        </Button>
      )}
      {progress === undefined && method === 'cookie' && (
        <form
          className="gh-dialog-stack"
          onSubmit={(event) => {
            event.preventDefault()
            if (busy || !cookie.trim()) return
            const input = cookie.trim()
            setCookie('')
            void run({ action: 'start', method: 'cookie', cookie: input })
          }}
        >
          <TextField
            label={t('account.login.cookie')}
            type="password"
            value={cookie}
            onChange={setCookie}
            onPaste={(event) => {
              const text = event.clipboardData.getData('text')
              if (!/[\r\n]/.test(text)) return
              event.preventDefault()
              const { selectionStart, selectionEnd } = event.currentTarget
              const prefix = cookie.slice(0, selectionStart ?? cookie.length)
              const suffix = cookie.slice(selectionEnd ?? cookie.length)
              setCookie(`${prefix}${text.replace(/[\r\n]+/g, ';')}${suffix}`.slice(0, cookieLimit))
            }}
            maxLength={cookieLimit}
            disabled={busy}
            autoComplete="off"
            spellCheck={false}
            required
          />
          <Button
            className="justify-self-start"
            variant="primary"
            type="submit"
            disabled={busy || !cookie.trim()}
          >
            {t('account.login.continue')}
          </Button>
        </form>
      )}
      {progress === undefined && method === 'sms' && (
        <form
          className="gh-dialog-stack"
          onSubmit={(event) => {
            event.preventDefault()
            if (!busy && phonePattern.test(phone.trim())) {
              void run({ action: 'start', method: 'sms', phone: phone.trim() })
            }
          }}
        >
          <TextField
            label={t('account.login.phone')}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            value={phone}
            onChange={setPhone}
            maxLength={15}
            disabled={busy}
            required
          />
          <Button
            className="justify-self-start"
            variant="primary"
            type="submit"
            disabled={busy || !phonePattern.test(phone.trim())}
          >
            {t('account.login.sendCode')}
          </Button>
        </form>
      )}
      {progress?.status === 'qr' && !ended && (
        <div className="grid justify-items-start gap-3">
          <QRCodeCanvas
            value={progress.url}
            size={184}
            marginSize={4}
            title={t('account.add.qr')}
          />
          <p className="gh-muted" role="status">
            {t(progress.scanned ? 'account.login.qrScanned' : 'account.login.qrScan')}
          </p>
          {error !== undefined && (
            <Button disabled={busy} onClick={() => void run({ action: 'poll', id: progress.id })}>
              {t('retry')}
            </Button>
          )}
        </div>
      )}
      {progress?.status === 'sms' && !ended && (
        <form
          className="gh-dialog-stack"
          onSubmit={(event) => {
            event.preventDefault()
            if (busy || !codePattern.test(code)) return
            void run({ action: 'verify', id: progress.id, code })
            setCode('')
          }}
        >
          <p className="gh-muted" role="status">
            {t('account.login.codeSent')}
          </p>
          <TextField
            label={t('account.login.code')}
            value={code}
            inputMode="numeric"
            autoComplete="one-time-code"
            onChange={setCode}
            maxLength={8}
            disabled={busy}
            required
          />
          <Button
            className="justify-self-start"
            variant="primary"
            type="submit"
            disabled={busy || !codePattern.test(code)}
          >
            {t('account.login.continue')}
          </Button>
        </form>
      )}
      {progress?.status === 'challenge' && !busy && error === undefined && (
        <LoginChallenge t={t} challenge={progress.challenge} onProof={onProof} />
      )}
      {progress?.status === 'roles' && !ended && (
        <form
          className="gh-dialog-stack"
          onSubmit={(event) => {
            event.preventDefault()
            if (!busy && role)
              void run({
                action: 'save',
                id: progress.id,
                game: role.game,
                uid: role.uid,
                player: savedAccount ? savedAccount.player : (player?.trim() ?? null),
                ...(users ? { knownUser: true } : {}),
              })
          }}
        >
          {!target && (
            <>
              <Select
                label={t('account.login.role')}
                value={roleId}
                placeholder={t('account.login.rolePlaceholder')}
                options={progress.roles.map((value) => ({
                  value: roleKey(value),
                  label: [
                    pageName(t, value.game),
                    value.nickname,
                    t('account.uid', { uid: value.uid }),
                    value.regionName,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                }))}
                onChange={setRoleId}
                disabled={busy}
              />
              {savedAccount ? (
                <p className="gh-muted">
                  {t('account.owner', { player: playerName(t, savedAccount.player, users) })}
                </p>
              ) : users ? (
                <Select
                  label={t('user.ownership')}
                  value={playerOptionValue(player)}
                  options={playerOptions(t, users)}
                  onChange={(value) => setPlayer(playerFromOption(value))}
                  disabled={busy || !role}
                />
              ) : (
                <TextField
                  label={t('user.ownership')}
                  value={player ?? ''}
                  onChange={setPlayer}
                  maxLength={profileNameLimit}
                  placeholder={playerName(t, defaultPlayer)}
                  disabled={busy}
                />
              )}
            </>
          )}
          <Button
            className="justify-self-start"
            variant="primary"
            type="submit"
            disabled={busy || !role}
          >
            {t(target ? 'account.reauth.save' : 'account.save')}
          </Button>
        </form>
      )}
      {busy && pending !== 'poll' && (
        <p className="gh-muted" role="status">
          {t('account.login.working')}
        </p>
      )}
      {(error !== undefined || noRoles) && (
        <p className="text-sm text-danger" role="alert">
          {noRoles
            ? target
              ? t('error.login-account-mismatch')
              : game === undefined
                ? t('account.login.noRoles')
                : t('account.login.noRolesForGame', { game: pageName(t, game) })
            : errorLabel(t, error)}
        </p>
      )}
    </section>
  )
}
