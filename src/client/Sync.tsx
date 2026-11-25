import { useEffect, useRef, useState, type Dispatch } from 'react'
import type { Game, Page } from '../preferences.js'
import { ActionDialog, GamePicker } from './Actions.js'
import { accountName, type Translate } from './copy.js'
import type { DemoAccount } from './demo.js'
import {
  gameSyncSources,
  sampleLinkAccess,
  sampleLinks,
  sampleMiyousheAccess,
  type AccountSync,
  type DemoEvent,
  type SyncPrompt,
  type SyncSource,
  type SyncTask,
} from './demo-sync.js'

export type StartSync = (source: SyncSource, changeRole?: boolean) => void

export function SyncSources({
  t,
  sources,
  onStart,
  account = false,
}: {
  t: Translate
  sources: readonly SyncSource[]
  onStart: StartSync
  account?: boolean
}) {
  return (
    <div className="gh-toolbar">
      {sources.map((source) => (
        <button
          key={source}
          type="button"
          className={source === sources[0] ? 'gh-primary' : undefined}
          onClick={() => onStart(source)}
        >
          {t(`sync.action.${source}`)}
        </button>
      ))}
      {account && sources.includes('miyoushe') && (
        <button type="button" onClick={() => onStart('miyoushe', true)}>
          {t('sync.changeRole')}
        </button>
      )}
    </div>
  )
}

export function SyncPanel({
  t,
  page,
  games,
  account,
  sync,
  initialGame,
  onStart,
}: {
  t: Translate
  page: Page
  games: readonly Game[]
  account: DemoAccount | undefined
  sync: AccountSync | undefined
  initialGame: Game | undefined
  onStart: StartSync
}) {
  const [game, setGame] = useState<Game | undefined>(initialGame)

  if (page === 'overview') {
    const resolved = game ?? (games.length === 1 ? games[0] : undefined)
    return (
      <>
        {initialGame === undefined && games.length > 1 && (
          <GamePicker t={t} game={resolved} options={games} onChange={setGame} />
        )}
        {resolved && <SyncSources t={t} sources={gameSyncSources[resolved]} onStart={onStart} />}
      </>
    )
  }

  const sources = gameSyncSources[page]
  const fallback = sources[0]
  return (
    <>
      {account && <SyncAccount t={t} account={account} sync={sync} fallback={fallback} />}
      <SyncSources t={t} sources={sources} onStart={onStart} account={account !== undefined} />
    </>
  )
}

function SyncAccount({
  t,
  account,
  sync,
  fallback,
}: {
  t: Translate
  account: DemoAccount
  sync: AccountSync | undefined
  fallback: SyncSource | undefined
}) {
  const last = sync?.lastSuccess
  const name = accountName(t, account)
  return (
    <div className="gh-sync-account">
      <strong>{name}</strong>
      {name !== account.uid && (
        <span className="gh-muted">{t('account.uid', { uid: account.uid })}</span>
      )}
      <span className="gh-muted">
        {t('account.owner', { player: t(`player.${account.player}`) })}
      </span>
      {last ? (
        <span className="gh-muted">
          {t('sync.lastSuccess', {
            source: t(`sync.source.${last.source}`),
            date: new Date(last.at).toLocaleString([], {
              dateStyle: 'short',
              timeStyle: 'short',
            }),
          })}
        </span>
      ) : fallback ? (
        <span className="gh-muted">
          {t('sync.nextSource', { source: t(`sync.source.${fallback}`) })}
        </span>
      ) : null}
    </div>
  )
}

export function SyncPromptCard({
  t,
  prompt,
  dispatch,
  onClose,
}: {
  t: Translate
  prompt: SyncPrompt
  dispatch: Dispatch<DemoEvent>
  onClose: () => void
}) {
  const { request } = prompt
  const blocked = prompt.step === 'blocked'
  return (
    <ActionDialog
      title={t(prompt.step === 'role' ? 'sync.chooseRole' : `sync.action.${request.source}`)}
      focusOn={`${request.id}:${prompt.step}`}
      closeLabel={t(blocked ? 'close' : 'cancel')}
      onClose={() => (blocked ? onClose() : dispatch({ type: 'cancel' }))}
      onEscape={onClose}
    >
      {prompt.step === 'input' &&
        (request.source === 'miyoushe' ? (
          <>
            <p className="gh-muted">{t('sync.auth.hint')}</p>
            <div className="gh-toolbar">
              <button
                type="button"
                className="gh-primary"
                onClick={() => dispatch({ type: 'authorize', access: sampleMiyousheAccess(true) })}
              >
                {t('sync.auth.multiple')}
              </button>
              <button
                type="button"
                onClick={() => dispatch({ type: 'authorize', access: sampleMiyousheAccess(false) })}
              >
                {t('sync.auth.single')}
              </button>
            </div>
          </>
        ) : (
          <SampleLinkForm
            t={t}
            onSubmit={(link) => dispatch({ type: 'authorize', access: sampleLinkAccess(link) })}
          />
        ))}
      {prompt.step === 'identify' && (
        <p className="gh-sync-status" data-state={prompt.step} role="status">
          {t('sync.identifying')}
        </p>
      )}
      {prompt.step === 'role' && (
        <div className="gh-role-list">
          {prompt.access.roles.map(({ uid, region }) => (
            <button key={uid} type="button" onClick={() => dispatch({ type: 'select-role', uid })}>
              <strong>{t('account.uid', { uid })}</strong>
              <span className="gh-muted">{t(`sync.region.${region}`)}</span>
            </button>
          ))}
        </div>
      )}
      {prompt.step === 'blocked' && (
        <>
          <p className="gh-sync-status" data-state="failed" role="status">
            {t(`sync.${prompt.reason}`)}
          </p>
          <button
            className="gh-retry"
            type="button"
            onClick={() => dispatch({ type: 'retry-input' })}
          >
            {t('sync.retry')}
          </button>
        </>
      )}
    </ActionDialog>
  )
}

function SampleLinkForm({ t, onSubmit }: { t: Translate; onSubmit: (link: string) => void }) {
  const input = useRef<HTMLInputElement>(null)

  function fillLink(link: string) {
    if (!input.current) return
    input.current.value = link
    input.current.focus()
  }

  return (
    <form
      className="gh-link-form"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit(input.current?.value ?? '')
      }}
    >
      <p className="gh-muted">{t('sync.link.hint')}</p>
      <label className="gh-field">
        <span>{t('sync.link.label')}</span>
        <input
          ref={input}
          type="url"
          required
          autoComplete="off"
          spellCheck={false}
          placeholder={sampleLinks.normal}
        />
      </label>
      <div className="gh-toolbar">
        <button type="submit" className="gh-primary">
          {t('sync.link.submit')}
        </button>
        <button type="button" onClick={() => fillLink(sampleLinks.normal)}>
          {t('sync.link.fill')}
        </button>
        <button type="button" onClick={() => fillLink(sampleLinks.interrupted)}>
          {t('sync.link.interrupt')}
        </button>
      </div>
    </form>
  )
}

export function SyncTaskTimer({
  task,
  dispatch,
}: {
  task: SyncTask
  dispatch: Dispatch<DemoEvent>
}) {
  useEffect(() => {
    const timer = setTimeout(
      () => dispatch({ type: 'advance', id: task.request.id, at: new Date().toISOString() }),
      task.step === 'identify' ? 300 : 650,
    )
    return () => clearTimeout(timer)
  }, [dispatch, task])

  return null
}
