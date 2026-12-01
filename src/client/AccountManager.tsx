import { useCallback, useEffect, useId, useRef, useState, type Ref } from 'react'
import { profileNameLimit, type Account, type AccountId } from '../archive.js'
import {
  GachaError,
  type AccountStatus,
  type ErrorCode,
  type HubCall,
  type HubEndpoints,
} from '../bridge.js'
import { loginMethods, type LoginMethod } from '../login.js'
import { games, type Game } from '../preferences.js'
import { AccountLogin, loginMethodLabels } from './AccountLogin.js'
import { useRequest } from './bridge.js'
import { accountName, errorLabel, pageName, type Translate } from './copy.js'
import {
  ChevronDownIcon,
  CloseIcon,
  EditIcon,
  FullRefreshIcon,
  PlusIcon,
  TrashIcon,
} from './icons.js'
import { AccountAvatar } from './ui/AccountAvatar.js'
import { Button, IconButton } from './ui/Button.js'
import { Menu, MenuItem, MenuLabel } from './ui/Menu.js'

type CredentialMethod = (typeof loginMethods)[number]
type LoginFlow =
  | { method: LoginMethod; target?: undefined }
  | { method: CredentialMethod; target: Account }
type CredentialCheck = { status: AccountStatus | undefined; error: unknown }

function credentialReason(t: Translate, code: ErrorCode): string {
  switch (code) {
    case 'invalid-credentials':
    case 'login-expired':
      return t('account.status.detail.expired')
    case 'no-account':
      return t('account.status.detail.missing')
    case 'login-failed':
      return t('account.status.detail.failed')
    default:
      return t(`error.${code}`)
  }
}

function credentialFailure(t: Translate, { status, error }: CredentialCheck): string | undefined {
  if (error !== undefined) return errorLabel(t, error)
  if (!status || status.state === 'valid') return undefined
  const code = status.errorCode ?? (status.state === 'error' ? 'login-failed' : undefined)
  const request = status.requestError
  const detail =
    request &&
    t(
      `account.status.detail.${request.kind}`,
      'code' in request ? { code: request.code } : undefined,
    )
  if (!code || (code === 'login-failed' && detail)) return detail
  const reason = credentialReason(t, code)
  return detail ? `${reason} ${detail}` : reason
}

export function AccountManager({
  t,
  call,
  game,
  accounts,
  initialPlayer,
  onAdded,
  onSave,
  onDelete,
}: {
  t: Translate
  call: HubCall
  game: Game | undefined
  accounts: readonly Account[]
  initialPlayer: string | undefined
  onAdded: (account: Account, updated?: boolean) => void
  onSave: (account: Account) => void
  onDelete: (id: AccountId) => void
}) {
  const [flow, setFlow] = useState<LoginFlow>()
  const [methods, setMethods] = useState<readonly LoginMethod[]>()
  const [loginError, setLoginError] = useState<unknown>()
  const [checked, setChecked] = useState<HubEndpoints['account-status']['output']>({})
  const [statusError, setStatusError] = useState<unknown>()
  const [manualChecks, setManualChecks] = useState<Partial<Record<AccountId, CredentialCheck>>>({})
  const [checkRevision, setCheckRevision] = useState(0)
  const [reauthenticatedUid, setReauthenticatedUid] = useState<string>()
  const [deletedUid, setDeletedUid] = useState<string>()
  const [returnFocus, setReturnFocus] = useState<AccountId | 'add'>()
  const addButton = useRef<HTMLButtonElement>(null)
  const accountButton = useRef<HTMLButtonElement>(null)
  const reauthMethods = loginMethods.filter((method) => methods?.includes(method))
  const groups = (game === undefined ? games : [game])
    .map((game) => ({ game, accounts: accounts.filter((account) => account.game === game) }))
    .filter(({ accounts }) => accounts.length > 0)
  const accountIds = groups
    .flatMap(({ accounts }) => accounts.map(({ id }) => id))
    .sort()
    .join(',')

  useEffect(() => {
    const controller = new AbortController()
    void call('login-methods', null, controller.signal).then(
      (available) => {
        if (controller.signal.aborted) return
        setMethods(available)
        setLoginError(undefined)
      },
      (cause: unknown) => {
        if (!controller.signal.aborted) setLoginError(cause)
      },
    )
    return () => controller.abort()
  }, [call, checkRevision])

  useEffect(() => {
    if (!accountIds) return
    const controller = new AbortController()
    const ids = accountIds.split(',') as AccountId[]
    void call('account-status', { ids }, controller.signal).then(
      (statuses) => {
        if (controller.signal.aborted) return
        setChecked(Object.fromEntries(ids.map((id) => [id, statuses[id] ?? { state: 'error' }])))
        setStatusError(undefined)
      },
      (cause: unknown) => {
        if (!controller.signal.aborted) setStatusError(cause)
      },
    )
    return () => controller.abort()
  }, [accountIds, call, checkRevision])

  useEffect(() => {
    if (!flow && returnFocus) {
      const button =
        (returnFocus === 'add' ? addButton.current : accountButton.current) ?? addButton.current
      button?.focus()
    }
  }, [flow, returnFocus])

  const onReauthenticated = useCallback(
    (account: Account) => {
      onSave(account)
      setReturnFocus(account.id)
      setChecked({})
      setStatusError(undefined)
      setManualChecks({})
      setCheckRevision((revision) => revision + 1)
      setReauthenticatedUid(account.uid)
      setFlow(undefined)
    },
    [onSave],
  )

  if (flow) {
    return (
      <AccountLogin
        t={t}
        call={call}
        game={flow.target?.game ?? game}
        method={flow.method}
        target={flow.target}
        initialPlayer={initialPlayer}
        onAdded={flow.target ? onReauthenticated : onAdded}
        onBack={() => {
          setReturnFocus(flow.target?.id ?? 'add')
          setFlow(undefined)
        }}
      />
    )
  }

  return (
    <div className="gh-account-list">
      {groups.map(({ game, accounts }) => (
        <section key={game} className="gh-account-group" data-game={game}>
          <h3 className="gh-account-game">
            <span className="gh-dot" aria-hidden="true" />
            {pageName(t, game)}
          </h3>
          <div className="gh-account-rows">
            {accounts.map((account) => (
              <AccountCard
                key={account.id}
                t={t}
                account={account}
                call={call}
                check={
                  manualChecks[account.id] ?? { status: checked[account.id], error: statusError }
                }
                onCheck={(result) =>
                  setManualChecks((before) => ({ ...before, [account.id]: result }))
                }
                reauthMethods={reauthMethods}
                returnFocusRef={returnFocus === account.id ? accountButton : undefined}
                onReauth={(method) => {
                  setReauthenticatedUid(undefined)
                  setFlow({ method, target: account })
                }}
                onSave={onSave}
                onDelete={() => {
                  setDeletedUid(account.uid)
                  onDelete(account.id)
                }}
                focusList={() => addButton.current?.focus()}
              />
            ))}
          </div>
        </section>
      ))}
      <Menu
        align="center"
        trigger={
          <button ref={addButton} className="gh-account-add" type="button">
            <PlusIcon />
            {t('account.add')}
          </button>
        }
      >
        <MenuLabel>{t('account.add.methods')}</MenuLabel>
        {methods?.includes('shared') && (
          <MenuItem onSelect={() => setFlow({ method: 'shared' })}>
            {t(loginMethodLabels.shared)}
          </MenuItem>
        )}
        {(['cookie', 'qr', 'sms'] as const).map((choice) => (
          <MenuItem
            key={choice}
            disabled={!methods?.includes(choice)}
            onSelect={() => setFlow({ method: choice })}
          >
            {t(loginMethodLabels[choice])}
          </MenuItem>
        ))}
      </Menu>
      {groups.length === 0 && <p className="gh-muted text-center">{t('account.none')}</p>}
      {methods?.length === 0 && <p className="gh-note">{t('error.login-unavailable')}</p>}
      {loginError !== undefined && (
        <p className="text-sm text-danger" role="alert">
          {errorLabel(t, loginError)}
        </p>
      )}
      {reauthenticatedUid && (
        <p className="gh-note" role="status">
          {t('account.reauth.saved', { uid: reauthenticatedUid })}
        </p>
      )}
      <p className="sr-only" role="status">
        {deletedUid && t('account.deleted', { uid: deletedUid })}
      </p>
    </div>
  )
}

export function AccountCard({
  t,
  account,
  call,
  check,
  onCheck,
  reauthMethods,
  returnFocusRef,
  onReauth,
  onSave,
  onDelete,
  focusList,
}: {
  t: Translate
  account: Account
  call: HubCall
  check: CredentialCheck
  onCheck: (check: CredentialCheck) => void
  reauthMethods: readonly CredentialMethod[]
  returnFocusRef?: Ref<HTMLButtonElement> | undefined
  onReauth: (method: CredentialMethod) => void
  onSave: (account: Account) => void
  onDelete: () => void
  focusList: () => void
}) {
  const uidLabel = useId()
  const credentialDescription = useId()
  const confirmLabel = useId()
  const confirmDescription = useId()
  const [draft, setDraft] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<unknown>()
  const [refreshing, setRefreshing] = useState(false)
  const [avatarAttempt, setAvatarAttempt] = useState(0)
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<unknown>()
  const aliasInput = useRef<HTMLInputElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const deleteButton = useRef<HTMLButtonElement>(null)
  const cancelDelete = useRef<HTMLButtonElement>(null)
  const focusEdit = useRef(false)
  const startCheck = useRequest()
  const startWrite = useRequest()
  const editing = draft !== undefined
  const { status: currentStatus, error: credentialError } = check
  const state = refreshing
    ? 'checking'
    : credentialError !== undefined
      ? 'error'
      : (currentStatus?.state ?? 'checking')
  const statusText = t(`account.status.${state}`)
  const credentialMessage = refreshing ? undefined : credentialFailure(t, check)
  const avatar = currentStatus?.avatarUrl
  const canReauth = state !== 'checking' && state !== 'valid' && reauthMethods.length > 0

  useEffect(() => {
    if (editing) {
      aliasInput.current?.focus()
      aliasInput.current?.select()
    } else if (focusEdit.current) {
      focusEdit.current = false
      editButton.current?.focus()
    }
  }, [editing])

  useEffect(() => {
    if (confirming) cancelDelete.current?.focus()
  }, [confirming])

  function closeEditor() {
    focusEdit.current = true
    setSaveError(undefined)
    setDraft(undefined)
  }

  async function save() {
    if (draft === undefined || saving || confirming) return
    const name = draft.trim()
    const alias = name === account.uid ? '' : name
    if (alias === account.alias) {
      closeEditor()
      return
    }
    const signal = startWrite()
    setSaving(true)
    setSaveError(undefined)
    try {
      const edit = { id: account.id, alias }
      const result = await call('save-account', edit, signal).catch((error: unknown) => {
        if (!(error instanceof GachaError) || error.code !== 'invalid-request') throw error
        return call('save-account', { ...edit, player: account.player }, signal)
      })
      if (!signal.aborted) {
        onSave(result)
        closeEditor()
      }
    } catch (error) {
      if (!signal.aborted) setSaveError(error)
    } finally {
      if (!signal.aborted) setSaving(false)
    }
  }

  async function recheck() {
    if (state === 'checking') return
    const signal = startCheck()
    setRefreshing(true)
    try {
      const statuses = await call('account-status', { ids: [account.id] }, signal)
      if (!signal.aborted) {
        onCheck({ status: statuses[account.id] ?? { state: 'error' }, error: undefined })
        setAvatarAttempt((before) => before + 1)
      }
    } catch (error) {
      if (!signal.aborted) onCheck({ status: currentStatus, error })
    } finally {
      if (!signal.aborted) setRefreshing(false)
    }
  }

  async function remove() {
    if (saving || deleting) return
    setDeleting(true)
    setDeleteError(undefined)
    try {
      await call('delete-account', { id: account.id })
      focusList()
      onDelete()
    } catch (error) {
      setDeleteError(error)
    } finally {
      setDeleting(false)
    }
  }

  function closeConfirmation() {
    setConfirming(false)
    deleteButton.current?.focus()
  }

  return (
    <article className="gh-account-card" aria-labelledby={uidLabel}>
      <AccountAvatar
        url={avatar}
        className="gh-account-avatar"
        iconClassName="size-5"
        attempt={avatarAttempt}
      />
      <div className="min-w-0">
        {editing ? (
          <form
            className="gh-account-editor"
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            <input
              ref={aliasInput}
              aria-label={t('account.alias')}
              className="gh-input col-span-full @[350px]:col-span-1"
              value={draft}
              placeholder={account.uid}
              maxLength={profileNameLimit}
              disabled={saving || confirming}
              onChange={(event) => setDraft(event.currentTarget.value)}
            />
            <Button
              variant="primary"
              className="gh-account-save"
              type="submit"
              disabled={saving || confirming}
            >
              {t('account.alias.save')}
            </Button>
            <IconButton
              label={t('cancel')}
              icon={<CloseIcon className="size-3.5" />}
              disabled={saving || confirming}
              onClick={closeEditor}
            />
          </form>
        ) : (
          <div className="gh-account-name">
            <h4 className="truncate" title={accountName(account)}>
              {accountName(account)}
            </h4>
            <IconButton
              ref={editButton}
              label={t('account.alias.edit')}
              icon={<EditIcon className="size-3.5" />}
              disabled={confirming}
              onClick={() => setDraft(accountName(account))}
            />
          </div>
        )}
        <p id={uidLabel} className="text-xs break-all text-soft tabular-nums">
          {t('account.uid', { uid: account.uid })}
        </p>
      </div>
      <div className="gh-account-actions">
        <div className="grid justify-items-end gap-0.5">
          <button
            ref={canReauth ? undefined : returnFocusRef}
            type="button"
            className="gh-account-credential"
            data-state={state}
            aria-label={t('account.status.refresh', { status: statusText })}
            aria-describedby={credentialMessage ? credentialDescription : undefined}
            aria-disabled={state === 'checking'}
            title={credentialMessage ?? t('account.status.refresh', { status: statusText })}
            onClick={() => void recheck()}
          >
            <span role="status">{statusText}</span>
            <FullRefreshIcon className="size-3.5" />
          </button>
          {canReauth && (
            <Menu
              align="end"
              trigger={
                <button
                  ref={returnFocusRef}
                  type="button"
                  className="gh-account-reauth"
                  disabled={confirming}
                >
                  {t('account.reauth')}
                  <ChevronDownIcon className="size-3 shrink-0" />
                </button>
              }
            >
              <MenuLabel>{t('account.reauth.methods')}</MenuLabel>
              {reauthMethods.map((method) => (
                <MenuItem key={method} onSelect={() => onReauth(method)}>
                  {t(loginMethodLabels[method])}
                </MenuItem>
              ))}
            </Menu>
          )}
        </div>
        <IconButton
          ref={deleteButton}
          label={t('account.delete')}
          className="gh-account-delete"
          icon={<TrashIcon className="size-4" />}
          disabled={saving || deleting}
          aria-expanded={confirming}
          onClick={() => {
            if (confirming) closeConfirmation()
            else {
              setDeleteError(undefined)
              setConfirming(true)
            }
          }}
        />
      </div>
      {credentialMessage && (
        <p
          id={credentialDescription}
          className="col-span-full break-words text-sm text-danger"
          role="alert"
        >
          {credentialMessage}
        </p>
      )}
      {saveError !== undefined && (
        <p className="col-span-full text-sm text-danger" role="alert">
          {errorLabel(t, saveError)}
        </p>
      )}
      {confirming && (
        <div
          className="gh-account-confirm"
          role="group"
          aria-labelledby={confirmLabel}
          aria-describedby={confirmDescription}
        >
          <p id={confirmLabel} className="font-semibold text-ink">
            {t('account.delete.confirm')}
          </p>
          <p id={confirmDescription} className="gh-muted">
            {t('account.delete.description', { uid: account.uid })}
          </p>
          <div className="gh-toolbar justify-end">
            <Button ref={cancelDelete} disabled={deleting} onClick={closeConfirmation}>
              {t('cancel')}
            </Button>
            <Button variant="danger" disabled={deleting} onClick={() => void remove()}>
              {deleting ? t('account.delete.working') : t('account.delete')}
            </Button>
          </div>
          {deleteError !== undefined && (
            <p className="text-sm text-danger" role="alert">
              {errorLabel(t, deleteError)}
            </p>
          )}
        </div>
      )}
    </article>
  )
}
