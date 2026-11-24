import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import {
  defaultHistoryLimit,
  defaultPage,
  games,
  pages,
  type Game,
  type Page,
} from '../preferences.js'
import { AccountManager, TransferPreview } from './Actions.js'
import { accountLabel, formatCount, pageName, type Label, type Translate } from './copy.js'
import { GameDetails, Overview } from './Dashboard.js'
import { demoAccounts, getDraws, players, type DemoAccount, type Player } from './demo.js'
import css from './panel.css'

type AccountId = DemoAccount['id']
const actionLabels = { import: 'import', export: 'export', accounts: 'account.manage' } as const
type Action = keyof typeof actionLabels
const actions: readonly Action[] = ['import', 'export', 'accounts']

const noSubscription = () => () => {}
const noSnapshot = () => undefined

interface ConfigRef<T> {
  getSnapshot: () => T | undefined
  subscribe: (listener: () => void) => () => void
}

export interface PanelConfig {
  defaultPage?: ConfigRef<Page>
  historyLimit?: ConfigRef<number>
}

function usePreference<T>(source: ConfigRef<T> | undefined, fallback: T): T {
  return (
    useSyncExternalStore(source?.subscribe ?? noSubscription, source?.getSnapshot ?? noSnapshot) ??
    fallback
  )
}

export function Panel({ t, config }: { t: Translate; config: PanelConfig | undefined }) {
  const configPage = usePreference<Page>(config?.defaultPage, defaultPage)
  const historyLimit = usePreference(config?.historyLimit, defaultHistoryLimit)
  const [selectedPage, setSelectedPage] = useState<Page>()
  const [player, setPlayer] = useState<Player>('a')
  const [selectedGames, setSelectedGames] = useState<readonly Game[]>(games)
  const [selectedAccount, setSelectedAccount] = useState<AccountId>()
  const [accounts, setAccounts] = useState(demoAccounts)
  const [imported, setImported] = useState<ReadonlySet<AccountId>>(() => new Set())
  const [action, setAction] = useState<Action | null>(null)
  const [notice, setNotice] = useState<{ key: Label; count?: string } | null>(null)
  const actionId = useId()
  const actionHeading = useRef<HTMLHeadingElement>(null)
  const actionButtons = useRef<Partial<Record<Action, HTMLButtonElement | null>>>({})

  useEffect(() => {
    if (action) actionHeading.current?.focus()
  }, [action])

  const page = selectedPage ?? configPage
  const playerAccounts = accounts.filter((account) => account.player === player)
  const gameAccounts = playerAccounts.filter((account) => account.game === page)
  const currentAccount = gameAccounts.find(({ id }) => id === selectedAccount)
  const scopedGames = games.filter((game) => selectedGames.includes(game))
  const visible =
    page === 'overview'
      ? playerAccounts.filter((account) => scopedGames.includes(account.game))
      : currentAccount
        ? [currentAccount]
        : gameAccounts
  const draws = getDraws(visible, imported)
  const filtered = page === 'overview' && scopedGames.length !== games.length
  const transferGame =
    page === 'overview' ? (scopedGames.length === 1 ? (scopedGames[0] ?? '') : '') : page

  function goTo(next: Page) {
    setSelectedPage(next)
    setSelectedAccount(undefined)
    setAction(null)
    setNotice(null)
  }

  function closeAction() {
    if (action) actionButtons.current[action]?.focus()
    setAction(null)
  }

  return (
    <section className="gacha-hub" aria-label={t('panelTitle')}>
      <style>{css}</style>
      <div className="gh-layout">
        <nav className="gh-nav" aria-label={t('nav')}>
          {pages.map((option) => (
            <button
              type="button"
              key={option}
              aria-current={page === option ? 'page' : undefined}
              onClick={() => goTo(option)}
            >
              <span aria-hidden="true" data-game={option} />
              {pageName(t, option)}
            </button>
          ))}
        </nav>
        <div className="gh-page">
          <header className="gh-header">
            <label className="gh-field gh-page-picker">
              <span>{t('nav')}</span>
              <select value={page} onChange={(event) => goTo(event.currentTarget.value as Page)}>
                {pages.map((option) => (
                  <option key={option} value={option}>
                    {pageName(t, option)}
                  </option>
                ))}
              </select>
            </label>
            <div className="gh-heading">
              <div>
                <div className="gh-header-meta">
                  <span>{t('sample')}</span>
                  <span>{t('range')}</span>
                </div>
                <h1>{page === 'overview' ? t('overviewTitle') : pageName(t, page)}</h1>
              </div>
              <div className="gh-toolbar">
                {actions.map((item) => (
                  <button
                    type="button"
                    key={item}
                    className={item === 'import' ? 'gh-primary' : undefined}
                    aria-expanded={action === item}
                    aria-controls={action === item ? actionId : undefined}
                    ref={(button) => {
                      actionButtons.current[item] = button
                    }}
                    onClick={() => {
                      setNotice(null)
                      setAction(action === item ? null : item)
                    }}
                  >
                    {t(actionLabels[item])}
                  </button>
                ))}
              </div>
            </div>
          </header>

          {action && (
            <section
              className="gh-card gh-action"
              id={actionId}
              aria-labelledby={`${actionId}-title`}
            >
              <div className="gh-action-heading">
                <h2 id={`${actionId}-title`} ref={actionHeading} tabIndex={-1}>
                  {t(action === 'accounts' ? 'account.manage' : `${action}.preview`)}
                </h2>
                <button type="button" onClick={closeAction}>
                  {t('cancel')}
                </button>
              </div>
              {action === 'accounts' ? (
                <AccountManager
                  t={t}
                  accounts={playerAccounts}
                  onSave={(account) => {
                    setAccounts((before) =>
                      before.map((candidate) =>
                        candidate.id === account.id ? account : candidate,
                      ),
                    )
                    setNotice({ key: 'account.saved' })
                  }}
                />
              ) : (
                <TransferPreview
                  key={`${action}:${page}`}
                  t={t}
                  action={action}
                  chooseGame={page === 'overview'}
                  initialGame={transferGame}
                  initialAccount={currentAccount?.id}
                  accounts={playerAccounts}
                  imported={imported}
                  onConfirm={(ids, count) => {
                    if (action === 'import') setImported((before) => new Set([...before, ...ids]))
                    setNotice({ key: `${action}.done`, count: formatCount(count) })
                    closeAction()
                  }}
                />
              )}
            </section>
          )}
          <div className="gh-status" role="status">
            {notice &&
              t(notice.key, notice.count === undefined ? undefined : { count: notice.count })}
          </div>

          <div className="gh-filters">
            <label className="gh-field">
              <span>{t('player')}</span>
              <select
                value={player}
                onChange={(event) => {
                  setPlayer(event.currentTarget.value as Player)
                  setSelectedAccount(undefined)
                  setAction(null)
                  setNotice(null)
                }}
              >
                {players.map((option) => (
                  <option key={option} value={option}>
                    {t(`player.${option}`)}
                  </option>
                ))}
              </select>
            </label>
            {page === 'overview' ? (
              <fieldset className="gh-game-filter">
                <legend>{t('games')}</legend>
                {games.map((game) => (
                  <label key={game} data-game={game}>
                    <input
                      type="checkbox"
                      checked={selectedGames.includes(game)}
                      onChange={(event) => {
                        const checked = event.currentTarget.checked
                        setSelectedGames((before) =>
                          checked ? [...before, game] : before.filter((entry) => entry !== game),
                        )
                        setAction(null)
                      }}
                    />
                    {pageName(t, game)}
                  </label>
                ))}
              </fieldset>
            ) : (
              <label className="gh-field">
                <span>{t('account')}</span>
                <select
                  value={currentAccount?.id ?? ''}
                  onChange={(event) => {
                    const account = gameAccounts.find(({ id }) => id === event.currentTarget.value)
                    setSelectedAccount(account?.id)
                    setAction(null)
                  }}
                >
                  <option value="">{t('allAccounts')}</option>
                  {gameAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {accountLabel(t, account)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {draws.length === 0 ? (
            <section className="gh-card gh-empty">
              <h2>{t('empty.title')}</h2>
              <p className="gh-muted">{t(filtered ? 'empty.filters' : 'empty.import')}</p>
              {filtered ? (
                <button type="button" onClick={() => setSelectedGames(games)}>
                  {t('empty.reset')}
                </button>
              ) : (
                <button type="button" onClick={() => setAction('import')}>
                  {t('import.preview')}
                </button>
              )}
            </section>
          ) : page === 'overview' ? (
            <Overview t={t} draws={draws} selectedGames={scopedGames} />
          ) : (
            <GameDetails
              t={t}
              game={page}
              accountCount={visible.length}
              draws={draws}
              historyLimit={historyLimit}
            />
          )}
        </div>
      </div>
    </section>
  )
}
