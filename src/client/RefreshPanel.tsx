import { useCallback, useEffect, useState } from 'react'
import { poolTypes, type Account, type AccountId } from '../archive.js'
import { GachaError, type HubCall, type RefreshMode, type RefreshProgress } from '../bridge.js'
import { useRequest } from './bridge.js'
import { errorLabel, formatCount, pageName, poolName, type Translate } from './copy.js'
import type { RefreshSource, RefreshTarget } from './refresh.js'
import { Button } from './ui/Button.js'
import { Select } from './ui/Select.js'
import { TextField } from './ui/TextField.js'

interface RefreshFormProps {
  t: Translate
  mode: RefreshMode
  source: RefreshSource
  accounts: readonly Account[]
  onManage: () => void
  onStart: (target: RefreshTarget) => void
  failed?: { account: Account; gamePath?: string | undefined; error: unknown } | undefined
}

function describeAccount(t: Translate, { game, alias, uid }: Account) {
  return [pageName(t, game), alias, t('account.uid', { uid })].filter(Boolean).join(' · ')
}

function needsLogin(error: unknown) {
  return (
    error instanceof GachaError &&
    ['invalid-credentials', 'login-expired', 'no-account'].includes(error.code)
  )
}

export function refreshErrorLabel(t: Translate, error: unknown, source: RefreshSource) {
  if (source === 'miyoushe' && needsLogin(error)) return t('refresh.signInAgain')
  if (error instanceof GachaError && error.code === 'expired-link')
    return t(source === 'client' ? 'refresh.clientExpired' : 'refresh.expired')
  if (source === 'client' && error instanceof GachaError && error.code === 'login-account-mismatch')
    return t('refresh.clientMismatch')
  return errorLabel(t, error)
}

export function RefreshPanel(props: RefreshFormProps & { call: HubCall }) {
  if (props.source === 'client') return <RefreshForm {...props} />
  return <MiyousheRefreshPanel {...props} />
}

function MiyousheRefreshPanel(props: RefreshFormProps & { call: HubCall }) {
  const { t, call } = props
  const [ids, setIds] = useState<readonly AccountId[]>()
  const [error, setError] = useState<unknown>()
  const startRequest = useRequest()
  const load = useCallback(() => {
    const signal = startRequest()
    void call('refresh-accounts', null, signal).then(
      (result) => {
        if (!signal.aborted) setIds(result)
      },
      (cause: unknown) => {
        if (!signal.aborted) setError(cause)
      },
    )
  }, [call, startRequest])

  useEffect(load, [load])

  if (error !== undefined) {
    return (
      <div className="gh-dialog-stack">
        <p className="text-sm text-danger" role="alert">
          {errorLabel(t, error)}
        </p>
        <Button
          className="justify-self-start"
          onClick={() => {
            setError(undefined)
            load()
          }}
        >
          {t('retry')}
        </Button>
      </div>
    )
  }
  if (!ids)
    return (
      <p className="gh-muted" role="status">
        {t('refresh.loading')}
      </p>
    )
  return <RefreshForm {...props} availableIds={ids} />
}

export function RefreshForm({
  t,
  mode,
  source,
  accounts,
  availableIds,
  onManage,
  onStart,
  failed,
}: RefreshFormProps & { availableIds?: readonly AccountId[] }) {
  const client = source === 'client'
  const targets = client ? accounts : accounts.filter(({ id }) => availableIds?.includes(id))
  const [selection, setSelection] = useState(failed?.account.id)
  const [gamePath, setGamePath] = useState(failed?.gamePath ?? '')
  const [error, setError] = useState(failed?.error)
  const account = targets.length === 1 ? targets[0] : targets.find(({ id }) => id === selection)
  const alert = error !== undefined && (
    <p role="alert" className="text-sm text-danger">
      {refreshErrorLabel(t, error, source)}
    </p>
  )

  if (!targets.length) {
    return (
      <div className="gh-dialog-stack">
        <p className="gh-note">{t(client ? 'refresh.clientNoAccounts' : 'refresh.noAccounts')}</p>
        {alert}
        <Button className="justify-self-start" onClick={onManage}>
          {t('account.manage')}
        </Button>
      </div>
    )
  }
  return (
    <form
      className="gh-dialog-stack"
      onSubmit={(event) => {
        event.preventDefault()
        if (account) onStart({ account, mode, source, gamePath: gamePath.trim() || undefined })
      }}
    >
      {targets.length === 1 && account ? (
        <p className="text-base font-medium">{describeAccount(t, account)}</p>
      ) : (
        <Select
          label={t('account.login.role')}
          value={account?.id}
          placeholder={t(
            client ? 'refresh.clientRolePlaceholder' : 'account.login.rolePlaceholder',
          )}
          options={targets.map((target) => ({
            value: target.id,
            label: describeAccount(t, target),
          }))}
          onChange={(id) => {
            if (account?.game !== targets.find((target) => target.id === id)?.game) setGamePath('')
            setSelection(id)
            setError(undefined)
          }}
        />
      )}
      <p className="gh-muted">
        {t(mode === 'full' ? 'refresh.fullHint' : 'refresh.incrementalHint')}
      </p>
      {client && (
        <>
          <p className="gh-muted">{t('refresh.clientHint')}</p>
          {account && (
            <TextField
              label={t('refresh.clientPath')}
              value={gamePath}
              maxLength={4096}
              autoComplete="off"
              spellCheck={false}
              onChange={(path) => {
                setGamePath(path)
                setError(undefined)
              }}
            />
          )}
        </>
      )}
      {alert}
      <div className="gh-toolbar">
        <Button type="submit" variant="primary" disabled={!account}>
          {t(`refresh.${mode}`)}
        </Button>
        {!client && needsLogin(error) && <Button onClick={onManage}>{t('account.manage')}</Button>}
      </div>
    </form>
  )
}

export function RefreshActivity({
  t,
  account,
  source,
  progress,
  canCancel,
  cancelError,
  onCancel,
  onClose,
}: {
  t: Translate
  account: Account
  source: RefreshSource
  progress: RefreshProgress
  canCancel: boolean
  cancelError?: unknown
  onCancel: () => void
  onClose: () => void
}) {
  const operation =
    progress.stage === 'fetching'
      ? t('refresh.fetching', {
          pool: poolName(t, account.game, progress.pool),
          page: formatCount(progress.page),
        })
      : t(
          source === 'client' && progress.stage === 'authorizing'
            ? 'refresh.clientReading'
            : `refresh.${progress.stage}`,
        )
  const total = progress.stage === 'fetching' ? progress.totalPools : poolTypes[account.game].length
  const completed =
    progress.stage === 'fetching'
      ? progress.completedPools
      : progress.stage === 'saving'
        ? total
        : undefined
  const count =
    completed === undefined ? undefined : t('refresh.poolsComplete', { completed, total })

  return (
    <div className="gh-dialog-stack" data-game={account.game}>
      <p className="break-words text-base font-medium">{describeAccount(t, account)}</p>
      <div className="gh-refresh-progress">
        <div className="gh-refresh-progress-meta">
          <p className="min-w-0 font-medium text-ink" role="status">
            {operation}
          </p>
          {count && (
            <span className="text-xs tabular-nums text-soft" aria-hidden="true">
              {count}
            </span>
          )}
        </div>
        <div
          className="gh-refresh-progress-track"
          data-state={completed === undefined ? 'indeterminate' : undefined}
          role="progressbar"
          aria-label={t('refresh.progress')}
          aria-valuemax={completed === undefined ? undefined : total}
          aria-valuenow={completed}
          aria-valuetext={count}
        >
          {completed === undefined ? (
            <span className="gh-refresh-progress-pulse" />
          ) : (
            Array.from({ length: total }, (_, index) => (
              <span
                key={index}
                className="gh-refresh-progress-segment"
                data-state={
                  index < completed ? 'complete' : index === completed ? 'active' : undefined
                }
              />
            ))
          )}
        </div>
      </div>
      {cancelError !== undefined && (
        <p className="text-sm text-danger" role="alert">
          {errorLabel(t, cancelError)}
        </p>
      )}
      <div className="gh-toolbar justify-end">
        <Button onClick={onClose}>{t('refresh.background')}</Button>
        <Button variant="danger" disabled={!canCancel} onClick={onCancel}>
          {t('refresh.cancel')}
        </Button>
      </div>
    </div>
  )
}
