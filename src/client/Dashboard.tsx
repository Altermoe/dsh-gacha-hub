import * as Tabs from '@radix-ui/react-tabs'
import { useState, type ReactNode } from 'react'
import type { Game } from '../preferences.js'
import { EventTimeline, LossRates, formatRate } from './BannerCharts.js'
import { summarizeGame } from './chart-stats.js'
import { formatCount, pageName, poolName, type Translate } from './copy.js'
import { DrawHistory } from './DrawHistory.js'
import { Card } from './ui/Card.js'
import { summarizeOverview, type Draw } from './view.js'

const monthFormat = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short' })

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
        <li key={label} data-series={game}>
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
  accountCount,
}: {
  t: Translate
  draws: readonly Draw[]
  selectedGames: readonly Game[]
  accountCount: number
}) {
  const { totals, timeline } = summarizeOverview(draws, selectedGames)
  const gameCount = totals.filter(({ count }) => count > 0).length
  const monthMax = Math.max(1, ...timeline.map(({ total }) => total))

  return (
    <>
      <Metrics
        items={[
          { label: t('draws'), value: draws.length },
          { label: t('gameCount'), value: gameCount },
          { label: t('accountCount'), value: accountCount },
        ]}
      />
      <div className="grid gap-2 @[720px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title={t('comparison')}>
          <Bars
            rows={totals.map(({ game, count }) => ({ game, count, label: pageName(t, game) }))}
          />
        </Card>
        <Card title={t('trend')}>
          <ul className="gh-months">
            {timeline.map(({ date, counts, total }) => (
              <li key={date.getTime()} className="gh-month">
                <strong className="text-sm font-semibold text-ink tabular-nums">
                  {formatCount(total)}
                </strong>
                <div className="gh-column" aria-hidden="true">
                  {counts.map(({ game, count }) => (
                    <span
                      key={game}
                      data-series={game}
                      className="bg-chart"
                      style={{ height: `${(count / monthMax) * 100}%` }}
                    />
                  ))}
                </div>
                <span>{monthFormat.format(date)}</span>
                {totals.length > 1 && (
                  <span className="sr-only">
                    {counts
                      .map(({ game, count }) => `${pageName(t, game)} ${t('drawCount', { count })}`)
                      .join(' · ')}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {totals.length > 1 && (
            <ul className="gh-legend">
              {totals.map(({ game }) => (
                <li key={game} data-series={game} className="gh-legend-item">
                  <span className="gh-dot text-chart" aria-hidden="true" />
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
          {totals.map(({ game, count }) => (
            <div key={game} data-series={game} className="gh-resource-row">
              <dt className="inline-flex items-center gap-1.5">
                <span className="gh-dot text-chart" aria-hidden="true" />
                {pageName(t, game)}
              </dt>
              <dd>
                <strong className="font-semibold tabular-nums">{formatCount(count * 160)}</strong>{' '}
                {t(`currency.${game}`)}
              </dd>
            </div>
          ))}
        </dl>
      </Card>
    </>
  )
}

interface GameDataProps {
  t: Translate
  game: Game
  accountCount: number
  draws: readonly Draw[]
}

export function GameCharts({
  t,
  game,
  accountCount,
  draws,
  historyLimit,
}: GameDataProps & { historyLimit: number }) {
  if (draws.length === 0) {
    return (
      <Card data-game={game}>
        <p className="gh-muted">{t('charts.empty')}</p>
      </Card>
    )
  }

  const { pools, fiveStars, missingRank } = summarizeGame(draws)
  const events = pools.filter(({ results }) => results.length > 0)
  return (
    <>
      <Metrics
        items={[
          { label: t('draws'), value: draws.length },
          {
            label: t('topRarity'),
            value: fiveStars,
            hint: missingRank
              ? t('history.missingRank')
              : t('charts.fiveRate', { rate: formatRate(fiveStars / draws.length) }),
          },
          { label: t('accountCount'), value: accountCount },
        ]}
      />
      <div className="grid gap-2.5 @[680px]:grid-cols-2">
        <LossRates t={t} game={game} pools={events} />
        <Card title={t('pools')} data-game={game}>
          <ul className="gh-bars">
            {pools.map(({ pool, count, fiveStars }) => (
              <li key={pool} data-series={game}>
                <div className="gh-stat-line">
                  <span>{poolName(t, game, pool)}</span>
                  <span className="text-xs text-soft tabular-nums">
                    {t('charts.poolTotal', {
                      count: formatCount(count),
                      stars: formatCount(fiveStars),
                    })}
                  </span>
                  <strong className="font-semibold tabular-nums">
                    {formatRate(count / draws.length)}
                  </strong>
                </div>
                <div className="gh-track" aria-hidden="true">
                  <span
                    className="gh-track-fill"
                    style={{ width: `${(count / draws.length) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <EventTimeline
        t={t}
        game={game}
        pools={events}
        showAccount={accountCount > 1}
        pageSize={historyLimit}
      />
    </>
  )
}

export function GameDetails({
  t,
  game,
  accountCount,
  draws,
  historyLimit,
  historyKey,
  emptyHistory,
}: GameDataProps & {
  historyLimit: number
  historyKey?: string | undefined
  emptyHistory?: ReactNode
}) {
  const [tab, setTab] = useState('history')
  return (
    <Tabs.Root className="gh-page" value={tab} onValueChange={setTab}>
      <Tabs.List className="gh-game-tabs" aria-label={t('game.views')}>
        <Tabs.Trigger className="gh-game-tab" value="history">
          {t('history')}
        </Tabs.Trigger>
        <Tabs.Trigger className="gh-game-tab" value="charts">
          {t('charts')}
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="history" forceMount hidden={tab !== 'history'}>
        {draws.length === 0 ? (
          emptyHistory
        ) : (
          <DrawHistory
            key={historyKey}
            t={t}
            game={game}
            draws={draws}
            pageSize={historyLimit}
            showAccount={accountCount > 1}
          />
        )}
      </Tabs.Content>
      <Tabs.Content className="gh-page" value="charts">
        <GameCharts
          key={historyKey}
          historyLimit={historyLimit}
          t={t}
          game={game}
          accountCount={accountCount}
          draws={draws}
        />
      </Tabs.Content>
    </Tabs.Root>
  )
}
