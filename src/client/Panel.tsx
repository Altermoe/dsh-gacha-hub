import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import {
  defaultHistoryLimit,
  defaultPage,
  games,
  pages,
  type Game,
  type Page,
} from '../preferences.js'
import {
  AccountManager,
  ActionCard,
  GamePicker,
  PlayerOptions,
  TransferPreview,
} from './Actions.js'
import { accountLabel, formatCount, pageName, type Label, type Translate } from './copy.js'
import { GameDetails, Overview } from './Dashboard.js'
import { getActionGame, getDraws, players, type Player } from './demo.js'
import { createDemoSession, gameSyncSources, reduceDemoSession } from './demo-sync.js'
import {
  AccountSummary,
  SyncPromptCard,
  SyncSources,
  SyncTaskTimer,
  type StartSync,
} from './Sync.js'
import css from './panel.css'

const actionLabels = {
  sync: 'sync.title',
  import: 'import',
  export: 'export',
  accounts: 'account.manage',
} as const satisfies Record<string, Label>
type Action = keyof typeof actionLabels
const baseActions: readonly Action[] = ['import', 'export', 'accounts']
const onlineGames = games.filter((game) => gameSyncSources[game].length > 0)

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
  const [session, dispatch] = useReducer(reduceDemoSession, undefined, createDemoSession)
  const [selectedGames, setSelectedGames] = useState<readonly Game[]>(games)
  const [action, setAction] = useState<Action | null>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const accountHeading = useRef<HTMLHeadingElement>(null)

  const { archive, view, prompt, tasks, accountSync, openedBySync, notice } = session
  const page = view.page ?? configPage
  const playerAccounts = archive.accounts.filter(
    ({ player }) => !view.player || player === view.player,
  )
  const gameAccounts = playerAccounts.filter((account) => account.game === page)
  const currentAccount = gameAccounts.find(({ id }) => id === view.account)
  const scopedGames = games.filter((game) => selectedGames.includes(game))
  const visible =
    page === 'overview'
      ? playerAccounts.filter((account) => scopedGames.includes(account.game))
      : currentAccount
        ? [currentAccount]
        : gameAccounts
  const draws = getDraws(visible, archive.history)
  const filtered = page === 'overview' && scopedGames.length !== games.length
  const transferGame = getActionGame(page, scopedGames)
  const overviewSync =
    page === 'overview' &&
    (transferGame ? onlineGames.includes(transferGame) : onlineGames.length > 0)
  const actions: readonly Action[] = overviewSync ? ['sync', ...baseActions] : baseActions
  const sources = page === 'overview' ? [] : gameSyncSources[page]
  const offerGameSync = page !== 'overview' && !currentAccount && sources.length > 0

  useEffect(() => {
    if (openedBySync !== undefined) accountHeading.current?.focus()
  }, [openedBySync])

  function goTo(next: Page) {
    setAction(null)
    dispatch({ type: 'navigate', view: { page: next, account: undefined } })
  }

  function changePlayer(player: Player | undefined) {
    setAction(null)
    dispatch({ type: 'navigate', view: { player, account: undefined } })
  }

  function closeAction() {
    setAction(null)
    opener.current?.focus()
  }

  function openAction(item: Action, button: HTMLButtonElement) {
    if (item === action) {
      closeAction()
      return
    }
    opener.current = button
    dispatch({ type: 'dismiss' })
    dispatch({ type: 'clear-notice' })
    setAction(item)
  }

  const startSync: StartSync = (source, button, changeRole = false) => {
    if (action !== 'sync') opener.current = button
    setAction(null)
    dispatch({ type: 'start', source, targetUid: currentAccount?.uid, changeRole })
  }

  return (
    <section className="gacha-hub" aria-label={t('panelTitle')}>
      <style>{css}</style>
      {tasks.map((task) => (
        <SyncTaskTimer key={`${task.request.id}:${task.step}`} task={task} dispatch={dispatch} />
      ))}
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
                    className={item === 'import' && sources.length === 0 ? 'gh-primary' : undefined}
                    aria-expanded={action === item}
                    onClick={(event) => openAction(item, event.currentTarget)}
                  >
                    {t(actionLabels[item])}
                  </button>
                ))}
              </div>
            </div>
          </header>

          <div className="gh-filters">
            <label className="gh-field">
              <span>{t('player')}</span>
              <select
                value={view.player ?? ''}
                onChange={(event) => {
                  const value = event.currentTarget.value
                  changePlayer(players.find((player) => player === value))
                }}
              >
                <option value="">{t('allPlayers')}</option>
                <PlayerOptions t={t} />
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
                        dispatch({ type: 'navigate', view: {} })
                      }}
                    />
                    {pageName(t, game)}
                  </label>
                ))}
              </fieldset>
            ) : (
              <label className="gh-field gh-account-picker">
                <span>{t('account')}</span>
                <select
                  value={currentAccount?.id ?? ''}
                  onChange={(event) => {
                    const account = gameAccounts.find(({ id }) => id === event.currentTarget.value)
                    setAction(null)
                    dispatch({ type: 'navigate', view: { account: account?.id } })
                  }}
                >
                  <option value="">{t('allAccounts')}</option>
                  {gameAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {accountLabel(t, account)}
                      {!view.player && ` · ${t(`player.${account.player}`)}`}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {action && (
            <ActionCard
              title={t(
                action === 'import' || action === 'export'
                  ? `${action}.preview`
                  : actionLabels[action],
              )}
              closeLabel={t(action === 'accounts' ? 'close' : 'cancel')}
              onClose={closeAction}
            >
              {action === 'sync' ? (
                <OverviewSync t={t} initialGame={transferGame} onStart={startSync} />
              ) : action === 'accounts' ? (
                <AccountManager
                  t={t}
                  accounts={page === 'overview' ? playerAccounts : gameAccounts}
                  onSave={(account) => dispatch({ type: 'save-account', account })}
                />
              ) : (
                <TransferPreview
                  key={`${action}:${page}`}
                  t={t}
                  action={action}
                  initialGame={transferGame}
                  initialAccount={currentAccount?.id}
                  player={view.player}
                  archive={archive}
                  onImport={(game, selection) => {
                    dispatch({ type: 'import', game, selection })
                    closeAction()
                  }}
                  onExport={(count) => {
                    dispatch({ type: 'export', count })
                    closeAction()
                  }}
                />
              )}
            </ActionCard>
          )}
          {prompt && (
            <SyncPromptCard
              t={t}
              prompt={prompt}
              dispatch={dispatch}
              onClose={() => {
                dispatch({ type: 'dismiss' })
                opener.current?.focus()
              }}
            />
          )}
          <div className="gh-status" role="status">
            {notice &&
              t(notice.key, 'count' in notice ? { count: formatCount(notice.count) } : undefined)}
          </div>

          {currentAccount && (
            <AccountSummary
              key={currentAccount.id}
              t={t}
              account={currentAccount}
              sources={sources}
              sync={accountSync.get(currentAccount.id)}
              heading={accountHeading}
              onStart={startSync}
              onRetry={() => {
                setAction(null)
                dispatch({ type: 'retry-fetch', account: currentAccount.id })
                accountHeading.current?.focus()
              }}
            />
          )}
          {offerGameSync && draws.length > 0 && (
            <section className="gh-card gh-game-sync" data-game={page}>
              <h2>{t('sync.title')}</h2>
              <SyncSources t={t} sources={sources} onStart={startSync} />
            </section>
          )}
          {draws.length === 0 ? (
            <section className="gh-card gh-empty" data-game={page}>
              <h2>{t(page === 'genshin' ? 'empty.wishes' : 'empty.title')}</h2>
              {filtered ? (
                <>
                  <p className="gh-muted">{t('empty.filters')}</p>
                  <button type="button" onClick={() => setSelectedGames(games)}>
                    {t('empty.reset')}
                  </button>
                </>
              ) : (
                <>
                  {offerGameSync && <SyncSources t={t} sources={sources} onStart={startSync} />}
                  <button
                    type="button"
                    onClick={(event) => openAction('import', event.currentTarget)}
                  >
                    {t('import.sample')}
                  </button>
                </>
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

function OverviewSync({
  t,
  initialGame,
  onStart,
}: {
  t: Translate
  initialGame: Game | undefined
  onStart: StartSync
}) {
  const [game, setGame] = useState(initialGame)
  return (
    <>
      {initialGame === undefined && (
        <GamePicker t={t} game={game} options={onlineGames} onChange={setGame} />
      )}
      {game && <SyncSources t={t} sources={gameSyncSources[game]} onStart={onStart} />}
    </>
  )
}
