import { Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { games, type Game } from '../preferences.js'
import { accountLabel, accountName, formatCount, pageName, type Translate } from './copy.js'
import {
  getImportPreview,
  players,
  type AccountId,
  type DemoAccount,
  type DemoArchive,
  type ImportSelection,
  type Player,
} from './demo.js'

type Transfer = 'import' | 'export'

const dialogControls =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]'

/**
 * A host modal that carries one header action panel. The section keeps the
 * panel's theme aliases and layout inside the body-portaled dialog; the host
 * masks the page, traps focus and returns focus to the tool button that opened
 * it. Without `onEscape`, Escape runs the dialog's close command.
 */
export function ActionDialog({
  title,
  closeLabel,
  onClose,
  onEscape,
  focusOn,
  children,
}: {
  title: string
  closeLabel: string
  onClose: () => void
  onEscape?: (() => void) | undefined
  focusOn?: string | undefined
  children: ReactNode
}) {
  const content = useRef<HTMLElement>(null)
  const previousFocus = useRef(focusOn)

  useEffect(() => {
    if (previousFocus.current === focusOn) return
    previousFocus.current = focusOn
    const body = content.current
    if (!body) return
    const target = body.querySelector<HTMLElement>(dialogControls) ?? body
    target.focus()
  }, [focusOn])

  return (
    <Modal
      open
      onClose={onClose}
      onKeyDownCapture={(event) => {
        if (onEscape === undefined || event.key !== 'Escape' || event.shiftKey) return
        event.preventDefault()
        event.stopPropagation()
        onEscape()
      }}
      title={title}
      closeLabel={closeLabel}
      className="gh-dialog-card"
      contentClassName="gh-dialog-content"
    >
      <section ref={content} className="gacha-hub gh-dialog" tabIndex={-1} data-modal-autofocus>
        {children}
      </section>
    </Modal>
  )
}

export function PlayerOptions({ t }: { t: Translate }) {
  return players.map((player) => (
    <option key={player} value={player}>
      {t(`player.${player}`)}
    </option>
  ))
}

export function GamePicker({
  t,
  game,
  options = games,
  onChange,
}: {
  t: Translate
  game: Game | undefined
  options?: readonly Game[]
  onChange: (game: Game) => void
}) {
  return (
    <label className="gh-field">
      <span>{t('games')}</span>
      <select
        value={game ?? ''}
        onChange={(event) => {
          const value = options.find((option) => option === event.currentTarget.value)
          if (value) onChange(value)
        }}
      >
        <option value="" disabled>
          {t('chooseGame')}
        </option>
        {options.map((option) => (
          <option key={option} value={option}>
            {pageName(t, option)}
          </option>
        ))}
      </select>
    </label>
  )
}

export function TransferPreview({
  t,
  action,
  initialGame,
  suggestedGame,
  initialAccount,
  player,
  archive,
  onImport,
  onExport,
}: {
  t: Translate
  action: Transfer
  initialGame: Game | undefined
  suggestedGame: Game | undefined
  initialAccount: AccountId | undefined
  player: Player | undefined
  archive: DemoArchive
  onImport: (game: Game, selection: readonly ImportSelection[]) => void
  onExport: (count: number) => void
}) {
  const [game, setGame] = useState<Game | undefined>(initialGame ?? suggestedGame)

  return (
    <>
      <p className="gh-muted">{t(action === 'import' ? 'import.source' : 'export.scope')}</p>
      {initialGame === undefined && <GamePicker t={t} game={game} onChange={setGame} />}
      {game &&
        (action === 'import' ? (
          <ImportPreview
            key={game}
            t={t}
            game={game}
            player={player ?? 'me'}
            archive={archive}
            onConfirm={(selection) => onImport(game, selection)}
          />
        ) : (
          <ExportPreview
            key={game}
            t={t}
            accounts={archive.accounts.filter(
              (account) => account.game === game && (!player || player === account.player),
            )}
            history={archive.history}
            initialAccount={initialAccount}
            onConfirm={onExport}
          />
        ))}
    </>
  )
}

function ImportPreview({
  t,
  game,
  player,
  archive,
  onConfirm,
}: {
  t: Translate
  game: Game
  player: Player
  archive: DemoArchive
  onConfirm: (selection: readonly ImportSelection[]) => void
}) {
  const id = useId()
  const rows = getImportPreview(game, archive)
  const [selection, setSelection] = useState<ReadonlySet<string>>(
    () => new Set(rows.map(({ uid }) => uid)),
  )
  const [owners, setOwners] = useState<ReadonlyMap<string, Player>>(() => new Map())

  return (
    <>
      <p className="gh-muted gh-note">
        {t('import.otherGame', { game: pageName(t, game === 'genshin' ? 'star-rail' : 'genshin') })}
      </p>
      <fieldset className="gh-transfer-list">
        <legend className="gh-visually-hidden">{t('account')}</legend>
        {rows.map(({ uid, account, added, duplicates, invalid }) => (
          <div key={uid} className="gh-transfer-row">
            <label className="gh-check-choice">
              <input
                type="checkbox"
                checked={selection.has(uid)}
                aria-describedby={`${id}-${uid}`}
                onChange={(event) => {
                  const checked = event.currentTarget.checked
                  setSelection((before) => toggleSelection(before, uid, checked))
                }}
              />
              <strong>
                {t('account.uid', { uid })}
                {account &&
                  (account.alias || account.defaultAlias) &&
                  ` · ${accountName(t, account)}`}
              </strong>
            </label>
            <p id={`${id}-${uid}`} className="gh-muted">
              {t('import.row', { added, duplicates, invalid })}
            </p>
            {account ? (
              <p className="gh-muted">
                {t('account.owner', { player: t(`player.${account.player}`) })}
              </p>
            ) : (
              <label className="gh-field">
                <span>{t('import.newOwner')}</span>
                <select
                  value={owners.get(uid) ?? player}
                  disabled={!selection.has(uid)}
                  onChange={(event) => {
                    const owner = event.currentTarget.value as Player
                    setOwners((before) => new Map(before).set(uid, owner))
                  }}
                >
                  <PlayerOptions t={t} />
                </select>
              </label>
            )}
          </div>
        ))}
        <button
          type="button"
          className="gh-primary"
          disabled={selection.size === 0}
          onClick={() =>
            onConfirm(
              rows
                .filter(({ uid }) => selection.has(uid))
                .map(({ uid, account }) => ({
                  uid,
                  player: account?.player ?? owners.get(uid) ?? player,
                })),
            )
          }
        >
          {t('import.apply')}
        </button>
      </fieldset>
    </>
  )
}

function toggleSelection<T>(before: ReadonlySet<T>, item: T, checked: boolean): ReadonlySet<T> {
  const next = new Set(before)
  if (checked) next.add(item)
  else next.delete(item)
  return next
}

function ExportPreview({
  t,
  accounts,
  history,
  initialAccount,
  onConfirm,
}: {
  t: Translate
  accounts: readonly DemoAccount[]
  history: DemoArchive['history']
  initialAccount: AccountId | undefined
  onConfirm: (count: number) => void
}) {
  const [selected, setSelected] = useState<ReadonlySet<AccountId>>(
    () => new Set(initialAccount === undefined ? accounts.map(({ id }) => id) : [initialAccount]),
  )
  const chosen = accounts.filter(({ id }) => selected.has(id))
  const count = chosen.reduce((total, { id }) => total + (history.get(id)?.length ?? 0), 0)
  if (accounts.length === 0) return <p>{t('export.none')}</p>

  return (
    <fieldset className="gh-transfer-list">
      <legend className="gh-visually-hidden">{t('account')}</legend>
      {accounts.map((account) => (
        <label className="gh-transfer-row gh-check-choice" key={account.id}>
          <input
            type="checkbox"
            checked={selected.has(account.id)}
            onChange={(event) => {
              const checked = event.currentTarget.checked
              setSelected((before) => toggleSelection(before, account.id, checked))
            }}
          />
          <span>
            <strong>{accountLabel(t, account)}</strong>
            <small className="gh-muted">
              {t('drawCount', { count: formatCount(history.get(account.id)?.length ?? 0) })} ·{' '}
              {t(`player.${account.player}`)}
            </small>
          </span>
        </label>
      ))}
      <button
        type="button"
        className="gh-primary"
        disabled={chosen.length === 0}
        onClick={() => onConfirm(count)}
      >
        {t('export.apply')}
      </button>
    </fieldset>
  )
}

export function AccountManager({
  t,
  accounts,
  onSave,
}: {
  t: Translate
  accounts: readonly DemoAccount[]
  onSave: (account: DemoAccount) => void
}) {
  if (accounts.length === 0) return <p>{t('account.none')}</p>

  return (
    <div className="gh-account-list">
      <p className="gh-muted">{t('account.autoSave')}</p>
      {games.map((game) => {
        const group = accounts.filter((account) => account.game === game)
        if (!group.length) return null
        return (
          <section key={game}>
            <h3>{pageName(t, game)}</h3>
            {group.map((account) => (
              <AccountForm key={account.id} t={t} account={account} onSave={onSave} />
            ))}
          </section>
        )
      })}
    </div>
  )
}

function AccountForm({
  t,
  account,
  onSave,
}: {
  t: Translate
  account: DemoAccount
  onSave: (account: DemoAccount) => void
}) {
  const [alias, setAlias] = useState(account.alias ?? '')
  const [player, setPlayer] = useState(account.player)

  function commit(nextAlias = alias, nextPlayer = player) {
    const trimmed = nextAlias.trim()
    if (trimmed === (account.alias ?? '') && nextPlayer === account.player) return
    onSave({ ...account, alias: trimmed, player: nextPlayer })
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        commit()
      }}
    >
      <fieldset className="gh-account-form">
        <legend>{t('account.uid', { uid: account.uid })}</legend>
        <label className="gh-field">
          <span>{t('account.aliasHint')}</span>
          <input
            value={alias}
            maxLength={32}
            placeholder={account.defaultAlias ? t(`account.${account.defaultAlias}`) : account.uid}
            onChange={(event) => setAlias(event.currentTarget.value)}
            onBlur={() => commit()}
          />
        </label>
        <label className="gh-field">
          <span>{t('player')}</span>
          <select
            value={player}
            onChange={(event) => {
              const next = event.currentTarget.value as Player
              setPlayer(next)
              commit(alias, next)
            }}
          >
            <PlayerOptions t={t} />
          </select>
        </label>
      </fieldset>
    </form>
  )
}
