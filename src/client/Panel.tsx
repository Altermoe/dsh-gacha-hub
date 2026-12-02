import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type MouseEventHandler,
  type Ref,
} from 'react'
import type { Account, AccountId, PlayerId, UserProfile } from '../archive.js'
import { GachaError, type HubCall } from '../bridge.js'
import {
  defaultHistoryLimit,
  defaultPage,
  games,
  pages,
  type Game,
  type Page,
} from '../preferences.js'
import { AccountManager } from './AccountManager.js'
import { createAccountInfo } from './account-info.js'
import { TransferPanel } from './Actions.js'
import {
  errorLabel,
  formatCount,
  navName,
  pageName,
  playerFromOption,
  playerName,
  playerOptionValue,
  type Label,
  type Translate,
} from './copy.js'
import { GameDetails, Overview } from './Dashboard.js'
import { DiagnosticsPanel } from './DiagnosticsPanel.js'
import { GameAccountSelect } from './GameAccountSelect.js'
import {
  AccountsIcon,
  ChevronDownIcon,
  ExportIcon,
  FullRefreshIcon,
  ImportIcon,
  IncrementalRefreshIcon,
  LogIcon,
  OverviewIcon,
  PlayerIcon,
  SettingsIcon,
} from './icons.js'
import { useRefresh, type RefreshSource, type RefreshTarget } from './refresh.js'
import { RefreshActivity, refreshErrorLabel, RefreshPanel } from './RefreshPanel.js'
import { Button, IconButton } from './ui/Button.js'
import { Dialog } from './ui/Dialog.js'
import { Menu, MenuItem, MenuLabel, MenuRadioGroup, MenuRadioItem } from './ui/Menu.js'
import { Tooltip } from './ui/Tooltip.js'
import { UserManager } from './UserManager.js'
import { getActionGame, getDraws, getPlayerScope } from './view.js'

const actionTitles = {
  import: 'import.preview',
  export: 'export.preview',
  accounts: 'account.manage',
  users: 'user.manage',
  incremental: 'refresh.incremental',
  full: 'refresh.full',
} as const satisfies Record<string, Label>
type Action = keyof typeof actionTitles

const noSubscription = () => () => {}
const noSnapshot = () => undefined
const emptyAvatars = {}
const noAvatars = () => emptyAvatars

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
    useSyncExternalStore(
      source?.subscribe ?? noSubscription,
      source?.getSnapshot ?? noSnapshot,
      noSnapshot,
    ) ?? fallback
  )
}

interface View {
  page?: Page
  player?: PlayerId | undefined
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
  const [users, setUsers] = useState<readonly UserProfile[]>()
  const [usersError, setUsersError] = useState<unknown>()
  const accountInfo = useMemo(() => createAccountInfo(call), [call])
  const avatars = useSyncExternalStore(accountInfo.subscribe, accountInfo.getSnapshot, noAvatars)
  const [view, setView] = useState<View>({})
  const [showDiagnostics, setShowDiagnostics] = useState(false)
  const [selectedGames, setSelectedGames] = useState<readonly Game[]>(games)
  const [action, setAction] = useState<Action | null>(null)
  const [refreshSource, setRefreshSource] = useState<RefreshSource>('miyoushe')
  const [notice, setNotice] = useState<{
    label: Label
    params: Record<string, string>
    tone?: 'info'
  }>()
  const [refreshFailure, setRefreshFailure] = useState<RefreshTarget & { error: unknown }>()
  const restoreOpenerFocus = useRef<() => void>()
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
    void call('users', null, controller.signal).then(
      (profiles) => {
        if (controller.signal.aborted) return
        setUsers(profiles)
        setUsersError(undefined)
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setUsersError(error)
      },
    )
  }, [call])

  useEffect(() => {
    loadArchive()
    return () => activeLoad.current?.abort()
  }, [loadArchive])

  const refresh = useRefresh(call, (target, outcome) => {
    const { account, mode } = target
    if ('result' in outcome) {
      const { added, duplicates } = outcome.result
      setNotice({
        label: 'refresh.done',
        params: {
          game: pageName(t, account.game),
          uid: account.uid,
          added: formatCount(added),
          duplicates: formatCount(duplicates),
        },
      })
      loadArchive()
    } else if (outcome.error instanceof GachaError && outcome.error.code === 'refresh-cancelled') {
      setNotice({ label: 'refresh.cancelled', params: {}, tone: 'info' })
    } else {
      setRefreshFailure({ ...target, error: outcome.error })
      return
    }
    setAction((current) => (current === mode ? null : current))
  })

  const page = view.page ?? configPage
  const overview = page === 'overview'
  const accounts = archive ?? []
  const {
    players,
    player: activePlayer,
    accounts: playerAccounts,
  } = getPlayerScope(accounts, view.player, users)
  if (archive && view.player === null && activePlayer === undefined) {
    setView({ ...view, player: undefined })
  }

  const unassignedAccountsLabel = t('user.unassignedAccounts')
  const userFilterLabel =
    activePlayer === undefined
      ? t('user.all')
      : activePlayer === null
        ? unassignedAccountsLabel
        : playerName(t, activePlayer, users)
  const gameAccounts = accounts.filter((account) => account.game === page)
  const currentAccount =
    gameAccounts.find(({ id }) => id === view.account) ??
    (gameAccounts.length === 1 ? gameAccounts[0] : undefined)
  const actionAccounts = overview ? playerAccounts : gameAccounts
  const actionPlayer = overview ? activePlayer : currentAccount?.player
  const scopedGames = games.filter((game) => selectedGames.includes(game))
  const visible = overview
    ? playerAccounts.filter((account) => scopedGames.includes(account.game))
    : currentAccount
      ? [currentAccount]
      : gameAccounts
  const draws = getDraws(visible)
  const filtered = overview && scopedGames.length !== games.length
  const transferGame = getActionGame(page, scopedGames)
  const heading = overview ? t('overviewTitle') : pageName(t, page)
  const headingId = useId()
  const avatarIds = (
    action === 'users' ? accounts : action === 'accounts' ? actionAccounts : gameAccounts
  )
    .map(({ id }) => id)
    .join(',')

  useEffect(() => {
    if (!avatarIds) return
    void accountInfo.load(avatarIds.split(',') as AccountId[])
  }, [accountInfo, avatarIds])

  function navigate(update: View) {
    setView((before) => ({ ...before, ...update }))
    setShowDiagnostics(false)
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
  }

  function openAction(
    item: Action,
    button: HTMLButtonElement,
    fallback?: HTMLButtonElement | null,
  ) {
    restoreOpenerFocus.current = () => (button.disabled ? fallback : button)?.focus()
    setNotice(undefined)
    setAction(item)
  }

  const rememberAccount = useCallback((account: Account) => {
    setArchive((before = []) => {
      const index = before.findIndex(({ id }) => id === account.id)
      return index === -1 ? [...before, account] : before.with(index, account)
    })
  }, [])

  const onAccountAdded = useCallback(
    (account: Account, updated = false) => {
      rememberAccount(account)
      setView({ page: account.game, player: account.player, account: account.id })
      setNotice({ label: updated ? 'account.login.updated' : 'account.login.saved', params: {} })
      void accountInfo.refresh(account.id).catch(() => {})
      setAction(null)
      loadArchive()
    },
    [accountInfo, loadArchive, rememberAccount],
  )

  const refreshing = action === 'incremental' || action === 'full'
  const activeRefresh = refresh.active
  const activeRefreshMode = activeRefresh?.mode
  const dialogRefreshFailure =
    refreshFailure?.mode === action &&
    refreshFailure.source === refreshSource &&
    visible.some(({ id }) => id === refreshFailure.account.id)
      ? refreshFailure
      : undefined
  const actionTitle =
    action === null
      ? ''
      : refreshing && refreshSource === 'client'
        ? t('refresh.clientTitle', { mode: t(actionTitles[action]) })
        : t(actionTitles[action])

  return (
    <section className="gh-scope gh-panel" aria-label={t('panelTitle')} data-game={page}>
      <div className="gh-body">
        <nav className="gh-nav" aria-label={t('nav')}>
          {pages.map((option) => (
            <button
              type="button"
              key={option}
              data-game={option}
              title={pageName(t, option)}
              aria-current={!showDiagnostics && page === option ? 'page' : undefined}
              onClick={() => navigate({ page: option, account: undefined })}
              className="gh-nav-item gh-nav-page"
            >
              <span className="gh-nav-icon" aria-hidden="true">
                {option === 'overview' && <OverviewIcon className="size-5" />}
              </span>
              {navName(t, option)}
            </button>
          ))}
        </nav>
        <section className="gh-main" aria-labelledby={headingId} hidden={showDiagnostics}>
          <header className="gh-header" data-game={page}>
            {overview ? (
              <div className="gh-header-selector gh-user-controls">
                <Menu
                  trigger={
                    <button
                      type="button"
                      className="gh-player"
                      disabled={!archive || (users === undefined && usersError === undefined)}
                    >
                      <PlayerIcon className="size-4 shrink-0 text-soft" />
                      <span className="grid min-w-0 text-left">
                        <span className="text-xs font-normal text-soft">{t('user.list')}</span>
                        <span className="truncate">{userFilterLabel}</span>
                      </span>
                      <ChevronDownIcon className="ml-auto size-3.5 shrink-0 text-faint" />
                    </button>
                  }
                >
                  <MenuLabel>{t('user.filter')}</MenuLabel>
                  <MenuRadioGroup
                    value={activePlayer === undefined ? '' : playerOptionValue(activePlayer)}
                    onChange={(value) =>
                      navigate({
                        player: value ? playerFromOption(value) : undefined,
                        account: undefined,
                      })
                    }
                  >
                    <MenuRadioItem value="">{t('user.all')}</MenuRadioItem>
                    {players.map((player) => {
                      const value = playerOptionValue(player)
                      return (
                        <MenuRadioItem key={value} value={value}>
                          {player === null ? unassignedAccountsLabel : playerName(t, player, users)}
                        </MenuRadioItem>
                      )
                    })}
                  </MenuRadioGroup>
                </Menu>
                <IconButton
                  className="gh-user-manage"
                  label={t('user.manage')}
                  icon={<SettingsIcon className="size-4" />}
                  aria-haspopup="dialog"
                  data-state={action === 'users' ? 'open' : undefined}
                  disabled={!archive}
                  onClick={(event) => openAction('users', event.currentTarget)}
                />
              </div>
            ) : (
              <GameAccountSelect
                t={t}
                game={page}
                accounts={gameAccounts}
                account={currentAccount}
                avatars={avatars}
                onChange={(account) => navigate({ account })}
              />
            )}
            <div className="gh-actions">
              {refreshButtons.map(([mode, icon]) => {
                const inflight = mode === activeRefreshMode
                const label = t(actionTitles[mode])
                return (
                  <RefreshToolButton
                    key={mode}
                    t={t}
                    label={label}
                    icon={icon}
                    inflight={inflight}
                    hint={
                      inflight && refresh.progress.stage === 'cancelling'
                        ? t('refresh.cancelling')
                        : undefined
                    }
                    disabled={!archive || (activeRefresh !== undefined && !inflight)}
                    active={mode === action}
                    onOpen={(source, button, fallback) => {
                      setRefreshSource(activeRefresh?.source ?? source)
                      openAction(mode, button, fallback)
                    }}
                  />
                )
              })}
              <ToolButton
                label={t('import.short')}
                icon={ImportIcon}
                disabled={!archive}
                active={action === 'import'}
                onClick={(event) => openAction('import', event.currentTarget)}
              />
              <ToolButton
                label={t('export.short')}
                icon={ExportIcon}
                disabled={!draws.length}
                hint={archive && !draws.length ? t('export.empty') : undefined}
                active={action === 'export'}
                onClick={(event) => openAction('export', event.currentTarget)}
              />
              <ToolButton
                label={t('account.manage')}
                icon={AccountsIcon}
                disabled={!archive}
                active={action === 'accounts'}
                onClick={(event) => openAction('accounts', event.currentTarget)}
              />
            </div>
          </header>
          <div className="gh-scroll">
            <div className="gh-layout gh-page">
              <h1 className="sr-only" id={headingId}>
                {heading}
              </h1>
              {notice && (
                <div
                  ref={statusStrip}
                  tabIndex={-1}
                  role="status"
                  data-tone={notice.tone ?? 'success'}
                  className="gh-status"
                >
                  <span
                    className={
                      notice.tone === 'info' ? 'gh-status-dot' : 'gh-status-dot bg-success'
                    }
                    aria-hidden="true"
                  />
                  {t(notice.label, notice.params)}
                </div>
              )}
              {refreshFailure && !dialogRefreshFailure && (
                <div className="gh-status" role="alert" data-tone="error">
                  {t('refresh.failed', {
                    game: pageName(t, refreshFailure.account.game),
                    uid: refreshFailure.account.uid,
                    reason: refreshErrorLabel(t, refreshFailure.error, refreshFailure.source),
                  })}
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
                  {overview && (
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
                  )}
                  {draws.length === 0 ? (
                    <section className="gh-empty" data-game={page}>
                      <span className="gh-empty-icon" aria-hidden="true">
                        {overview ? (
                          <OverviewIcon className="size-5" />
                        ) : (
                          <span className="size-2 rounded-full bg-tint" />
                        )}
                      </span>
                      <h2 className="gh-empty-title">{t(`empty.${page}`)}</h2>
                      <div className="gh-toolbar justify-center">
                        <Button
                          variant="primary"
                          onClick={(event) => openAction('import', event.currentTarget)}
                        >
                          {t('import.file')}
                        </Button>
                        {filtered && (
                          <Button variant="ghost" onClick={() => setSelectedGames(games)}>
                            {t('empty.reset')}
                          </Button>
                        )}
                      </div>
                    </section>
                  ) : overview ? (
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
        </section>
        {showDiagnostics && <DiagnosticsPanel t={t} call={call} />}
        <div className="gh-nav-footer">
          <button
            type="button"
            className="gh-nav-item gh-nav-log"
            aria-pressed={showDiagnostics}
            onClick={() => setShowDiagnostics((before) => !before)}
          >
            <LogIcon className="size-4 shrink-0" />
            {t('logs.title')}
          </button>
        </div>
      </div>
      {action !== null && (
        <Dialog
          open
          title={actionTitle}
          closeLabel={t(
            action === 'accounts' || action === 'users' || refreshing ? 'close' : 'cancel',
          )}
          onClose={closeAction}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (statusStrip.current) statusStrip.current.focus()
            else restoreOpenerFocus.current?.()
          }}
        >
          {action === 'users' ? (
            users !== undefined ? (
              <UserManager
                t={t}
                call={call}
                users={users}
                accounts={accounts}
                avatars={avatars}
                onUserSaved={(user) => {
                  setUsers((before = []) => {
                    const index = before.findIndex(({ id }) => id === user.id)
                    return index === -1 ? [...before, user] : before.with(index, user)
                  })
                  loadArchive()
                }}
                onUserDeleted={(id) => {
                  setUsers((before) => before?.filter((user) => user.id !== id))
                  setView((before) =>
                    before.player === id ? { ...before, player: undefined } : before,
                  )
                  loadArchive()
                }}
                onAccountAssigned={(account) => {
                  rememberAccount(account)
                  loadArchive()
                }}
              />
            ) : usersError === undefined ? (
              <p className="gh-muted" role="status">
                {t('user.loading')}
              </p>
            ) : (
              <div className="gh-status" role="alert" data-tone="error">
                <span className="flex-1">
                  {usersError instanceof GachaError && usersError.code === 'invalid-request'
                    ? t('user.hostOutdated')
                    : errorLabel(t, usersError)}
                </span>
                <button type="button" className="gh-link" onClick={loadArchive}>
                  {t('retry')}
                </button>
              </div>
            )
          ) : action === 'accounts' ? (
            <AccountManager
              t={t}
              call={call}
              game={overview ? undefined : page}
              accounts={actionAccounts}
              knownAccounts={accounts}
              avatars={avatars}
              initialPlayer={actionPlayer}
              users={users}
              onAdded={onAccountAdded}
              onRefreshInfo={accountInfo.refresh}
              onSave={(account, reauthenticated) => {
                rememberAccount(account)
                if (reauthenticated) void accountInfo.refresh(account.id).catch(() => {})
                loadArchive()
              }}
              onDelete={(id) => {
                accountInfo.remove(id)
                setArchive((before) => before?.filter((account) => account.id !== id))
                setView((before) =>
                  before.account === id ? { ...before, account: undefined } : before,
                )
                loadArchive()
              }}
            />
          ) : refreshing ? (
            activeRefresh ? (
              <RefreshActivity
                t={t}
                account={activeRefresh.account}
                source={activeRefresh.source}
                progress={refresh.progress}
                canCancel={refresh.canCancel}
                cancelError={activeRefresh.cancelError}
                onClose={closeAction}
                onCancel={() => void refresh.cancel()}
              />
            ) : (
              <RefreshPanel
                t={t}
                call={call}
                mode={action}
                source={refreshSource}
                accounts={visible}
                failed={dialogRefreshFailure}
                onManage={() => setAction('accounts')}
                onStart={(target) => {
                  setRefreshFailure(undefined)
                  void refresh.start(target)
                }}
              />
            )
          ) : (
            <TransferPanel
              t={t}
              call={call}
              action={action}
              initialGame={transferGame}
              initialAccount={currentAccount?.id}
              player={actionPlayer}
              users={users}
              accounts={actionAccounts}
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

const refreshButtons = [
  ['incremental', IncrementalRefreshIcon],
  ['full', FullRefreshIcon],
] as const

function RefreshToolButton({
  t,
  label,
  icon,
  disabled,
  active,
  inflight,
  hint,
  onOpen,
}: {
  t: Translate
  label: string
  icon: ComponentType<{ className?: string }>
  disabled: boolean
  active: boolean
  inflight: boolean
  hint: string | undefined
  onOpen: (
    source: RefreshSource,
    button: HTMLButtonElement,
    fallback?: HTMLButtonElement | null,
  ) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const primary = useRef<HTMLButtonElement>(null)
  const openClientAfterClose = useRef(false)
  const menuLabel = t('refresh.options', { mode: label })

  return (
    <div className="gh-tool-split">
      <ToolButton
        label={inflight ? t('refresh.inflight', { mode: label }) : label}
        icon={icon}
        disabled={disabled}
        active={active}
        inflight={inflight}
        hint={hint}
        buttonRef={primary}
        split
        onClick={(event) => onOpen('miyoushe', event.currentTarget)}
      />
      <Menu
        align="end"
        trigger={
          <button
            ref={trigger}
            type="button"
            className="gh-tool-menu"
            aria-label={menuLabel}
            title={menuLabel}
            disabled={disabled || inflight}
          >
            <ChevronDownIcon className="size-3" />
          </button>
        }
        onCloseAutoFocus={(event) => {
          if (!openClientAfterClose.current) return
          openClientAfterClose.current = false
          if (!trigger.current) return
          // Hand focus to the dialog after Radix releases the menu's focus scope.
          event.preventDefault()
          onOpen('client', trigger.current, primary.current)
        }}
      >
        <MenuItem onSelect={() => (openClientAfterClose.current = true)}>
          {t('refresh.client')}
        </MenuItem>
      </Menu>
    </div>
  )
}

function ToolButton({
  label,
  icon: Icon,
  disabled = false,
  hint,
  buttonRef,
  active,
  inflight = false,
  split = false,
  onClick,
}: {
  label: string
  icon: ComponentType<{ className?: string }>
  disabled?: boolean
  hint?: string | undefined
  buttonRef?: Ref<HTMLButtonElement>
  active?: boolean
  inflight?: boolean
  split?: boolean
  onClick?: MouseEventHandler<HTMLButtonElement>
}) {
  const button = (
    <button
      ref={buttonRef}
      type="button"
      className={inflight ? 'gh-tool gh-tool-inflight' : 'gh-tool'}
      aria-label={label}
      aria-description={hint}
      aria-haspopup={onClick ? 'dialog' : undefined}
      data-state={active ? 'open' : undefined}
      data-inflight={inflight || undefined}
      data-split={split || undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon className={inflight ? 'size-4 motion-safe:animate-spin' : 'size-4'} />
      <span className="gh-tool-label" aria-hidden="true">
        {label}
      </span>
    </button>
  )
  return disabled ? (
    <span className="inline-flex" title={hint ? `${label} · ${hint}` : label}>
      {button}
    </span>
  ) : (
    <Tooltip label={label}>{button}</Tooltip>
  )
}
