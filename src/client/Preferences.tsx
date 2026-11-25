import { useState } from 'react'
import {
  defaultHistoryLimit,
  defaultPage,
  historyLimitRange,
  pages,
  type Page,
} from '../preferences.js'
import { pageName, type Translate } from './copy.js'
import { Button } from './ui/Button.js'
import { Select } from './ui/Select.js'
import { TextField } from './ui/TextField.js'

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
      className="gh-scope grid max-w-[360px] gap-3 rounded-lg border-[0.5px] border-line-strong bg-surface p-4"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <fieldset className="min-w-0 border-0 p-0" disabled={!writable || saving}>
        <legend className="mb-2 p-0 text-md font-semibold text-ink">{t('config.title')}</legend>
        <div className="grid gap-3">
          <Select
            label={t('config.defaultPage')}
            value={current.page}
            options={pages.map((page) => ({ value: page, label: pageName(t, page) }))}
            onChange={(page) => {
              setResult(undefined)
              setDraft({ ...current, page })
            }}
          />
          <TextField
            label={t('config.historyLimit')}
            type="number"
            min={historyLimitRange.min}
            max={historyLimitRange.max}
            step={1}
            required
            value={current.limit}
            error={
              valid
                ? undefined
                : t('config.limitHint', {
                    min: historyLimitRange.min,
                    max: historyLimitRange.max,
                  })
            }
            onChange={(limit) => {
              setResult(undefined)
              setDraft({ ...current, limit })
            }}
          />
          <Button
            variant="primary"
            type="submit"
            className="justify-self-start"
            disabled={!changed || !valid}
          >
            {t('config.save')}
          </Button>
        </div>
      </fieldset>
      <p role="status" className="text-xs text-soft">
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
