import { useState } from 'react'
import { games, type Game } from '../preferences.js'
import { accountLabel, formatCount, pageName, type Translate } from './copy.js'
import { getDraws, getImportPreview, players, type DemoAccount, type Player } from './demo.js'

type AccountId = DemoAccount['id']
type Transfer = 'import' | 'export'

export function TransferPreview({
  t,
  action,
  chooseGame,
  initialGame,
  initialAccount,
  accounts,
  imported,
  onConfirm,
}: {
  t: Translate
  action: Transfer
  chooseGame: boolean
  initialGame: Game | ''
  initialAccount: AccountId | undefined
  accounts: readonly DemoAccount[]
  imported: ReadonlySet<AccountId>
  onConfirm: (ids: readonly AccountId[], count: number) => void
}) {
  const [game, setGame] = useState(initialGame)
  const options = game === '' ? [] : accounts.filter((account) => account.game === game)
  const rows =
    action === 'import'
      ? (game === '' ? [] : getImportPreview(game, options, imported)).map(
          ({ account, added, duplicates }) => ({
            account,
            count: added,
            detail: t('import.row', { added, duplicates }),
          }),
        )
      : options.map((account) => {
          const count = getDraws([account], imported).length
          return { account, count, detail: t('drawCount', { count: formatCount(count) }) }
        })

  return (
    <>
      <p className="gh-muted">{t(action === 'import' ? 'import.source' : 'export.scope')}</p>
      {chooseGame && (
        <label className="gh-field">
          <span>{t('games')}</span>
          <select
            value={game}
            onChange={(event) => setGame(event.currentTarget.value as Game | '')}
          >
            <option value="" disabled>
              {t('chooseGame')}
            </option>
            {games.map((option) => (
              <option key={option} value={option}>
                {pageName(t, option)}
              </option>
            ))}
          </select>
        </label>
      )}
      {game !== '' && (
        <>
          {action === 'import' && (
            <p className="gh-muted gh-note">
              {t('import.otherGame', {
                game: pageName(t, game === 'genshin' ? 'star-rail' : 'genshin'),
              })}
            </p>
          )}
          {rows.length > 0 ? (
            <TransferAccounts
              key={game}
              t={t}
              action={action}
              rows={rows}
              initialAccount={
                action === 'export' && game === initialGame ? initialAccount : undefined
              }
              onConfirm={onConfirm}
            />
          ) : (
            <p>{t(`${action}.none`)}</p>
          )}
        </>
      )}
    </>
  )
}

function TransferAccounts({
  t,
  action,
  rows,
  initialAccount,
  onConfirm,
}: {
  t: Translate
  action: Transfer
  rows: readonly { account: DemoAccount; count: number; detail: string }[]
  initialAccount: AccountId | undefined
  onConfirm: (ids: readonly AccountId[], count: number) => void
}) {
  const [selected, setSelected] = useState<readonly AccountId[]>(() =>
    initialAccount === undefined ? rows.map(({ account }) => account.id) : [initialAccount],
  )
  const count = rows.reduce(
    (total, row) => (selected.includes(row.account.id) ? total + row.count : total),
    0,
  )

  return (
    <fieldset className="gh-choice-list">
      <legend className="gh-visually-hidden">{t('account')}</legend>
      {rows.map(({ account, detail }) => (
        <label key={account.id}>
          <input
            type="checkbox"
            checked={selected.includes(account.id)}
            onChange={(event) => {
              const checked = event.currentTarget.checked
              setSelected((before) =>
                checked ? [...before, account.id] : before.filter((id) => id !== account.id),
              )
            }}
          />
          <span>
            {accountLabel(t, account)} <small>{detail}</small>
          </span>
        </label>
      ))}
      <button
        type="button"
        className="gh-primary"
        disabled={selected.length === 0}
        onClick={() => onConfirm(selected, count)}
      >
        {t(`${action}.apply`)}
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
  const changed = alias.trim() !== (account.alias ?? '') || player !== account.player

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        onSave({ ...account, alias: alias.trim(), player })
      }}
    >
      <fieldset className="gh-account-form">
        <legend>{t('account.uid', { tail: account.uidTail })}</legend>
        <label className="gh-field">
          <span>{t('account.alias')}</span>
          <input
            value={alias}
            maxLength={32}
            placeholder={t(`account.${account.defaultAlias}`)}
            onChange={(event) => setAlias(event.currentTarget.value)}
          />
        </label>
        <label className="gh-field">
          <span>{t('player')}</span>
          <select
            value={player}
            onChange={(event) => setPlayer(event.currentTarget.value as Player)}
          >
            {players.map((option) => (
              <option key={option} value={option}>
                {t(`player.${option}`)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={!changed}>
          {t('account.save')}
        </button>
      </fieldset>
    </form>
  )
}
