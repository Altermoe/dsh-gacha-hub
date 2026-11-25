import type { Game } from '../preferences.js'
import { accountLabel, formatCount, pageName, type Translate } from './copy.js'
import { months, summarizeOverview, type DemoDraw } from './demo.js'
import { Card } from './ui/Card.js'

interface Metric {
  label: string
  value: number | string
  hint?: string
}

function Metrics({ items }: { items: readonly Metric[] }) {
  return (
    <dl className="gh-metrics">
      {items.map(({ label, value, hint }) => (
        <div className="gh-metric" key={label}>
          <dt className="gh-metric-label">{label}</dt>
          <dd className="gh-metric-value">
            {typeof value === 'number' ? formatCount(value) : value}
          </dd>
          {hint && <dd className="gh-metric-hint">{hint}</dd>}
        </div>
      ))}
    </dl>
  )
}

function Bars({ rows }: { rows: readonly { label: string; count: number; game: Game }[] }) {
  const max = Math.max(1, ...rows.map((row) => row.count))
  return (
    <ul className="gh-bars">
      {rows.map(({ label, count, game }) => (
        <li key={label} data-game={game}>
          <div className="gh-bar-head">
            <span className="truncate">{label}</span>
            <strong className="font-semibold tabular-nums">{formatCount(count)}</strong>
          </div>
          <div className="gh-track" aria-hidden="true">
            <span className="gh-track-fill" style={{ width: `${(count / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

export function Overview({
  t,
  draws,
  selectedGames,
}: {
  t: Translate
  draws: readonly DemoDraw[]
  selectedGames: readonly Game[]
}) {
  const summaries = summarizeOverview(draws, selectedGames)
  const gameCount = summaries.filter(({ count }) => count > 0).length
  const priced = summaries.filter(({ value }) => value !== undefined)
  const price = priced.reduce((sum, { value }) => sum + (value ?? 0), 0)
  const timeline = months.map((month, index) => {
    const counts = summaries.map(({ game, trend }) => ({ game, count: trend[index] ?? 0 }))
    return { month, counts, total: counts.reduce((sum, { count }) => sum + count, 0) }
  })
  const monthMax = Math.max(1, ...timeline.map(({ total }) => total))

  return (
    <>
      <Metrics
        items={[
          { label: t('draws'), value: draws.length },
          { label: t('gameCount'), value: gameCount },
          {
            label: t('value'),
            value: priced.length ? t('value.amount', { amount: formatCount(price) }) : '—',
            hint: priced.length
              ? t('value.coverage', { priced: priced.length, total: gameCount })
              : t('value.none'),
          },
        ]}
      />
      <div className="grid gap-2 @[720px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title={t('comparison')}>
          <Bars
            rows={summaries.map(({ game, count }) => ({ game, count, label: pageName(t, game) }))}
          />
        </Card>
        <Card title={t('trend')}>
          <ul className="gh-months">
            {timeline.map(({ month, counts, total }) => (
              <li key={month} className="gh-month">
                <strong className="text-sm font-semibold text-ink tabular-nums">
                  {formatCount(total)}
                </strong>
                <div className="gh-column" aria-hidden="true">
                  {counts.map(({ game, count }) => (
                    <span
                      key={game}
                      data-game={game}
                      className="bg-tint"
                      style={{ height: `${(count / monthMax) * 100}%` }}
                    />
                  ))}
                </div>
                <span>{t(`month.${month}`)}</span>
                {summaries.length > 1 && (
                  <span className="sr-only">
                    {counts
                      .map(({ game, count }) => `${pageName(t, game)} ${t('drawCount', { count })}`)
                      .join(' · ')}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {summaries.length > 1 && (
            <ul className="gh-legend">
              {summaries.map(({ game }) => (
                <li key={game} data-game={game} className="gh-legend-item">
                  <span className="gh-dot" aria-hidden="true" />
                  {pageName(t, game)}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <Card title={t('resources')}>
        <p className="gh-muted">{t('resources.caption')}</p>
        <dl className="grid gap-2">
          {summaries.map(({ game, resources }) => (
            <div key={game} data-game={game} className="gh-resource-row">
              <dt className="inline-flex items-center gap-1.5">
                <span className="gh-dot" aria-hidden="true" />
                {pageName(t, game)}
              </dt>
              <dd>
                <strong className="font-semibold tabular-nums">{formatCount(resources)}</strong>{' '}
                {t(`currency.${game}`)}
              </dd>
            </div>
          ))}
        </dl>
      </Card>
    </>
  )
}

export function GameDetails({
  t,
  game,
  accountCount,
  draws,
  historyLimit,
}: {
  t: Translate
  game: Game
  accountCount: number
  draws: readonly DemoDraw[]
  historyLimit: number
}) {
  const shown = draws.slice(0, historyLimit)
  const showAccount = new Set(shown.map(({ account }) => account.id)).size > 1
  return (
    <>
      <Metrics
        items={[
          { label: t('draws'), value: draws.length },
          { label: t('topRarity'), value: draws.filter((draw) => draw.rarity === 5).length },
          { label: t('accountCount'), value: accountCount },
        ]}
      />
      <Card title={t('pools')} data-game={game}>
        <Bars
          rows={(['featured', 'standard'] as const).map((pool) => ({
            game,
            label: t(`pool.${pool}`),
            count: draws.filter((draw) => draw.pool === pool).length,
          }))}
        />
      </Card>
      <Card title={t('history')} data-game={game}>
        {draws.length > shown.length && (
          <p className="gh-muted">
            {t('history.limited', {
              shown: formatCount(shown.length),
              total: formatCount(draws.length),
            })}
          </p>
        )}
        <ol className="gh-history">
          {shown.map(({ id, date, item, pool, rarity, account }) => (
            <li key={`${account.id}:${id}`} className="gh-history-row">
              <div className="gh-history-main">
                <strong className="text-sm font-semibold">{t(`item.${item}`)}</strong>
                <span className="text-xs text-soft">
                  {t(`pool.${pool}`)}
                  {showAccount && ` · ${accountLabel(t, account)}`}
                </span>
              </div>
              <div className="gh-history-side">
                <span className="gh-rarity" data-rarity={rarity}>
                  {t('rarity', { rarity })}
                </span>
                <time className="text-xs text-soft tabular-nums" dateTime={date}>
                  {date}
                </time>
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </>
  )
}
