import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { defaultPlayer, type Account, type AccountId } from '../archive.js'
import type { HubCall } from '../bridge.js'
import {
  defaultHistoryLimit,
  defaultPage,
  games,
  pages,
  type Game,
  type Page,
} from '../preferences.js'
import { AccountManager, TransferPanel } from './Actions.js'
import {
  accountLabel,
  accountName,
  errorLabel,
  formatCount,
  navName,
  pageName,
  playerName,
  type Label,
  type Translate,
} from './copy.js'
import { GameDetails, Overview } from './Dashboard.js'
import {
  AccountsIcon,
  ChevronDownIcon,
  ExportIcon,
  ImportIcon,
  OverviewIcon,
  PlayerIcon,
  SyncIcon,
} from './icons.js'
import { SyncPanel } from './Sync.js'
import { Button } from './ui/Button.js'
import { Dialog } from './ui/Dialog.js'
import { Menu, MenuLabel, MenuRadioGroup, MenuRadioItem } from './ui/Menu.js'
import { Tooltip } from './ui/Tooltip.js'
import { getActionGame, getDraws } from './view.js'

const tools = {
  sync: { label: 'sync.short', icon: SyncIcon },
  import: { label: 'import.short', icon: ImportIcon },
  export: { label: 'export.short', icon: ExportIcon },
  accounts: { label: 'account.short', icon: AccountsIcon },
} as const
type Action = keyof typeof tools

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

interface View {
  page?: Page
  player?: string | undefined
  account?: AccountId | undefined
}

export function Panel({
  t,
  config,
  call,
}: {
  t: Translate
  config: PanelConfig | undefined
  call: HubCall
}) {
  const configPage = usePreference<Page>(config?.defaultPage, defaultPage)
  const historyLimit = usePreference(config?.historyLimit, defaultHistoryLimit)
  const [archive, setArchive] = useState<readonly Account[]>()
  const [archiveError, setArchiveError] = useState<unknown>()
  const [view, setView] = useState<View>({})
  const [selectedGames, setSelectedGames] = useState<readonly Game[]>(games)
  const [action, setAction] = useState<Action | null>(null)
  const [notice, setNotice] = useState<{ label: Label; params: Record<string, string> }>()
  const opener = useRef<HTMLButtonElement | null>(null)
  const statusStrip = useRef<HTMLDivElement>(null)
  const activeLoad = useRef<AbortController>()

  const loadArchive = useCallback(() => {
    activeLoad.current?.abort()
    const controller = new AbortController()
    activeLoad.current = controller
    void call('archive', null, controller.signal).then(
      (records) => {
        if (controller.signal.aborted) return
        setArchive(records)
        setArchiveError(undefined)
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setArchiveError(error)
      },
    )
  }, [call])

  useEffect(() => {
    loadArchive()
    return () => activeLoad.current?.abort()
  }, [loadArchive])

  useEffect(() => {
    if (notice) statusStrip.current?.focus()
  }, [notice])

  const page = view.page ?? configPage
  const players = [...new Set([defaultPlayer, ...(archive ?? []).map(({ player }) => player)])]
  const playerAccounts = (archive ?? []).filter(
    ({ player }) => view.player === undefined || player === view.player,
  )
  const gameAccounts = playerAccounts.filter((account) => account.game === page)
  const currentAccount = gameAccounts.find(({ id }) => id === view.account)
  const contextAccount = currentAccount ?? (gameAccounts.length === 1 ? gameAccounts[0] : undefined)
  const scopedGames = games.filter((game) => selectedGames.includes(game))
  const visible =
    page === 'overview'
      ? playerAccounts.filter((account) => scopedGames.includes(account.game))
      : currentAccount
        ? [currentAccount]
        : gameAccounts
  const draws = getDraws(visible)
  const filtered = page === 'overview' && scopedGames.length !== games.length
  const transferGame = getActionGame(page, scopedGames)
  const canSync = archive !== undefined && (page !== 'overview' || scopedGames.length > 0)
  const heading = page === 'overview' ? t('overviewTitle') : pageName(t, page)

  function navigate(update: View) {
    setView((before) => ({ ...before, ...update }))
    setNotice(undefined)
    setAction(null)
  }

  function toggleGame(game: Game) {
    setSelectedGames((before) =>
      before.includes(game) ? before.filter((entry) => entry !== game) : [...before, game],
    )
    setNotice(undefined)
  }

  function closeAction() {
    setAction(null)
    opener.current?.focus()
  }

  function openAction(item: Action, button: HTMLButtonElement) {
    opener.current = button
    setNotice(undefined)
    setAction(item)
  }

  function rememberAccount(account: Account) {
    setArchive((before = []) => {
      const index = before.findIndex(({ id }) => id === account.id)
      return index === -1 ? [...before, account] : before.with(index, account)
    })
  }

  const actionTitle =
    action === 'sync'
      ? t('sync.title')
      : action === 'accounts'
        ? t('account.manage')
        : action
          ? t(`${action}.preview`)
          : ''

  return (
    <section className="gh-scope gh-panel" aria-label={t('panelTitle')} data-game={page}>
      <header className="gh-header" data-game={page}>
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <Menu
            trigger={
              <button type="button" className="gh-player">
                <PlayerIcon className="size-4 shrink-0 text-soft" />
                <span className="min-w-0 truncate">
                  {view.player === undefined ? t('allPlayers') : playerName(t, view.player)}
                </span>
                <ChevronDownIcon className="size-3 shrink-0 text-faint" />
              </button>
            }
          >
            <MenuLabel>{t('player')}</MenuLabel>
            <MenuRadioGroup
              value={view.player === undefined ? '' : `:${view.player}`}
              onChange={(value) =>
                navigate({ player: value ? value.slice(1) : undefined, account: undefined })
              }
            >
              <MenuRadioItem value="">{t('allPlayers')}</MenuRadioItem>
              {players.map((player) => (
                <MenuRadioItem key={player} value={`:${player}`}>
                  {playerName(t, player)}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </Menu>
          {contextAccount && (
            <span
              className="gh-context hidden @[420px]:inline-flex"
              title={`${t('account.uid', { uid: contextAccount.uid })} · ${playerName(t, contextAccount.player)}`}
            >
              <span className="gh-dot" aria-hidden="true" />
              <span className="min-w-0 truncate">{accountName(contextAccount)}</span>
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <ToolButton
            item="sync"
            t={t}
            disabled={!canSync}
            hint={archive && !canSync ? t('sync.chooseGame') : undefined}
            active={action === 'sync'}
            onOpen={openAction}
          />
          <ToolButton
            item="import"
            t={t}
            disabled={!archive}
            active={action === 'import'}
            onOpen={openAction}
          />
          <ToolButton
            item="export"
            t={t}
            disabled={!draws.length}
            hint={archive && !draws.length ? t('export.empty') : undefined}
            active={action === 'export'}
            onOpen={openAction}
          />
          <ToolButton
            item="accounts"
            t={t}
            disabled={!archive}
            active={action === 'accounts'}
            onOpen={openAction}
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
              onClick={() => navigate({ page: option, account: undefined })}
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
              {notice && (
                <div
                  ref={statusStrip}
                  tabIndex={-1}
                  role="status"
                  data-tone="success"
                  className="gh-status"
                >
                  <span className="gh-status-dot bg-success" aria-hidden="true" />
                  {t(notice.label, notice.params)}
                </div>
              )}
              {archiveError !== undefined && (
                <div className="gh-status" role="alert" data-tone="error">
                  <span className="flex-1">{errorLabel(t, archiveError)}</span>
                  <button type="button" className="gh-link" onClick={loadArchive}>
                    {t('retry')}
                  </button>
                </div>
              )}
              {archive === undefined ? (
                archiveError === undefined && (
                  <p className="gh-muted" role="status">
                    {t('archive.loading')}
                  </p>
                )
              ) : (
                <>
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
                          onClick={() => navigate({ account: undefined })}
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
                            onClick={() => navigate({ account: account.id })}
                          >
                            <span className="gh-dot" aria-hidden="true" />
                            <span className="min-w-0 max-w-[12rem] truncate">
                              {view.player !== undefined
                                ? accountLabel(t, account)
                                : `${accountName(account)} · ${playerName(t, account.player)}`}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    contextAccount && (
                      <p className="gh-muted @[420px]:hidden">{accountLabel(t, contextAccount)}</p>
                    )
                  )}
                  {draws.length === 0 ? (
                    <section className="gh-empty" data-game={page}>
                      <span className="gh-empty-icon" aria-hidden="true">
                        {page === 'overview' ? (
                          <OverviewIcon className="size-5" />
                        ) : (
                          <span className="size-2 rounded-full bg-tint" />
                        )}
                      </span>
                      <h2 className="gh-empty-title">{t(`empty.${page}`)}</h2>
                      <div className="gh-toolbar justify-center">
                        {canSync && (
                          <Button
                            variant="primary"
                            onClick={(event) => openAction('sync', event.currentTarget)}
                          >
                            {t('sync.action.link')}
                          </Button>
                        )}
                        <Button onClick={(event) => openAction('import', event.currentTarget)}>
                          {t('import.file')}
                        </Button>
                        {filtered && (
                          <Button variant="ghost" onClick={() => setSelectedGames(games)}>
                            {t('empty.reset')}
                          </Button>
                        )}
                      </div>
                    </section>
                  ) : page === 'overview' ? (
                    <Overview
                      t={t}
                      draws={draws}
                      selectedGames={scopedGames}
                      accountCount={visible.length}
                    />
                  ) : (
                    <GameDetails
                      t={t}
                      game={page}
                      accountCount={visible.length}
                      draws={draws}
                      historyLimit={historyLimit}
                    />
                  )}
                </>
              )}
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
              t={t}
              call={call}
              games={scopedGames}
              account={contextAccount}
              player={view.player}
              initialGame={transferGame}
              onSynced={({ account, added, duplicates }) => {
                rememberAccount(account)
                setView({ page: account.game, player: account.player, account: account.id })
                setNotice({
                  label: 'sync.result',
                  params: { added: formatCount(added), duplicates: formatCount(duplicates) },
                })
                closeAction()
                loadArchive()
              }}
            />
          ) : action === 'accounts' ? (
            <AccountManager
              t={t}
              call={call}
              accounts={page === 'overview' ? playerAccounts : gameAccounts}
              onSave={(account) => {
                rememberAccount(account)
                if (account.id === contextAccount?.id && view.player !== undefined) {
                  setView((before) => ({ ...before, player: account.player }))
                }
                loadArchive()
              }}
            />
          ) : (
            <TransferPanel
              t={t}
              call={call}
              action={action}
              initialGame={transferGame}
              initialAccount={currentAccount?.id}
              player={view.player}
              accounts={playerAccounts}
              onImported={({ added, duplicates }) => {
                setNotice({
                  label: 'import.done',
                  params: { added: formatCount(added), duplicates: formatCount(duplicates) },
                })
                closeAction()
                loadArchive()
              }}
              onExported={(count) => {
                setNotice({ label: 'export.done', params: { count: formatCount(count) } })
                closeAction()
              }}
            />
          )}
        </Dialog>
      )}
    </section>
  )
}

function ToolButton({
  item,
  t,
  disabled = false,
  hint,
  active,
  onOpen,
}: {
  item: Action
  t: Translate
  disabled?: boolean
  hint?: string | undefined
  active: boolean
  onOpen: (item: Action, button: HTMLButtonElement) => void
}) {
  const { icon: Icon, label } = tools[item]
  const title = t(label)
  const description = hint ? `${title} · ${hint}` : title
  const button = (
    <button
      type="button"
      className="gh-tool"
      aria-label={disabled ? description : title}
      aria-haspopup="dialog"
      data-state={active ? 'open' : undefined}
      disabled={disabled}
      onClick={(event) => onOpen(item, event.currentTarget)}
    >
      <Icon className="size-4" />
      <span className="gh-tool-label" aria-hidden="true">
        {title}
      </span>
    </button>
  )
  return disabled ? (
    <span className="inline-flex" title={description}>
      {button}
    </span>
  ) : (
    <Tooltip label={title}>{button}</Tooltip>
  )
}
