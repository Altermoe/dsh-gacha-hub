import { useEffect, useRef, type Dispatch, type Ref } from 'react'
import { ActionCard } from './Actions.js'
import { accountName, formatCount, type Translate } from './copy.js'
import type { DemoAccount } from './demo.js'
import {
  sampleLinkAccess,
  sampleLinks,
  sampleMiyousheAccess,
  type AccountSync,
  type DemoEvent,
  type SyncPrompt,
  type SyncSource,
  type SyncTask,
} from './demo-sync.js'

export type StartSync = (
  source: SyncSource,
  opener: HTMLButtonElement,
  changeRole?: boolean,
) => void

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
      {sources.map((source, index) => (
        <button
          key={source}
          type="button"
          className={index === 0 && !account ? 'gh-primary' : undefined}
          onClick={(event) => onStart(source, event.currentTarget)}
        >
          {t(`sync.action.${source}`)}
        </button>
      ))}
      {account && sources.includes('miyoushe') && (
        <button type="button" onClick={(event) => onStart('miyoushe', event.currentTarget, true)}>
          {t('sync.changeRole')}
        </button>
      )}
    </div>
  )
}

export function AccountSummary({
  t,
  account,
  sources,
  sync,
  heading,
  onStart,
  onRetry,
}: {
  t: Translate
  account: DemoAccount
  sources: readonly SyncSource[]
  sync: AccountSync | undefined
  heading: Ref<HTMLHeadingElement>
  onStart: StartSync
  onRetry: () => void
}) {
  const name = accountName(t, account)
  const date = sync?.lastSuccess?.at
  const source = sync?.lastSuccess?.source ?? sources[0]
  const status = sync?.status
  const uid = t('account.uid', { uid: account.uid })
  const hasAlias = name !== account.uid

  return (
    <section className="gh-card gh-account-summary" data-game={account.game}>
      <div>
        <h2 ref={heading} tabIndex={-1}>
          {hasAlias ? name : uid}
        </h2>
        <div className="gh-account-meta gh-muted">
          {hasAlias && <span>{uid}</span>}
          <span>{t('account.owner', { player: t(`player.${account.player}`) })}</span>
        </div>
      </div>
      {source && (
        <div className="gh-account-sync">
          <p className="gh-muted">
            {date
              ? t('sync.lastSuccess', {
                  source: t(`sync.source.${source}`),
                  date: new Date(date).toLocaleString([], {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  }),
                })
              : t('sync.nextSource', { source: t(`sync.source.${source}`) })}
          </p>
          <div className="gh-account-sync-actions">
            <button
              type="button"
              className={status?.step === 'failed' ? undefined : 'gh-primary'}
              disabled={status?.step === 'fetch'}
              onClick={(event) => onStart(source, event.currentTarget)}
            >
              {t('sync.now')}
            </button>
            <details className="gh-source-menu">
              <summary>{t('sync.changeSource')}</summary>
              <SyncSources t={t} sources={sources} onStart={onStart} account />
            </details>
          </div>
        </div>
      )}
      <p className="gh-sync-status" data-state={status?.step} role="status">
        {status?.step === 'fetch' && t('sync.fetching')}
        {status?.step === 'done' &&
          t('sync.result', {
            added: formatCount(status.added),
            duplicates: formatCount(status.duplicates),
          })}
        {status?.step === 'failed' &&
          t('sync.failed', { source: t(`sync.source.${status.source}`) })}
      </p>
      {status?.step === 'failed' && (
        <button className="gh-primary gh-retry" type="button" onClick={onRetry}>
          {t('sync.retry')}
        </button>
      )}
    </section>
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
    <ActionCard
      title={t(prompt.step === 'role' ? 'sync.chooseRole' : `sync.action.${request.source}`)}
      focusOn={`${request.id}:${prompt.step}`}
      closeLabel={t(blocked ? 'close' : 'cancel')}
      onClose={() => (blocked ? onClose() : dispatch({ type: 'cancel' }))}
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
    </ActionCard>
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
