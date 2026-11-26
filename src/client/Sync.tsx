import { useState } from 'react'
import { defaultPlayer, type Account } from '../archive.js'
import { linkLimit, type HubCall, type HubEndpoints } from '../bridge.js'
import type { Game } from '../preferences.js'
import { GamePicker } from './Actions.js'
import { useRequest } from './bridge.js'
import { accountLabel, errorLabel, playerName, type Translate } from './copy.js'
import { Button } from './ui/Button.js'
import { TextField } from './ui/TextField.js'

export function SyncPanel({
  t,
  call,
  games,
  initialGame,
  account,
  player,
  onSynced,
}: {
  t: Translate
  call: HubCall
  games: readonly Game[]
  initialGame: Game | undefined
  account: Account | undefined
  player: string | undefined
  onSynced: (result: HubEndpoints['sync']['output']) => void
}) {
  const [game, setGame] = useState(initialGame)
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const startRequest = useRequest()

  async function sync() {
    if (game === undefined || busy || !link.trim()) return
    const signal = startRequest()
    setBusy(true)
    setError('')
    setLink('')
    try {
      const result = await call('sync', { game, link, player: player ?? defaultPlayer }, signal)
      if (!signal.aborted) onSynced(result)
    } catch (error) {
      if (!signal.aborted) setError(errorLabel(t, error))
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  return (
    <form
      className="gh-dialog-stack"
      onSubmit={(event) => {
        event.preventDefault()
        void sync()
      }}
    >
      {initialGame === undefined && (
        <GamePicker t={t} game={game} options={games} onChange={setGame} disabled={busy} />
      )}
      {account && (
        <div className="gh-sync-account">
          <strong className="text-sm font-semibold">{accountLabel(t, account)}</strong>
          <span className="text-xs text-soft">
            {t('account.owner', { player: playerName(t, account.player) })}
          </span>
          {account.lastSync && (
            <span className="text-xs text-soft">
              {t('sync.lastSuccess', {
                date: new Date(account.lastSync).toLocaleString([], {
                  dateStyle: 'short',
                  timeStyle: 'short',
                }),
              })}
            </span>
          )}
        </div>
      )}
      {game && (
        <>
          <p className="gh-muted">{t(`sync.link.hint.${game}`)}</p>
          <TextField
            label={t(`sync.link.label.${game}`)}
            value={link}
            type="password"
            required
            autoComplete="off"
            spellCheck={false}
            maxLength={linkLimit}
            disabled={busy}
            onChange={setLink}
          />
          {error && (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          )}
          <Button className="justify-self-start" variant="primary" type="submit" disabled={busy}>
            {busy ? t('sync.fetching') : t('sync.link.submit')}
          </Button>
          {busy && (
            <span className="sr-only" role="status">
              {t('sync.fetching')}
            </span>
          )}
        </>
      )}
    </form>
  )
}
