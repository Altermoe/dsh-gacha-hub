import { poolGroup } from '../archive.js'
import type { Game } from '../preferences.js'
import { accountLabel, formatCount, pageName, type Label, type Translate } from './copy.js'
import { Card } from './ui/Card.js'
import { summarizeOverview, type Draw } from './view.js'

const poolLabels: Record<Game, Record<string, Label>> = {
  genshin: {
    '100': 'pool.beginner',
    '200': 'pool.standard',
    '301': 'pool.character',
    '302': 'pool.weapon',
    '500': 'pool.chronicled',
  },
  'star-rail': {
    '1': 'pool.standard',
    '2': 'pool.beginner',
    '11': 'pool.character',
    '12': 'pool.lightCone',
    '21': 'pool.collabCharacter',
    '22': 'pool.collabLightCone',
  },
}

function poolName(t: Translate, game: Game, pool: string): string {
  const label = poolLabels[game][poolGroup(game, pool)]
  return label ? t(label) : t('pool.unknown', { pool })
}

const monthFormat = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short' })
const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' })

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
                      data-game={game}
                      className="bg-tint"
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
          {totals.map(({ game, count }) => (
            <div key={game} data-game={game} className="gh-resource-row">
              <dt className="inline-flex items-center gap-1.5">
                <span className="gh-dot" aria-hidden="true" />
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
  draws: readonly Draw[]
  historyLimit: number
}) {
  const shown = draws.slice(0, historyLimit)
  const showAccount = new Set(shown.map(({ account }) => account.id)).size > 1
  const pools = new Map<string, number>()
  for (const { pool } of draws) {
    const group = poolGroup(game, pool)
    pools.set(group, (pools.get(group) ?? 0) + 1)
  }
  const hasUnknownRank = draws.some(({ rank }) => rank === undefined)
  return (
    <>
      <Metrics
        items={[
          { label: t('draws'), value: draws.length },
          {
            label: t('topRarity'),
            value: draws.filter(({ rank }) => rank === '5').length,
            ...(hasUnknownRank ? { hint: t('history.missingRank') } : {}),
          },
          { label: t('accountCount'), value: accountCount },
        ]}
      />
      <Card title={t('pools')} data-game={game}>
        <Bars
          rows={Array.from(pools, ([pool, count]) => ({
            game,
            label: poolName(t, game, pool),
            count,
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
          {shown.map(({ id, time, name, itemId, pool, rank, account }) => (
            <li key={`${account.id}:${id}`} className="gh-history-row">
              <div className="gh-history-main">
                <strong className="text-sm font-semibold">
                  {name || (itemId ? t('history.itemId', { itemId }) : t('history.unknownItem'))}
                </strong>
                <span className="text-xs text-soft">
                  {poolName(t, game, pool)}
                  {showAccount && ` · ${accountLabel(t, account)}`}
                </span>
              </div>
              <div className="gh-history-side">
                {rank && (
                  <span className="gh-rarity" data-rarity={rank}>
                    {t('rarity', { rarity: rank })}
                  </span>
                )}
                <time className="text-xs text-soft tabular-nums" dateTime={time}>
                  {timeFormat.format(new Date(time))}
                </time>
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </>
  )
}
