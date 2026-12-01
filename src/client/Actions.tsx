import { useEffect, useId, useRef, useState } from 'react'
import {
  defaultPlayer,
  profileNameLimit,
  type Account,
  type AccountEdit,
  type AccountId,
} from '../archive.js'
import { type HubCall, type HubEndpoints, type MergeResult } from '../bridge.js'
import type { LoginMethod } from '../login.js'
import { games, type Game } from '../preferences.js'
import { AccountLogin, loginMethodLabels } from './AccountLogin.js'
import { useRequest } from './bridge.js'
import {
  accountLabel,
  errorLabel,
  formatCount,
  pageName,
  playerName,
  type Translate,
} from './copy.js'
import { ChevronDownIcon } from './icons.js'
import { Button } from './ui/Button.js'
import { Checkbox } from './ui/Checkbox.js'
import { Menu, MenuItem, MenuLabel } from './ui/Menu.js'
import { Select } from './ui/Select.js'
import { TextField } from './ui/TextField.js'

export function GamePicker({
  t,
  game,
  options = games,
  onChange,
  disabled = false,
}: {
  t: Translate
  game: Game | undefined
  options?: readonly Game[]
  onChange: (game: Game) => void
  disabled?: boolean
}) {
  return (
    <Select
      label={t('games')}
      value={game}
      placeholder={t('chooseGame')}
      options={options.map((option) => ({ value: option, label: pageName(t, option) }))}
      onChange={onChange}
      disabled={disabled}
    />
  )
}

export function TransferPanel({
  t,
  call,
  action,
  initialGame,
  initialAccount,
  player,
  accounts,
  onImported,
  onExported,
}: {
  t: Translate
  call: HubCall
  action: 'import' | 'export'
  initialGame: Game | undefined
  initialAccount: AccountId | undefined
  player: string | undefined
  accounts: readonly Account[]
  onImported: (result: MergeResult) => void
  onExported: (count: number) => void
}) {
  const [game, setGame] = useState(initialGame)

  return (
    <div className="gh-dialog-stack">
      <p className="gh-muted">
        <a className="gh-link" href="https://uigf.org/" target="_blank" rel="noreferrer">
          {t('transfer.format')}
        </a>
      </p>
      {initialGame === undefined && <GamePicker t={t} game={game} onChange={setGame} />}
      {game &&
        (action === 'import' ? (
          <ImportPreview
            key={game}
            t={t}
            call={call}
            game={game}
            player={player}
            onImport={onImported}
          />
        ) : (
          <ExportPreview
            key={game}
            t={t}
            call={call}
            game={game}
            accounts={accounts.filter((account) => account.game === game)}
            initialAccount={initialAccount}
            onExport={onExported}
          />
        ))}
    </div>
  )
}

function toggleSelection<T>(before: ReadonlySet<T>, item: T, checked: boolean): ReadonlySet<T> {
  const next = new Set(before)
  if (checked) next.add(item)
  else next.delete(item)
  return next
}

function ImportPreview({
  t,
  call,
  game,
  player,
  onImport,
}: {
  t: Translate
  call: HubCall
  game: Game
  player: string | undefined
  onImport: (result: MergeResult) => void
}) {
  const id = useId()
  const [preview, setPreview] = useState<
    HubEndpoints['preview-import']['output'] & { contents: string }
  >()
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  const [owners, setOwners] = useState<ReadonlyMap<string, string>>(() => new Map())
  const [busy, setBusy] = useState<'preview' | 'import'>()
  const [error, setError] = useState('')
  const startRequest = useRequest()

  async function openFile(file: File) {
    const signal = startRequest()
    setPreview(undefined)
    setError('')
    setBusy('preview')
    try {
      const contents = await file.text()
      signal.throwIfAborted()
      const result = await call('preview-import', { game, contents }, signal)
      if (signal.aborted) return
      setPreview({ ...result, contents })
      setSelected(new Set(result.rows.filter(({ canImport }) => canImport).map(({ uid }) => uid)))
      setOwners(new Map())
    } catch (error) {
      if (!signal.aborted) setError(errorLabel(t, error))
    } finally {
      if (!signal.aborted) setBusy(undefined)
    }
  }

  async function confirm() {
    if (!preview || !selected.size || busy) return
    const signal = startRequest()
    const selection = preview.rows
      .filter(({ uid }) => selected.has(uid))
      .map(({ uid, account }) => ({
        uid,
        player: account?.player ?? owners.get(uid) ?? player ?? defaultPlayer,
      }))
    setError('')
    setBusy('import')
    try {
      const result = await call('import', { game, contents: preview.contents, selection }, signal)
      if (!signal.aborted) onImport(result)
    } catch (error) {
      if (!signal.aborted) setError(errorLabel(t, error))
    } finally {
      if (!signal.aborted) setBusy(undefined)
    }
  }

  return (
    <>
      <label className="gh-field">
        <span className="gh-label">{t('import.file')}</span>
        <input
          className="gh-input py-1"
          type="file"
          accept=".json,application/json"
          disabled={busy !== undefined}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            if (file) void openFile(file)
          }}
        />
      </label>
      {busy === 'preview' && (
        <p className="gh-muted" role="status">
          {t('import.reading')}
        </p>
      )}
      {preview?.otherGame && (
        <p className="gh-note">
          {t('import.otherGame', {
            game: pageName(t, game === 'genshin' ? 'star-rail' : 'genshin'),
          })}
        </p>
      )}
      {preview && preview.rows.length > 0 && (
        <fieldset className="gh-transfer-list" disabled={busy !== undefined}>
          <legend className="sr-only">{t('account')}</legend>
          {preview.rows.map(({ uid, account, added, duplicates, invalid, canImport }) => (
            <div key={uid} className="grid gap-1.5 rounded-md border border-line p-2.5">
              <label className="flex cursor-pointer items-start gap-2.5">
                <Checkbox
                  className="mt-0.5"
                  checked={selected.has(uid)}
                  disabled={!canImport || busy !== undefined}
                  aria-describedby={`${id}-${uid}`}
                  onChange={(checked) =>
                    setSelected((before) => toggleSelection(before, uid, checked))
                  }
                />
                <span className="grid min-w-0 gap-0.5">
                  <strong className="text-sm font-semibold break-words">
                    {account ? accountLabel(t, account) : t('account.uid', { uid })}
                  </strong>
                  <span id={`${id}-${uid}`} className="text-xs text-soft">
                    {t('import.row', { added, duplicates, invalid })}
                  </span>
                </span>
              </label>
              {account ? (
                <p className="pl-[26px] text-xs text-soft">
                  {t('account.owner', { player: playerName(t, account.player) })}
                </p>
              ) : (
                canImport && (
                  <TextField
                    className="pl-[26px]"
                    label={t('import.newOwner')}
                    value={owners.get(uid) ?? player ?? defaultPlayer}
                    placeholder={playerName(t, defaultPlayer)}
                    maxLength={profileNameLimit}
                    disabled={!selected.has(uid) || busy !== undefined}
                    onChange={(owner) => setOwners((before) => new Map(before).set(uid, owner))}
                  />
                )
              )}
            </div>
          ))}
          <Button
            variant="primary"
            className="justify-self-start"
            disabled={selected.size === 0 || busy !== undefined}
            onClick={() => void confirm()}
          >
            {busy === 'import' ? t('import.saving') : t('import.apply')}
          </Button>
        </fieldset>
      )}
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

function ExportPreview({
  t,
  call,
  game,
  accounts,
  initialAccount,
  onExport,
}: {
  t: Translate
  call: HubCall
  game: Game
  accounts: readonly Account[]
  initialAccount: AccountId | undefined
  onExport: (count: number) => void
}) {
  const [selected, setSelected] = useState<ReadonlySet<AccountId>>(
    () => new Set(initialAccount === undefined ? accounts.map(({ id }) => id) : [initialAccount]),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const startRequest = useRequest()
  const chosen = accounts.filter(({ id }) => selected.has(id))

  async function confirm() {
    const signal = startRequest()
    setBusy(true)
    setError('')
    try {
      const contents = await call('export', { game, ids: chosen.map(({ id }) => id) }, signal)
      if (signal.aborted) return
      const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `gacha-hub-${game}-uigf.json`
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      onExport(chosen.reduce((total, account) => total + account.records.length, 0))
    } catch (error) {
      if (!signal.aborted) setError(errorLabel(t, error))
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  if (!accounts.length) return <p>{t('export.none')}</p>
  return (
    <fieldset className="gh-transfer-list" disabled={busy}>
      <legend className="sr-only">{t('account')}</legend>
      <p className="gh-muted">{t('export.scope')}</p>
      {accounts.map((account) => (
        <label
          key={account.id}
          className="gh-choice cursor-pointer"
          data-state={selected.has(account.id) ? 'on' : 'off'}
        >
          <Checkbox
            className="mt-0.5"
            checked={selected.has(account.id)}
            disabled={busy}
            onChange={(checked) =>
              setSelected((before) => toggleSelection(before, account.id, checked))
            }
          />
          <span className="gh-choice-text">
            <strong className="text-sm font-semibold">{accountLabel(t, account)}</strong>
            <span className="text-xs text-soft">
              {t('drawCount', { count: formatCount(account.records.length) })} ·{' '}
              {playerName(t, account.player)}
            </span>
          </span>
        </label>
      ))}
      <Button
        variant="primary"
        className="justify-self-start"
        disabled={chosen.length === 0 || busy}
        onClick={() => void confirm()}
      >
        {busy ? t('export.preparing') : t('export.apply')}
      </Button>
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  )
}

export function AccountManager({
  t,
  call,
  game,
  accounts,
  initialPlayer,
  onAdded,
  onSave,
}: {
  t: Translate
  call: HubCall
  game: Game | undefined
  accounts: readonly Account[]
  initialPlayer: string | undefined
  onAdded: (account: Account) => void
  onSave: (account: Account) => void
}) {
  const [method, setMethod] = useState<LoginMethod>()
  const [methods, setMethods] = useState<readonly LoginMethod[]>()
  const [error, setError] = useState<unknown>()
  const addButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    void call('login-methods', null, controller.signal).then(
      (available) => {
        if (controller.signal.aborted) return
        setMethods(available)
        setError(undefined)
      },
      (cause: unknown) => {
        if (!controller.signal.aborted) setError(cause)
      },
    )
    return () => controller.abort()
  }, [call])

  useEffect(() => {
    if (method === undefined && returnFocus.current) {
      addButton.current?.focus()
      returnFocus.current = false
    }
  }, [method])

  if (method !== undefined) {
    return (
      <AccountLogin
        t={t}
        call={call}
        game={game}
        method={method}
        initialPlayer={initialPlayer}
        onAdded={onAdded}
        onBack={() => {
          returnFocus.current = true
          setMethod(undefined)
        }}
      />
    )
  }

  const groups = (game === undefined ? games : [game])
    .map((game) => ({ game, accounts: accounts.filter((account) => account.game === game) }))
    .filter(({ accounts }) => accounts.length > 0)

  return (
    <div className="gh-account-list">
      <div className="gh-account-toolbar">
        <Menu
          align="end"
          trigger={
            <Button ref={addButton} className="justify-self-end" variant="primary">
              {t('account.add')}
              <ChevronDownIcon className="size-3 shrink-0" />
            </Button>
          }
        >
          <MenuLabel>{t('account.add.methods')}</MenuLabel>
          {methods?.includes('shared') && (
            <MenuItem onSelect={() => setMethod('shared')}>{t(loginMethodLabels.shared)}</MenuItem>
          )}
          {(['cookie', 'qr', 'sms'] as const).map((choice) => (
            <MenuItem
              key={choice}
              disabled={!methods?.includes(choice)}
              onSelect={() => setMethod(choice)}
            >
              {t(loginMethodLabels[choice])}
            </MenuItem>
          ))}
        </Menu>
        {methods?.length === 0 && <p className="gh-note">{t('error.login-unavailable')}</p>}
        {error !== undefined && (
          <p className="text-sm text-danger" role="alert">
            {errorLabel(t, error)}
          </p>
        )}
      </div>
      {groups.length === 0 && <p className="gh-muted py-6 text-center">{t('account.none')}</p>}
      {groups.map(({ game, accounts }) => (
        <section key={game} className="gh-account-group" data-game={game}>
          <h3 className="gh-account-game">
            <span className="gh-dot" aria-hidden="true" />
            {pageName(t, game)}
          </h3>
          <div className="gh-account-rows">
            {accounts.map((account) => (
              <AccountForm key={account.id} t={t} account={account} call={call} onSave={onSave} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function AccountForm({
  t,
  account,
  call,
  onSave,
}: {
  t: Translate
  account: Account
  call: HubCall
  onSave: (account: Account) => void
}) {
  const uidLabel = useId()
  const [alias, setAlias] = useState(account.alias)
  const [player, setPlayer] = useState(account.player)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ text: string; error?: boolean }>()
  const startRequest = useRequest()
  const edit: AccountEdit = { id: account.id, alias: alias.trim(), player: player.trim() }
  const changed = edit.alias !== account.alias || edit.player !== account.player

  async function save() {
    if (busy || !changed) return
    const signal = startRequest()
    setBusy(true)
    setStatus(undefined)
    try {
      const result = await call('save-account', edit, signal)
      if (!signal.aborted) {
        setStatus({ text: t('account.saved') })
        onSave(result)
      }
    } catch (error) {
      if (!signal.aborted) setStatus({ text: errorLabel(t, error), error: true })
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  return (
    <form
      className="gh-account-form"
      aria-labelledby={uidLabel}
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <h4 id={uidLabel} className="text-base font-semibold text-ink tabular-nums">
        {t('account.uid', { uid: account.uid })}
      </h4>
      <div className="gh-account-fields">
        <TextField
          label={t('account.aliasHint')}
          value={alias}
          maxLength={profileNameLimit}
          placeholder={account.uid}
          disabled={busy}
          onChange={setAlias}
        />
        <TextField
          label={t('player')}
          value={player}
          maxLength={profileNameLimit}
          placeholder={playerName(t, defaultPlayer)}
          disabled={busy}
          onChange={setPlayer}
        />
        <Button className="gh-account-save" type="submit" disabled={!changed || busy}>
          {t('account.save')}
        </Button>
      </div>
      {status && (
        <p role="status" className={status.error ? 'text-sm text-danger' : 'gh-muted'}>
          {status.text}
        </p>
      )}
    </form>
  )
}
