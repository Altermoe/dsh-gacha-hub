import { useCallback, useEffect, useState } from 'react'
import type { Account, AccountId } from '../archive.js'
import { GachaError, type HubCall, type MergeResult, type RefreshMode } from '../bridge.js'
import { useRequest } from './bridge.js'
import { errorLabel, pageName, type Translate } from './copy.js'
import { Button } from './ui/Button.js'
import { Select } from './ui/Select.js'

interface RefreshProps {
  t: Translate
  call: HubCall
  mode: RefreshMode
  accounts: readonly Account[]
  onManage: () => void
  onComplete: (account: Account, result: MergeResult) => void
}

export function RefreshPanel(props: RefreshProps) {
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
  call,
  mode,
  accounts,
  availableIds,
  onManage,
  onComplete,
}: RefreshProps & { availableIds: readonly AccountId[] }) {
  const targets = accounts.filter(({ id }) => availableIds.includes(id))
  const [selection, setSelection] = useState<AccountId>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const startRequest = useRequest()
  const account = targets.length === 1 ? targets[0] : targets.find(({ id }) => id === selection)
  const expiredLink = error instanceof GachaError && error.code === 'expired-link'
  const needsLogin =
    error instanceof GachaError &&
    ['invalid-credentials', 'login-expired', 'no-account'].includes(error.code)

  const describe = (target: Account) =>
    [pageName(t, target.game), target.alias, t('account.uid', { uid: target.uid })]
      .filter(Boolean)
      .join(' · ')

  async function refresh() {
    if (!account || busy) return
    const signal = startRequest()
    setBusy(true)
    setError(undefined)
    try {
      const result = await call('refresh', { id: account.id, mode }, signal)
      if (!signal.aborted) onComplete(account, result)
    } catch (cause) {
      if (!signal.aborted) setError(cause)
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  if (!targets.length) {
    return (
      <div className="gh-dialog-stack">
        <p className="gh-note">{t('refresh.noAccounts')}</p>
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
        void refresh()
      }}
    >
      {targets.length === 1 && account ? (
        <p className="text-base font-medium">{describe(account)}</p>
      ) : (
        <Select
          label={t('account.login.role')}
          value={account?.id}
          disabled={busy}
          placeholder={t('account.login.rolePlaceholder')}
          options={targets.map((target) => ({ value: target.id, label: describe(target) }))}
          onChange={(id) => {
            setSelection(id)
            setError(undefined)
          }}
        />
      )}
      <p className="gh-muted">
        {t(mode === 'full' ? 'refresh.fullHint' : 'refresh.incrementalHint')}
      </p>
      {busy && (
        <p role="status" className="gh-note">
          {t('refresh.working')}
        </p>
      )}
      {error !== undefined && (
        <p role="alert" className="text-sm text-danger">
          {needsLogin
            ? t('refresh.signInAgain')
            : expiredLink
              ? t('refresh.expired')
              : errorLabel(t, error)}
        </p>
      )}
      <div className="gh-toolbar">
        <Button type="submit" variant="primary" disabled={busy || !account}>
          {t(`refresh.${mode}`)}
        </Button>
        {needsLogin && <Button onClick={onManage}>{t('account.manage')}</Button>}
      </div>
    </form>
  )
}
