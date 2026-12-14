import { useEffect, useId, useRef, useState } from 'react'
import {
  defaultPlayer,
  profileNameLimit,
  type Account,
  type AccountId,
  type UserProfile,
} from '../archive.js'
import type { HubCall } from '../bridge.js'
import { games } from '../preferences.js'
import type { AccountAvatars } from './account-info.js'
import {
  errorLabel,
  formatCount,
  pageName,
  playerFromOption,
  playerName,
  playerOptions,
  playerOptionValue,
  type Translate,
} from './copy.js'
import { EditIcon, PlayerIcon, PlusIcon, TrashIcon } from './icons.js'
import { AccountAvatar } from './ui/AccountAvatar.js'
import { Button, IconButton } from './ui/Button.js'
import { Select } from './ui/Select.js'
import { TextField } from './ui/TextField.js'

type UserEdit = { action: 'save'; user?: UserProfile } | { action: 'delete'; user: UserProfile }

export function UserManager({
  t,
  call,
  users,
  accounts,
  avatars,
  onUserSaved,
  onUserDeleted,
  onAccountAssigned,
}: {
  t: Translate
  call: HubCall
  users: readonly UserProfile[]
  accounts: readonly Account[]
  avatars: AccountAvatars
  onUserSaved: (user: UserProfile) => void
  onUserDeleted: (id: string) => void
  onAccountAssigned: (account: Account) => void
}) {
  const id = useId()
  const [draft, setDraft] = useState<UserEdit>()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState<'user' | AccountId>()
  const [error, setError] = useState('')
  const editor = useRef<HTMLDivElement>(null)
  const add = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<HTMLButtonElement>(undefined)
  const updating = busy !== undefined
  const options = playerOptions(t, users)
  const accountCounts = new Map<string | null, number>()
  for (const { player } of accounts) {
    accountCounts.set(player, (accountCounts.get(player) ?? 0) + 1)
  }

  useEffect(() => {
    if (draft) {
      editor.current?.querySelector<HTMLElement>('input, button')?.focus()
    } else if (returnFocus.current) {
      const opener = returnFocus.current
      returnFocus.current = undefined
      const target = opener.isConnected ? opener : add.current
      target?.focus()
    }
  }, [draft])

  function openEditor(next: UserEdit, button: HTMLButtonElement) {
    returnFocus.current = button
    setName(next.user?.name ?? '')
    setError('')
    setDraft(next)
  }

  async function update(target: 'user' | AccountId, operation: () => Promise<void>) {
    if (updating) return
    setBusy(target)
    setError('')
    try {
      await operation()
    } catch (cause) {
      setError(errorLabel(t, cause))
    } finally {
      setBusy(undefined)
    }
  }

  const trimmedName = name.trim()
  const currentEditor = draft && (
    <div ref={editor} className="gh-user-editor" aria-busy={busy === 'user' || undefined}>
      {draft.action === 'save' ? (
        <form
          className="gh-user-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (!trimmedName || trimmedName === draft.user?.name) return
            const input = draft.user
              ? { id: draft.user.id, name: trimmedName }
              : { name: trimmedName }
            void update('user', async () => {
              onUserSaved(await call('save-user', input))
              setDraft(undefined)
            })
          }}
        >
          <TextField
            label={t('user.name')}
            value={name}
            onChange={setName}
            maxLength={profileNameLimit}
            autoComplete="off"
            required
            disabled={updating}
          />
          <div className="gh-toolbar">
            <Button
              type="submit"
              variant="primary"
              disabled={updating || !trimmedName || trimmedName === draft.user?.name}
            >
              {t('user.save')}
            </Button>
            <Button variant="ghost" disabled={updating} onClick={() => setDraft(undefined)}>
              {t('cancel')}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p className="gh-muted">{t('user.delete.confirm', { name: draft.user.name })}</p>
          <div className="gh-toolbar">
            <Button variant="ghost" disabled={updating} onClick={() => setDraft(undefined)}>
              {t('cancel')}
            </Button>
            <Button
              variant="danger"
              disabled={updating || !!accountCounts.get(draft.user.id)}
              onClick={() =>
                void update('user', async () => {
                  await call('delete-user', { id: draft.user.id })
                  onUserDeleted(draft.user.id)
                  setDraft(undefined)
                })
              }
            >
              {t('user.delete')}
            </Button>
          </div>
        </>
      )}
    </div>
  )

  return (
    <div className="gh-user-manager">
      {error && (
        <p role="alert" className="gh-user-error">
          {error}
        </p>
      )}
      <section className="gh-user-section" aria-labelledby={`${id}-users`}>
        <header className="gh-user-header">
          <h2 className="gh-card-title" id={`${id}-users`}>
            {t('user.list')}
          </h2>
          <Button
            ref={add}
            variant="ghost"
            disabled={updating}
            aria-expanded={draft?.action === 'save' && draft.user === undefined}
            onClick={(event) => openEditor({ action: 'save' }, event.currentTarget)}
          >
            <PlusIcon />
            {t('user.add')}
          </Button>
        </header>
        {draft?.user === undefined && currentEditor}
        <ul className="gh-user-rows">
          {users.map((user, index) => {
            const count = accountCounts.get(user.id) ?? 0
            const userNameId = `${id}-user-${index}`
            const removeDescriptionId = `${userNameId}-remove`
            return (
              <li className="gh-user-row" key={user.id}>
                <div className="gh-account-identity">
                  <span className="gh-user-avatar" aria-hidden="true">
                    <PlayerIcon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <strong className="block font-semibold break-words" id={userNameId}>
                      {user.name || t('player.me')}
                    </strong>
                    <span className="text-xs text-soft">
                      {t('user.accountCount', { count: formatCount(count) })}
                    </span>
                  </div>
                </div>
                {user.id !== defaultPlayer && (
                  <div className="flex items-center gap-1">
                    <IconButton
                      label={t('user.rename')}
                      icon={<EditIcon className="size-4" />}
                      aria-describedby={userNameId}
                      disabled={updating}
                      aria-expanded={draft?.action === 'save' && draft.user?.id === user.id}
                      onClick={(event) => openEditor({ action: 'save', user }, event.currentTarget)}
                    />
                    <IconButton
                      label={t('user.delete')}
                      title={count ? t('user.delete.reassign') : t('user.delete')}
                      icon={<TrashIcon className="size-4" />}
                      className="gh-account-delete aria-disabled:opacity-40"
                      aria-disabled={count > 0 || undefined}
                      aria-describedby={count ? `${userNameId} ${removeDescriptionId}` : userNameId}
                      aria-expanded={draft?.action === 'delete' && draft.user.id === user.id}
                      disabled={updating}
                      onClick={(event) => {
                        if (!count) openEditor({ action: 'delete', user }, event.currentTarget)
                      }}
                    />
                    {count > 0 && (
                      <span id={removeDescriptionId} className="sr-only">
                        {t('user.delete.reassign')}
                      </span>
                    )}
                  </div>
                )}
                {draft?.user?.id === user.id && currentEditor}
              </li>
            )
          })}
        </ul>
      </section>
      <section className="gh-user-section" aria-labelledby={`${id}-accounts`}>
        <h2 className="gh-card-title" id={`${id}-accounts`}>
          {t('user.gameAccounts')}
        </h2>
        {!accounts.length && <p className="gh-muted">{t('user.accountsEmpty')}</p>}
        {games.map((game) => {
          const group = accounts.filter((account) => account.game === game)
          if (!group.length) return null
          const gameName = pageName(t, game)
          return (
            <section
              className="gh-account-group"
              data-game={game}
              key={game}
              aria-labelledby={`${id}-${game}`}
            >
              <h3 className="gh-user-game" id={`${id}-${game}`}>
                <span className="gh-dot" aria-hidden="true" />
                {gameName}
              </h3>
              <ul className="gh-user-rows">
                {group.map((account) => {
                  const uid = t('account.uid', { uid: account.uid })
                  const identity = [gameName, account.alias, uid].filter(Boolean).join(' · ')
                  return (
                    <li className="gh-user-account-row" key={account.id}>
                      <div className="gh-account-identity">
                        <AccountAvatar
                          className="gh-selector-avatar"
                          iconClassName="size-4"
                          url={avatars[account.id]?.url}
                          attempt={avatars[account.id]?.revision}
                        />
                        <div className="min-w-0">
                          <strong className="block font-semibold break-words">
                            {account.alias || uid}
                          </strong>
                          {account.alias && (
                            <span className="text-xs text-soft break-words tabular-nums">
                              {uid}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="gh-user-ownership">
                        <span className="text-xs font-medium text-soft" aria-hidden="true">
                          {t('user.ownership')}
                        </span>
                        <Select
                          ariaLabel={t('user.accountOwnership', { account: identity })}
                          value={playerOptionValue(account.player)}
                          placeholder={playerName(t, account.player, users)}
                          options={options}
                          pending={busy === account.id}
                          disabled={updating && busy !== account.id}
                          onChange={(value) =>
                            void update(account.id, async () => {
                              const player = playerFromOption(value)
                              onAccountAssigned(
                                await call('assign-account', { id: account.id, player }),
                              )
                            })
                          }
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </section>
    </div>
  )
}
