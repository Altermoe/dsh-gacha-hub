import { useState } from 'react'
import {
  defaultHistoryLimit,
  defaultPage,
  historyLimitRange,
  pages,
  type Page,
} from '../preferences.js'
import { pageName, type Translate } from './copy.js'
import css from './panel.css?inline'

type Edit = { op: 'set'; path: string[]; value: string | number }

// The settings form belongs to DSH. The slot passes accepted values and a revision-fenced writer.
interface ConfigForm {
  state: {
    status: 'loading' | 'ready' | 'unavailable'
    value: Record<string, unknown> | undefined
    revision: number | undefined
    writable: boolean
  }
  mutate: (edits: readonly Edit[], revision?: number) => Promise<boolean>
}

export interface PreferencesProps {
  t: Translate
  view: 'summary' | 'page'
  form?: ConfigForm | undefined
}

export function Preferences({ t, form, view }: PreferencesProps) {
  if (view === 'summary') return t('panelDescription')
  if (form?.state.status === 'loading') return <p role="status">{t('config.loading')}</p>
  if (form?.state.status !== 'ready') return <p>{t('config.unavailable')}</p>
  return <PreferencesForm t={t} form={form} />
}

interface Draft {
  page: Page
  limit: string
  revision: number | undefined
}

function PreferencesForm({ t, form }: { t: Translate; form: ConfigForm }) {
  const { value, revision, writable } = form.state
  const acceptedPage = pages.find((page) => page === value?.defaultPage) ?? defaultPage
  const acceptedLimit =
    typeof value?.historyLimit === 'number' ? value.historyLimit : defaultHistoryLimit
  const [draft, setDraft] = useState<Draft>()
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<'config.saved' | 'config.failed'>()
  const current = draft ?? { page: acceptedPage, limit: String(acceptedLimit), revision }
  const limit = Number(current.limit)
  const valid =
    Number.isInteger(limit) && limit >= historyLimitRange.min && limit <= historyLimitRange.max
  const changed = current.page !== acceptedPage || limit !== acceptedLimit

  async function save() {
    if (!draft || !writable || !valid || !changed || saving) return
    const edits: Edit[] = []
    if (draft.page !== acceptedPage)
      edits.push({ op: 'set', path: ['defaultPage'], value: draft.page })
    if (limit !== acceptedLimit) edits.push({ op: 'set', path: ['historyLimit'], value: limit })
    setSaving(true)
    setResult(undefined)
    try {
      const saved = await form.mutate(edits, draft.revision)
      setResult(saved ? 'config.saved' : 'config.failed')
    } catch {
      setResult('config.failed')
    } finally {
      setDraft(undefined)
      setSaving(false)
    }
  }

  return (
    <form
      className="gacha-hub gh-config"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <style>{css}</style>
      <fieldset disabled={!writable || saving}>
        <legend>{t('config.title')}</legend>
        <label className="gh-field">
          <span>{t('config.defaultPage')}</span>
          <select
            value={current.page}
            onChange={(event) => {
              setResult(undefined)
              setDraft({ ...current, page: event.currentTarget.value as Page })
            }}
          >
            {pages.map((page) => (
              <option key={page} value={page}>
                {pageName(t, page)}
              </option>
            ))}
          </select>
        </label>
        <label className="gh-field">
          <span>{t('config.historyLimit')}</span>
          <input
            type="number"
            min={historyLimitRange.min}
            max={historyLimitRange.max}
            step={1}
            required
            value={current.limit}
            onChange={(event) => {
              setResult(undefined)
              setDraft({ ...current, limit: event.currentTarget.value })
            }}
          />
        </label>
        <button className="gh-primary" type="submit" disabled={!changed || !valid}>
          {t('config.save')}
        </button>
      </fieldset>
      <p role="status" className="gh-muted">
        {saving
          ? t('config.saving')
          : result
            ? t(result)
            : !writable
              ? t('config.unavailable')
              : null}
      </p>
    </form>
  )
}
