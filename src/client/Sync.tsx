import { useEffect, useState, type Dispatch } from 'react'
import type { Game, Page } from '../preferences.js'
import { GamePicker } from './Actions.js'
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
import { Button } from './ui/Button.js'
import { Dialog } from './ui/Dialog.js'
import { TextField } from './ui/TextField.js'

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
        <Button
          key={source}
          variant={source === sources[0] ? 'primary' : 'secondary'}
          onClick={() => onStart(source)}
        >
          {t(`sync.action.${source}`)}
        </Button>
      ))}
      {account && sources.includes('miyoushe') && (
        <Button variant="secondary" onClick={() => onStart('miyoushe', true)}>
          {t('sync.changeRole')}
        </Button>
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
      <div className="gh-dialog-stack">
        {initialGame === undefined && games.length > 1 && (
          <GamePicker t={t} game={resolved} options={games} onChange={setGame} />
        )}
        {resolved && <SyncSources t={t} sources={gameSyncSources[resolved]} onStart={onStart} />}
      </div>
    )
  }

  const sources = gameSyncSources[page]
  const fallback = sources[0]
  return (
    <div className="gh-dialog-stack">
      {account && <SyncAccount t={t} account={account} sync={sync} fallback={fallback} />}
      <SyncSources t={t} sources={sources} onStart={onStart} account={account !== undefined} />
    </div>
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
      <strong className="text-sm font-semibold">{name}</strong>
      {name !== account.uid && (
        <span className="text-xs text-soft">{t('account.uid', { uid: account.uid })}</span>
      )}
      <span className="text-xs text-soft">
        {t('account.owner', { player: t(`player.${account.player}`) })}
      </span>
      {last ? (
        <span className="text-xs text-soft">
          {t('sync.lastSuccess', {
            source: t(`sync.source.${last.source}`),
            date: new Date(last.at).toLocaleString([], {
              dateStyle: 'short',
              timeStyle: 'short',
            }),
          })}
        </span>
      ) : fallback ? (
        <span className="text-xs text-soft">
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
    <Dialog
      open
      title={t(prompt.step === 'role' ? 'sync.chooseRole' : `sync.action.${request.source}`)}
      focusKey={`${request.id}:${prompt.step}`}
      closeLabel={t(blocked ? 'close' : 'cancel')}
      onClose={() => (blocked ? onClose() : dispatch({ type: 'cancel' }))}
      onEscape={onClose}
    >
      <div className="gh-dialog-stack">
        {prompt.step === 'input' &&
          (request.source === 'miyoushe' ? (
            <>
              <p className="gh-muted">{t('sync.auth.hint')}</p>
              <div className="gh-toolbar">
                <Button
                  variant="primary"
                  onClick={() =>
                    dispatch({ type: 'authorize', access: sampleMiyousheAccess(true) })
                  }
                >
                  {t('sync.auth.multiple')}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() =>
                    dispatch({ type: 'authorize', access: sampleMiyousheAccess(false) })
                  }
                >
                  {t('sync.auth.single')}
                </Button>
              </div>
            </>
          ) : (
            <SampleLinkForm
              t={t}
              onSubmit={(link) => dispatch({ type: 'authorize', access: sampleLinkAccess(link) })}
            />
          ))}
        {prompt.step === 'identify' && (
          <p className="gh-muted" data-state="identifying" role="status">
            {t('sync.identifying')}
          </p>
        )}
        {prompt.step === 'role' && (
          <div className="gh-transfer-list">
            {prompt.access.roles.map(({ uid, region }) => (
              <button
                key={uid}
                type="button"
                className="gh-role-btn"
                onClick={() => dispatch({ type: 'select-role', uid })}
              >
                <strong className="font-semibold">{t('account.uid', { uid })}</strong>
                <span className="text-xs text-soft">{t(`sync.region.${region}`)}</span>
              </button>
            ))}
          </div>
        )}
        {prompt.step === 'blocked' && (
          <>
            <p className="text-sm text-danger" role="status">
              {t(`sync.${prompt.reason}`)}
            </p>
            <Button
              variant="secondary"
              className="justify-self-start"
              onClick={() => dispatch({ type: 'retry-input' })}
            >
              {t('sync.retry')}
            </Button>
          </>
        )}
      </div>
    </Dialog>
  )
}

function SampleLinkForm({ t, onSubmit }: { t: Translate; onSubmit: (link: string) => void }) {
  const [link, setLink] = useState('')

  return (
    <form
      className="gh-link-form"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit(link)
      }}
    >
      <p className="gh-muted">{t('sync.link.hint')}</p>
      <TextField
        label={t('sync.link.label')}
        value={link}
        type="url"
        required
        autoComplete="off"
        spellCheck={false}
        placeholder={sampleLinks.normal}
        onChange={setLink}
      />
      <div className="gh-toolbar">
        <Button variant="primary" type="submit">
          {t('sync.link.submit')}
        </Button>
        <Button variant="secondary" onClick={() => setLink(sampleLinks.normal)}>
          {t('sync.link.fill')}
        </Button>
        <Button variant="secondary" onClick={() => setLink(sampleLinks.interrupted)}>
          {t('sync.link.interrupt')}
        </Button>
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
