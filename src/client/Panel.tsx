import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import {
  defaultHistoryLimit,
  defaultPage,
  games,
  pages,
  type Game,
  type Page,
} from '../preferences.js'
import { AccountManager, TransferPreview } from './Actions.js'
import {
  accountLabel,
  accountName,
  formatCount,
  navName,
  pageName,
  type Label,
  type Translate,
} from './copy.js'
import { GameDetails, Overview } from './Dashboard.js'
import { getActionGame, getDraws, players, type AccountId, type Player } from './demo.js'
import { createDemoSession, gameSyncSources, reduceDemoSession } from './demo-sync.js'
import { SyncPanel, SyncPromptCard, SyncTaskTimer, type StartSync } from './Sync.js'
import {
  AccountsIcon,
  ExportIcon,
  ImportIcon,
  OverviewIcon,
  PlayerIcon,
  SyncIcon,
  ChevronDownIcon,
} from './icons.js'
import { Button } from './ui/Button.js'
import { cn } from './ui/class-names.js'
import { Dialog } from './ui/Dialog.js'
import { Menu, MenuLabel, MenuRadioGroup, MenuRadioItem } from './ui/Menu.js'
import { Tooltip } from './ui/Tooltip.js'

const actionLabels = {
  sync: 'sync.short',
  import: 'import.short',
  export: 'export.short',
  accounts: 'account.short',
} as const satisfies Record<string, Label>
type Action = keyof typeof actionLabels
const actionIcons = {
  sync: SyncIcon,
  import: ImportIcon,
  export: ExportIcon,
  accounts: AccountsIcon,
} as const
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

interface StatusLine {
  tone: 'info' | 'success' | 'error'
  text: string
}

const toneDot = {
  info: 'bg-accent',
  success: 'bg-success',
  error: 'bg-danger',
} as const

export function Panel({ t, config }: { t: Translate; config: PanelConfig | undefined }) {
  const configPage = usePreference<Page>(config?.defaultPage, defaultPage)
  const historyLimit = usePreference(config?.historyLimit, defaultHistoryLimit)
  const [session, dispatch] = useReducer(reduceDemoSession, undefined, createDemoSession)
  const [selectedGames, setSelectedGames] = useState<readonly Game[]>(games)
  const [action, setAction] = useState<Action | null>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const statusStrip = useRef<HTMLDivElement>(null)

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
  const sources = page === 'overview' ? [] : gameSyncSources[page]
  const syncGames =
    page === 'overview'
      ? onlineGames.filter((game) => scopedGames.includes(game))
      : sources.length > 0
        ? [page]
        : []
  const canSync = syncGames.length > 0
  const syncInitialGame =
    page === 'overview' ? (syncGames.length === 1 ? syncGames[0] : undefined) : page
  const contextAccount =
    page === 'overview'
      ? undefined
      : (currentAccount ?? (gameAccounts.length === 1 ? gameAccounts[0] : undefined))
  const currentSync = contextAccount ? accountSync.get(contextAccount.id) : undefined
  const syncStatus = currentSync?.status
  const syncBusy = tasks.length > 0 || prompt !== undefined || syncStatus?.step === 'fetch'
  const suggestedGame = page === 'overview' ? scopedGames[0] : undefined
  const syncHint = canSync
    ? syncBusy
      ? t('sync.fetching')
      : undefined
    : page === 'overview'
      ? t('sync.chooseGame')
      : t('sync.unsupported')

  let status: StatusLine | undefined
  if (notice) {
    status = {
      tone: 'success',
      text: t(notice.key, 'count' in notice ? { count: formatCount(notice.count) } : undefined),
    }
  } else if (syncStatus?.step === 'fetch') {
    status = { tone: 'info', text: t('sync.fetching') }
  } else if (syncStatus?.step === 'done') {
    status = {
      tone: 'success',
      text: t('sync.result', {
        added: formatCount(syncStatus.added),
        duplicates: formatCount(syncStatus.duplicates),
      }),
    }
  } else if (syncStatus?.step === 'failed') {
    status = {
      tone: 'error',
      text: t('sync.failed', { source: t(`sync.source.${syncStatus.source}`) }),
    }
  }

  useEffect(() => {
    if (openedBySync !== undefined) statusStrip.current?.focus()
  }, [openedBySync])

  function goTo(next: Page) {
    setAction(null)
    dispatch({ type: 'navigate', view: { page: next, account: undefined } })
  }

  function changePlayer(player: Player | undefined) {
    setAction(null)
    dispatch({ type: 'navigate', view: { player, account: undefined } })
  }

  function selectAccount(account: AccountId | undefined) {
    setAction(null)
    dispatch({ type: 'navigate', view: { account } })
  }

  function toggleGame(game: Game) {
    setSelectedGames((before) =>
      before.includes(game) ? before.filter((entry) => entry !== game) : [...before, game],
    )
    setAction(null)
    dispatch({ type: 'navigate', view: {} })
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

  const startSync: StartSync = (source, changeRole = false) => {
    setAction(null)
    dispatch({ type: 'start', source, targetUid: contextAccount?.uid, changeRole })
  }

  function retrySync() {
    if (!contextAccount) return
    setAction(null)
    dispatch({ type: 'retry-fetch', account: contextAccount.id })
    statusStrip.current?.focus()
  }

  const actionTitle =
    action === 'sync'
      ? t('sync.title')
      : action === 'accounts'
        ? t('account.manage')
        : action
          ? t(`${action}.preview`)
          : ''

  const heading = page === 'overview' ? t('overviewTitle') : pageName(t, page)

  return (
    <section className="gh-scope gh-panel" aria-label={t('panelTitle')} data-game={page}>
      {tasks.map((task) => (
        <SyncTaskTimer key={`${task.request.id}:${task.step}`} task={task} dispatch={dispatch} />
      ))}
      <header className="gh-header" data-game={page}>
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <Menu
            trigger={
              <button type="button" className="gh-player">
                <PlayerIcon className="size-4 shrink-0 text-soft" />
                <span className="min-w-0 truncate">
                  {view.player ? t(`player.${view.player}`) : t('allPlayers')}
                </span>
                <ChevronDownIcon className="size-3 shrink-0 text-faint" />
              </button>
            }
          >
            <MenuLabel>{t('player')}</MenuLabel>
            <MenuRadioGroup
              value={view.player ?? ''}
              onChange={(value) => changePlayer(players.find((player) => player === value))}
            >
              <MenuRadioItem value="">{t('allPlayers')}</MenuRadioItem>
              {players.map((player) => (
                <MenuRadioItem key={player} value={player}>
                  {t(`player.${player}`)}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </Menu>
          {contextAccount && (
            <span
              className="gh-context hidden @[420px]:inline-flex"
              title={`${t('account.uid', { uid: contextAccount.uid })} · ${t(
                `player.${contextAccount.player}`,
              )}`}
            >
              <span className="gh-dot" aria-hidden="true" />
              <span className="min-w-0 truncate">{accountName(t, contextAccount)}</span>
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <ToolButton
            item="sync"
            label={t(actionLabels.sync)}
            disabled={!canSync || syncBusy}
            hint={syncHint}
            active={action === 'sync'}
            onToggle={openAction}
          />
          <ToolButton
            item="import"
            label={t(actionLabels.import)}
            active={action === 'import'}
            onToggle={openAction}
          />
          <ToolButton
            item="export"
            label={t(actionLabels.export)}
            disabled={draws.length === 0}
            hint={draws.length === 0 ? t('export.empty') : undefined}
            active={action === 'export'}
            onToggle={openAction}
          />
          <ToolButton
            item="accounts"
            label={t(actionLabels.accounts)}
            active={action === 'accounts'}
            onToggle={openAction}
          />
        </div>
      </header>
      <div className="gh-body">
        <nav className="gh-nav" aria-label={t('nav')}>
          {pages.map((option) => (
            <button
              type="button"
              key={option}
              data-game={option}
              title={pageName(t, option)}
              aria-current={page === option ? 'page' : undefined}
              onClick={() => goTo(option)}
              className="gh-nav-item"
            >
              <span className="grid size-3.5 shrink-0 place-items-center" aria-hidden="true">
                {option === 'overview' ? (
                  <OverviewIcon className="size-3.5" />
                ) : (
                  <span className="gh-dot" />
                )}
              </span>
              {navName(t, option)}
            </button>
          ))}
        </nav>
        <div className="gh-scroll">
          <div className="gh-layout">
            <div className="gh-page">
              <h1 className="sr-only">{heading}</h1>
              <div
                ref={statusStrip}
                className={cn('flex min-w-0 items-center gap-2', status === undefined && 'hidden')}
                tabIndex={-1}
                data-game={page}
              >
                <div role="status" data-tone={status?.tone} className="gh-status min-w-0">
                  {status && (
                    <>
                      <span
                        className={cn('gh-status-dot', toneDot[status.tone])}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">{status.text}</span>
                    </>
                  )}
                </div>
                {status?.tone === 'error' && (
                  <>
                    <button type="button" className="gh-link" onClick={retrySync}>
                      {t('sync.retry')}
                    </button>
                    <button
                      type="button"
                      className="gh-link"
                      onClick={(event) => openAction('sync', event.currentTarget)}
                    >
                      {t('sync.changeSource')}
                    </button>
                  </>
                )}
              </div>
              {page === 'overview' ? (
                <div className="gh-filter-row">
                  <span className="gh-filter-label">{t('games')}</span>
                  <div className="gh-filters" role="group" aria-label={t('games')}>
                    {games.map((game) => (
                      <button
                        type="button"
                        key={game}
                        className="gh-chip"
                        data-game={game}
                        aria-pressed={selectedGames.includes(game)}
                        onClick={() => toggleGame(game)}
                      >
                        <span className="gh-dot" aria-hidden="true" />
                        {pageName(t, game)}
                      </button>
                    ))}
                  </div>
                </div>
              ) : gameAccounts.length > 1 ? (
                <div className="gh-filter-row">
                  <span className="gh-filter-label">{t('account')}</span>
                  <div className="gh-filters" role="group" aria-label={t('account')}>
                    <button
                      type="button"
                      className="gh-chip"
                      data-game={page}
                      aria-pressed={!currentAccount}
                      onClick={() => selectAccount(undefined)}
                    >
                      {t('allAccounts')}
                    </button>
                    {gameAccounts.map((account) => (
                      <button
                        type="button"
                        key={account.id}
                        className="gh-chip"
                        data-game={page}
                        aria-pressed={currentAccount?.id === account.id}
                        onClick={() => selectAccount(account.id)}
                      >
                        <span className="gh-dot" aria-hidden="true" />
                        <span className="min-w-0 max-w-[12rem] truncate">
                          {view.player
                            ? accountLabel(t, account)
                            : `${accountName(t, account)} · ${t(`player.${account.player}`)}`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {draws.length === 0 ? (
                <section className="gh-empty" data-game={page}>
                  <span className="gh-empty-icon" aria-hidden="true">
                    {page === 'overview' ? (
                      <OverviewIcon className="size-5" />
                    ) : (
                      <span className="size-2 rounded-full bg-tint" />
                    )}
                  </span>
                  <h2 className="gh-empty-title">
                    {t(page === 'genshin' ? 'empty.wishes' : 'empty.title')}
                  </h2>
                  {filtered ? (
                    <>
                      <p className="gh-muted max-w-[30em]">{t('empty.filters')}</p>
                      <Button variant="primary" onClick={() => setSelectedGames(games)}>
                        {t('empty.reset')}
                      </Button>
                    </>
                  ) : (
                    <>
                      {page !== 'overview' && !canSync && (
                        <p className="gh-muted max-w-[30em]">{t('sync.unsupported')}</p>
                      )}
                      <Button
                        variant="primary"
                        onClick={(event) => openAction('import', event.currentTarget)}
                      >
                        {t('import.sample')}
                      </Button>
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
              <p className="gh-footnote">
                {t('sample')} · {t('range')}
              </p>
            </div>
          </div>
        </div>
      </div>
      {action !== null && (
        <Dialog
          open
          title={actionTitle}
          closeLabel={t(action === 'accounts' ? 'close' : 'cancel')}
          onClose={closeAction}
        >
          {action === 'sync' ? (
            <SyncPanel
              key={page}
              t={t}
              page={page}
              games={syncGames}
              account={contextAccount}
              sync={currentSync}
              initialGame={syncInitialGame}
              onStart={startSync}
            />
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
              suggestedGame={suggestedGame}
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
        </Dialog>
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
    </section>
  )
}

function ToolButton({
  item,
  label,
  disabled = false,
  hint,
  active = false,
  onToggle,
}: {
  item: Action
  label: string
  disabled?: boolean
  hint?: string | undefined
  active?: boolean
  onToggle: (item: Action, button: HTMLButtonElement) => void
}) {
  const Icon = actionIcons[item]
  const description = hint ? `${label} — ${hint}` : label
  const button = (
    <button
      type="button"
      className="gh-tool"
      aria-label={disabled ? description : label}
      aria-haspopup="dialog"
      data-state={active ? 'open' : undefined}
      disabled={disabled}
      onClick={(event) => onToggle(item, event.currentTarget)}
    >
      <Icon className="size-4" />
      <span className="gh-tool-label" aria-hidden="true">
        {label}
      </span>
    </button>
  )
  if (disabled) {
    // A disabled button receives no pointer events, so the host hint rides on
    // the wrapper instead of a Radix tooltip.
    return (
      <span className="inline-flex" title={description}>
        {button}
      </span>
    )
  }
  return <Tooltip label={label}>{button}</Tooltip>
}
