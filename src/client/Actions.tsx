import { useId, useState } from 'react'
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
import { Button } from './ui/Button.js'
import { cn } from './ui/class-names.js'
import { Checkbox } from './ui/Checkbox.js'
import { Select } from './ui/Select.js'
import { TextField } from './ui/TextField.js'

type Transfer = 'import' | 'export'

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
    <Select
      label={t('games')}
      value={game}
      placeholder={t('chooseGame')}
      options={options.map((option) => ({ value: option, label: pageName(t, option) }))}
      onChange={onChange}
    />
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
    <div className="gh-dialog-stack">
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
    </div>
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
      <p className="gh-note">
        {t('import.otherGame', { game: pageName(t, game === 'genshin' ? 'star-rail' : 'genshin') })}
      </p>
      <fieldset className="gh-transfer-list">
        <legend className="sr-only">{t('account')}</legend>
        {rows.map(({ uid, account, added, duplicates, invalid }) => (
          <div
            key={uid}
            className={cn(
              'grid gap-1.5 rounded-md border p-2.5 transition-colors',
              selection.has(uid) ? 'border-accent/40 bg-accent/5' : 'border-line bg-surface',
            )}
          >
            <label className="flex cursor-pointer items-start gap-2.5">
              <Checkbox
                className="mt-0.5"
                checked={selection.has(uid)}
                aria-describedby={`${id}-${uid}`}
                onChange={(checked) => {
                  setSelection((before) => toggleSelection(before, uid, checked))
                }}
              />
              <span className="grid min-w-0 gap-0.5">
                <strong className="text-sm font-semibold break-words">
                  {t('account.uid', { uid })}
                  {account &&
                    (account.alias || account.defaultAlias) &&
                    ` · ${accountName(t, account)}`}
                </strong>
                <span id={`${id}-${uid}`} className="text-xs text-soft">
                  {t('import.row', { added, duplicates, invalid })}
                </span>
              </span>
            </label>
            {account ? (
              <p className="pl-[26px] text-xs text-soft">
                {t('account.owner', { player: t(`player.${account.player}`) })}
              </p>
            ) : (
              <Select
                className="pl-[26px]"
                label={t('import.newOwner')}
                value={owners.get(uid) ?? player}
                disabled={!selection.has(uid)}
                options={players.map((owner) => ({
                  value: owner,
                  label: t(`player.${owner}`),
                }))}
                onChange={(owner) => {
                  setOwners((before) => new Map(before).set(uid, owner))
                }}
              />
            )}
          </div>
        ))}
        <Button
          variant="primary"
          className="justify-self-start"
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
        </Button>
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
      <legend className="sr-only">{t('account')}</legend>
      {accounts.map((account) => (
        <label
          key={account.id}
          className="gh-choice cursor-pointer"
          data-state={selected.has(account.id) ? 'on' : 'off'}
        >
          <Checkbox
            className="mt-0.5"
            checked={selected.has(account.id)}
            onChange={(checked) => {
              setSelected((before) => toggleSelection(before, account.id, checked))
            }}
          />
          <span className="gh-choice-text">
            <strong className="text-sm font-semibold">{accountLabel(t, account)}</strong>
            <span className="text-xs text-soft">
              {t('drawCount', { count: formatCount(history.get(account.id)?.length ?? 0) })} ·{' '}
              {t(`player.${account.player}`)}
            </span>
          </span>
        </label>
      ))}
      <Button
        variant="primary"
        className="justify-self-start"
        disabled={chosen.length === 0}
        onClick={() => onConfirm(count)}
      >
        {t('export.apply')}
      </Button>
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
          <section key={game} className="grid gap-1.5" data-game={game}>
            <h3 className="text-sm font-semibold text-soft">{pageName(t, game)}</h3>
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
      className="gh-account-form"
      onSubmit={(event) => {
        event.preventDefault()
        commit()
      }}
    >
      <p className="w-full text-xs font-medium text-soft">
        {t('account.uid', { uid: account.uid })}
      </p>
      <TextField
        className="min-w-[8rem] flex-1"
        label={t('account.aliasHint')}
        value={alias}
        maxLength={32}
        placeholder={account.defaultAlias ? t(`account.${account.defaultAlias}`) : account.uid}
        onChange={setAlias}
        onBlur={() => commit()}
      />
      <Select
        className="min-w-[7rem] flex-1"
        label={t('player')}
        value={player}
        options={players.map((owner) => ({ value: owner, label: t(`player.${owner}`) }))}
        onChange={(next) => {
          setPlayer(next)
          commit(alias, next)
        }}
      />
    </form>
  )
}
