import { useMemo, useState } from 'react'
import type { Game } from '../preferences.js'
import { matchBanner } from './banners.js'
import {
  accountLabel,
  featuredLabel,
  formatCount,
  poolName,
  type Label,
  type Translate,
} from './copy.js'
import {
  filterHistory,
  historyFilters,
  missingRank,
  paginateHistory,
  type HistoryQuery,
  type HistorySort,
} from './history.js'
import { resolveDrawItemIcon } from './item-icons.js'
import { fiveStarNames } from './items.js'
import { Button } from './ui/Button.js'
import { Card } from './ui/Card.js'
import { Select } from './ui/Select.js'
import { TextField } from './ui/TextField.js'
import type { Draw } from './view.js'

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' })
const all = 'all'
const initialQuery: HistoryQuery = { query: '', pool: undefined, rank: undefined, sort: 'newest' }
const sortOptions: readonly { value: HistorySort; label: Label }[] = [
  { value: 'newest', label: 'history.newest' },
  { value: 'oldest', label: 'history.oldest' },
  { value: 'rank-high', label: 'history.rankHigh' },
  { value: 'rank-low', label: 'history.rankLow' },
]

export function DrawItemIcon({
  src,
  fallback,
}: {
  src: string | undefined
  fallback?: boolean | undefined
}) {
  const [failedSrc, setFailedSrc] = useState<string>()

  return (
    <span className="gh-history-icon" data-type-icon={fallback ? '' : undefined} aria-hidden="true">
      {src && src !== failedSrc && (
        <img
          src={src}
          alt=""
          className="block size-full object-contain"
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(src)}
        />
      )}
    </span>
  )
}

export function DrawHistory({
  t,
  game,
  draws,
  pageSize,
  showAccount,
}: {
  t: Translate
  game: Game
  draws: readonly Draw[]
  pageSize: number
  showAccount: boolean
}) {
  const [query, setQuery] = useState(initialQuery)
  const [requestedPage, setRequestedPage] = useState(1)
  const { pools, ranks, hasMissingRank } = useMemo(() => historyFilters(draws, game), [draws, game])
  const records = useMemo(() => filterHistory(draws, game, query), [draws, game, query])
  const { items, page, pageCount } = paginateHistory(records, requestedPage, pageSize)
  if (page !== requestedPage) setRequestedPage(page)

  const poolValues = new Set([...pools, ...(query.pool === undefined ? [] : [query.pool])])
  const rankValues = new Set([
    ...ranks,
    ...(hasMissingRank ? [missingRank] : []),
    ...(query.rank === undefined ? [] : [query.rank]),
  ])
  const filtered = Boolean(
    query.query.trim() || query.pool !== undefined || query.rank !== undefined,
  )
  const offset = (page - 1) * pageSize

  function updateQuery(change: Partial<HistoryQuery>) {
    setQuery((current) => ({ ...current, ...change }))
    setRequestedPage(1)
  }

  return (
    <Card data-game={game}>
      <div className="gh-history-controls">
        <TextField
          className="col-span-2 @[580px]:col-span-1"
          label={t('history.search')}
          placeholder={t('history.searchHint')}
          value={query.query}
          onChange={(value) => updateQuery({ query: value })}
          spellCheck={false}
        />
        <Select
          label={t('history.pool')}
          value={query.pool ?? all}
          options={[
            { value: all, label: t('history.allPools') },
            ...Array.from(poolValues, (pool) => ({ value: pool, label: poolName(t, game, pool) })),
          ]}
          onChange={(value) => updateQuery({ pool: value === all ? undefined : value })}
        />
        <Select
          label={t('history.rank')}
          value={query.rank ?? all}
          options={[
            { value: all, label: t('history.allRanks') },
            ...Array.from(rankValues, (rank) => ({
              value: rank,
              label:
                rank === missingRank ? t('history.unknownRank') : t('rarity', { rarity: rank }),
            })),
          ]}
          onChange={(value) => updateQuery({ rank: value === all ? undefined : value })}
        />
        <Select
          className="col-span-2 @[580px]:col-span-1"
          label={t('history.sort')}
          value={query.sort}
          options={sortOptions.map(({ value, label }) => ({ value, label: t(label) }))}
          onChange={(sort) => updateQuery({ sort })}
        />
      </div>
      <div className="gh-history-status">
        <p className="gh-muted" role="status">
          {items.length === 0
            ? t('history.noMatches')
            : t('history.range', {
                first: formatCount(offset + 1),
                last: formatCount(offset + items.length),
                total: formatCount(records.length),
              })}
        </p>
        {filtered && (
          <Button
            variant="ghost"
            onClick={() => updateQuery({ query: '', pool: undefined, rank: undefined })}
          >
            {t('history.clear')}
          </Button>
        )}
      </div>
      {items.length > 0 && (
        <ol className="gh-history" start={offset + 1}>
          {items.map((draw) => {
            const { id, time, name, itemId, itemType, pool, rank, account } = draw
            const banner = matchBanner(draw)
            const names = fiveStarNames(game, itemId)
            const displayName = name || (names && t('charts.itemName', names))
            const icon = resolveDrawItemIcon(game, itemId, name)
            return (
              <li key={`${account.id}:${id}`} className="gh-history-row">
                <DrawItemIcon src={icon?.src} fallback={icon?.fallback} />
                <div className="gh-history-main">
                  <strong className="text-sm font-semibold">
                    {displayName ||
                      (itemId ? t('history.itemId', { itemId }) : t('history.unknownItem'))}
                  </strong>
                  <span className="text-xs text-soft">
                    {[
                      poolName(t, game, pool),
                      banner && featuredLabel(t, game, banner.featured),
                      itemType,
                      showAccount && accountLabel(t, account),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <div className="flex flex-wrap gap-x-2 text-xs text-soft tabular-nums">
                    {displayName && itemId && <span>{t('history.itemId', { itemId })}</span>}
                    <span>{t('history.recordId', { id })}</span>
                  </div>
                </div>
                <div className="gh-history-side">
                  <span className="gh-rarity" data-rarity={rank}>
                    {rank ? t('rarity', { rarity: rank }) : t('history.unknownRank')}
                  </span>
                  <time className="text-xs text-soft tabular-nums" dateTime={time}>
                    {timeFormat.format(new Date(time))}
                  </time>
                </div>
              </li>
            )
          })}
        </ol>
      )}
      <HistoryPages
        t={t}
        label={t('history.pagination')}
        page={page}
        pageCount={pageCount}
        onChange={setRequestedPage}
      />
    </Card>
  )
}

export function HistoryPages({
  t,
  label,
  page,
  pageCount,
  onChange,
}: {
  t: Translate
  label: string
  page: number
  pageCount: number
  onChange: (page: number) => void
}) {
  if (pageCount <= 1) return null
  return (
    <nav className="gh-history-pagination" aria-label={label}>
      <Button disabled={page === 1} onClick={() => onChange(page - 1)}>
        {t('history.previous')}
      </Button>
      <span className="gh-muted tabular-nums">
        {t('history.page', { page: formatCount(page), total: formatCount(pageCount) })}
      </span>
      <Button disabled={page === pageCount} onClick={() => onChange(page + 1)}>
        {t('history.next')}
      </Button>
    </nav>
  )
}
