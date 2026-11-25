import type { Game } from '../preferences.js'
import { accountLabel, formatCount, pageName, type Translate } from './copy.js'
import { months, summarizeOverview, type DemoDraw } from './demo.js'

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
          <dt>{label}</dt>
          <dd>{typeof value === 'number' ? formatCount(value) : value}</dd>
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
          <div className="gh-bar-label">
            <span>{label}</span>
            <strong>{formatCount(count)}</strong>
          </div>
          <div className="gh-track" aria-hidden="true">
            <span style={{ width: `${(count / max) * 100}%` }} />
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
      <div className="gh-chart-grid">
        <section className="gh-card">
          <h2>{t('comparison')}</h2>
          <Bars
            rows={summaries.map(({ game, count }) => ({ game, count, label: pageName(t, game) }))}
          />
        </section>
        <section className="gh-card">
          <h2>{t('trend')}</h2>
          <ul className="gh-months">
            {timeline.map(({ month, counts, total }) => (
              <li key={month}>
                <strong>{formatCount(total)}</strong>
                <div className="gh-column" aria-hidden="true">
                  {counts.map(({ game, count }) => (
                    <span
                      key={game}
                      data-game={game}
                      style={{ height: `${(count / monthMax) * 100}%` }}
                    />
                  ))}
                </div>
                <span>{t(`month.${month}`)}</span>
                {summaries.length > 1 && (
                  <span className="gh-visually-hidden">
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
                <li key={game} data-game={game}>
                  <span className="gh-dot" aria-hidden="true" />
                  {pageName(t, game)}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <section className="gh-card">
        <h2>{t('resources')}</h2>
        <p className="gh-muted">{t('resources.caption')}</p>
        <dl className="gh-resource-list">
          {summaries.map(({ game, resources }) => (
            <div key={game} data-game={game}>
              <dt>
                <span className="gh-dot" aria-hidden="true" />
                {pageName(t, game)}
              </dt>
              <dd>
                <strong>{formatCount(resources)}</strong> {t(`currency.${game}`)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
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
      <section className="gh-card" data-game={game}>
        <h2>{t('pools')}</h2>
        <Bars
          rows={(['featured', 'standard'] as const).map((pool) => ({
            game,
            label: t(`pool.${pool}`),
            count: draws.filter((draw) => draw.pool === pool).length,
          }))}
        />
      </section>
      <section className="gh-card" data-game={game}>
        <h2>{t('history')}</h2>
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
            <li key={`${account.id}:${id}`}>
              <div className="gh-history-main">
                <strong>{t(`item.${item}`)}</strong>
                <span className="gh-muted">
                  {t(`pool.${pool}`)}
                  {showAccount && ` · ${accountLabel(t, account)}`}
                </span>
              </div>
              <div className="gh-history-side">
                <span className="gh-rarity" data-rarity={rarity}>
                  {t('rarity', { rarity })}
                </span>
                <time className="gh-muted" dateTime={date}>
                  {date}
                </time>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
