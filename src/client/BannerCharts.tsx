import { useState } from 'react'
import type { Game } from '../preferences.js'
import { lossRate, pityLimit, type EventResult, type PoolStats } from './chart-stats.js'
import {
  accountLabel,
  featuredLabel,
  fiveStarName,
  formatCount,
  poolName,
  type Translate,
} from './copy.js'
import { DrawItemIcon, HistoryPages } from './DrawHistory.js'
import { paginateHistory } from './history.js'
import { resolveDrawItemIcon } from './item-icons.js'
import { Card } from './ui/Card.js'
import { Checkbox } from './ui/Checkbox.js'

const drawDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'short' })

export const formatRate = new Intl.NumberFormat('en', {
  style: 'percent',
  maximumFractionDigits: 1,
}).format

interface ChartProps {
  t: Translate
  game: Game
  pools: readonly PoolStats[]
}

export function LossRates({ t, game, pools }: ChartProps) {
  return (
    <Card title={t('charts.lossRate')}>
      {pools.length === 0 && <p className="gh-muted">{t('charts.noEvents')}</p>}
      <ul className="grid gap-3">
        {pools.map((row) => {
          const rate = lossRate(row)
          const excluded = row.unknown + row.uncertain
          return (
            <li key={row.pool} className="grid gap-1.5 tabular-nums">
              <div className="gh-stat-line">
                <strong className="font-medium">{poolName(t, game, row.pool)}</strong>
                <span className="text-xs text-soft">
                  {rate === undefined
                    ? t('charts.noSample')
                    : t('charts.lossSample', {
                        lost: formatCount(row.lost),
                        total: formatCount(row.won + row.lost),
                      })}
                </span>
                <strong className="text-xl font-semibold">
                  {rate === undefined ? '—' : formatRate(rate)}
                </strong>
              </div>
              <div className="flex h-2 overflow-hidden rounded-full bg-control" aria-hidden="true">
                <span className="bg-warn" style={{ flexGrow: row.lost }} />
                <span className="bg-success" style={{ flexGrow: row.won }} />
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-soft">
                <span className="gh-legend-item">
                  <span className="gh-dot text-warn" aria-hidden="true" />
                  {t('charts.lost')} {formatCount(row.lost)}
                </span>
                <span className="gh-legend-item">
                  <span className="gh-dot text-success" aria-hidden="true" />
                  {t('charts.won')} {formatCount(row.won)}
                </span>
                <span>
                  {t('charts.guaranteed')} {formatCount(row.guaranteed)}
                </span>
                {excluded > 0 && (
                  <span>{t('charts.excluded', { count: formatCount(excluded) })}</span>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      <details className="gh-muted mt-1 border-t border-line pt-2">
        <summary className="w-fit cursor-pointer rounded-xs font-medium">
          {t('charts.ruleTitle')}
        </summary>
        <p className="mt-1.5">{t('charts.rule')}</p>
        <p className="mt-1.5">{t(`charts.rule.${game}`)}</p>
      </details>
    </Card>
  )
}

function EventRow({
  t,
  result,
  cap,
  showAccount,
}: {
  t: Translate
  result: EventResult
  cap: number
  showAccount: boolean
}) {
  const { draw, banner, outcome, pulls, partial } = result
  const { account, itemId, name } = draw
  const icon = resolveDrawItemIcon(account.game, itemId, name)
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5 py-2.5" data-outcome={outcome}>
      <DrawItemIcon src={icon?.src} fallback={icon?.fallback} />
      <div className="grid min-w-0 gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <strong className="text-sm font-semibold [overflow-wrap:anywhere]">
            {name || (itemId ? fiveStarName(t, account.game, itemId) : t('history.unknownItem'))}
          </strong>
          <span className="gh-outcome" data-outcome={outcome}>
            {t(`charts.${outcome}`)}
          </span>
          <time className="text-xs text-soft tabular-nums" dateTime={draw.time}>
            {drawDate.format(new Date(draw.time))}
          </time>
          <strong className="ml-auto text-sm font-semibold tabular-nums">
            {pulls === undefined ? (
              t('charts.gap')
            ) : (
              <>
                {partial && '≥ '}
                {t('drawCount', { count: formatCount(pulls) })}
              </>
            )}
          </strong>
        </div>
        <div className="flex h-1.5 overflow-hidden rounded-full bg-control" aria-hidden="true">
          <span
            className="gh-interval"
            data-outcome={outcome}
            style={{ width: `${((pulls ?? 0) / cap) * 100}%` }}
          />
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs text-soft [overflow-wrap:anywhere]">
          <span>
            {banner ? featuredLabel(t, account.game, banner.featured) : t('charts.noBanner')}
            {banner && outcome === 'unknown' && ` · ${t('charts.noItem')}`}
          </span>
          {showAccount && <span>{accountLabel(t, account)}</span>}
          {banner && (
            <span className="tabular-nums">
              {banner.start.slice(0, 10)} – {banner.end.slice(0, 10)}
            </span>
          )}
        </div>
      </div>
    </li>
  )
}

export function EventTimeline({
  t,
  game,
  pools,
  showAccount,
  pageSize,
}: ChartProps & {
  showAccount: boolean
  pageSize: number
}) {
  const [selection, setSelection] = useState<string>()
  const [onlyLosses, setOnlyLosses] = useState(false)
  const [requestedPage, setPage] = useState(1)
  const current = pools.find(({ pool }) => pool === selection) ?? pools[0]
  if (!current) return null
  const cap = pityLimit(current.pool)
  const results = onlyLosses
    ? current.results.filter(({ outcome }) => outcome === 'lost')
    : current.results
  const { items, page, pageCount } = paginateHistory(results, requestedPage, pageSize)

  return (
    <Card title={t('charts.timeline')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="gh-filters" role="group" aria-label={t('history.pool')}>
          {pools.map(({ pool }) => (
            <button
              key={pool}
              type="button"
              className="gh-chip"
              aria-pressed={pool === current.pool}
              onClick={() => {
                setSelection(pool)
                setPage(1)
              }}
            >
              {poolName(t, game, pool)}
            </button>
          ))}
        </div>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm">
          <Checkbox
            checked={onlyLosses}
            onChange={(checked) => {
              setOnlyLosses(checked)
              setPage(1)
            }}
          />
          {t('charts.onlyLosses')}
        </label>
      </div>
      <p className="gh-muted">{t('charts.distance', { cap })}</p>
      {items.length === 0 && (
        <p className="gh-note" role="status">
          {t('charts.noLosses')}
        </p>
      )}
      <ol className="gh-history">
        {items.map((result) => (
          <EventRow
            key={`${result.draw.account.id}:${result.draw.id}`}
            t={t}
            result={result}
            cap={cap}
            showAccount={showAccount}
          />
        ))}
      </ol>
      <HistoryPages
        t={t}
        label={t('charts.pages')}
        page={page}
        pageCount={pageCount}
        onChange={setPage}
      />
    </Card>
  )
}
