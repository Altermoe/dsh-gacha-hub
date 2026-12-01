import { useCallback, useEffect, useId, useState } from 'react'
import { GachaError, type HubCall } from '../bridge.js'
import type { DiagnosticEntry, DiagnosticLogSnapshot } from '../diagnostics.js'
import { useRequest } from './bridge.js'
import { pageName, type Translate } from './copy.js'
import { Button } from './ui/Button.js'

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'medium' })

export function DiagnosticsPanel({ t, call }: { t: Translate; call: HubCall }) {
  const headingId = useId()
  const startRequest = useRequest()
  const [snapshot, setSnapshot] = useState<DiagnosticLogSnapshot>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<'unavailable' | 'hostOutdated'>()
  const [copyState, setCopyState] = useState<'copied' | 'manual'>()

  const load = useCallback(() => {
    const signal = startRequest()
    void call('diagnostic-log', null, signal)
      .then(
        (result) => {
          if (signal.aborted) return
          setSnapshot(result)
          setError(undefined)
        },
        (error: unknown) => {
          if (signal.aborted) return
          setError(
            error instanceof GachaError && error.code === 'invalid-request'
              ? 'hostOutdated'
              : 'unavailable',
          )
        },
      )
      .finally(() => {
        if (!signal.aborted) setLoading(false)
      })
  }, [call, startRequest])

  useEffect(() => {
    load()
  }, [load])

  function refresh() {
    setLoading(true)
    setError(undefined)
    setCopyState(undefined)
    load()
  }

  async function copyJson() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2))
      setCopyState('copied')
    } catch {
      setCopyState('manual')
    }
  }

  return (
    <section className="gh-main" aria-labelledby={headingId}>
      <header className="gh-header">
        <h1 className="gh-card-title" id={headingId}>
          {t('logs.title')}
        </h1>
        <div className="gh-toolbar">
          <Button disabled={loading} onClick={refresh}>
            {t('logs.refresh')}
          </Button>
          <Button disabled={loading || !snapshot?.entries.length} onClick={() => void copyJson()}>
            {t('logs.copy')}
          </Button>
        </div>
      </header>
      <div className="gh-scroll">
        <div className="gh-layout gh-page">
          {loading && (
            <p role="status" className="gh-muted">
              {t('logs.loading')}
            </p>
          )}
          {error && (
            <p role="alert" data-tone="error" className="gh-status">
              {t(`logs.${error}`)}
            </p>
          )}
          {copyState === 'copied' && (
            <p role="status" data-tone="success" className="gh-status">
              {t('logs.copied')}
            </p>
          )}
          {copyState === 'manual' && (
            <label className="gh-field">
              <span className="gh-label">{t('logs.manualCopy')}</span>
              <textarea
                className="gh-log-json"
                readOnly
                rows={6}
                spellCheck={false}
                value={JSON.stringify(snapshot, null, 2)}
                onFocus={(event) => event.currentTarget.select()}
              />
            </label>
          )}
          {snapshot && (
            <>
              <p className="gh-muted">
                {snapshot.entries.length
                  ? t('logs.retained', { count: snapshot.entries.length, limit: snapshot.limit })
                  : t('logs.empty')}
              </p>
              {!!snapshot.entries.length && <DiagnosticEntries t={t} entries={snapshot.entries} />}
            </>
          )}
        </div>
      </div>
    </section>
  )
}

export function DiagnosticEntries({
  t,
  entries,
}: {
  t: Translate
  entries: readonly DiagnosticEntry[]
}) {
  return (
    <ul className="gh-log-list">
      {entries.map((entry) => (
        <li key={entry.id} className="gh-log-entry">
          <div className="gh-log-meta">
            <time dateTime={entry.startedAt} title={entry.startedAt}>
              {timeFormat.format(new Date(entry.startedAt))}
            </time>
            <span>{t(`logs.kind.${entry.kind}`)}</span>
            <span className="gh-log-outcome" data-outcome={entry.outcome}>
              {t(`logs.outcome.${entry.outcome}`)}
            </span>
          </div>
          <code className="break-all text-sm font-medium text-ink">
            {entry.kind === 'operation' ? entry.operation : `${entry.method} ${entry.endpoint}`}
          </code>
          <div className="gh-log-meta">
            {entry.kind === 'operation' ? (
              <>
                {entry.context?.game && <span>{pageName(t, entry.context.game)}</span>}
                {entry.context?.mode && <span>{t(`refresh.${entry.context.mode}`)}</span>}
                {entry.context?.action && <code>{entry.context.action}</code>}
                {entry.context?.method && <code>{entry.context.method}</code>}
              </>
            ) : (
              <>
                {entry.httpStatus !== undefined && (
                  <span>{t('logs.http', { code: entry.httpStatus })}</span>
                )}
                {entry.retcode !== undefined && (
                  <span>{t('logs.retcode', { code: entry.retcode })}</span>
                )}
              </>
            )}
            {entry.errorCode && <code>{entry.errorCode}</code>}
            {entry.durationMs !== undefined && (
              <span>{t('logs.duration', { ms: entry.durationMs })}</span>
            )}
            <span className="break-all">{t('logs.correlation', { id: entry.operationId })}</span>
          </div>
        </li>
      ))}
    </ul>
  )
}
