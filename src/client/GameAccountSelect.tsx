import type { Account, AccountId } from '../archive.js'
import type { HubEndpoints } from '../bridge.js'
import type { Game } from '../preferences.js'
import type { Translate } from './copy.js'
import { AccountsIcon } from './icons.js'
import { AccountAvatar } from './ui/AccountAvatar.js'
import { Select, type SelectOption } from './ui/Select.js'

const allAccounts = 'all'
type AccountChoice = AccountId | typeof allAccounts

export function GameAccountSelect({
  t,
  game,
  accounts,
  account,
  avatars,
  avatarRevision = 0,
  onChange,
}: {
  t: Translate
  game: Game
  accounts: readonly Account[]
  account: Account | undefined
  avatars: HubEndpoints['account-avatars']['output']
  avatarRevision?: number
  onChange: (id: AccountId | undefined) => void
}) {
  const allLabel = t('allAccounts')
  const options: SelectOption<AccountChoice>[] = accounts.map(({ id, alias, uid }) => {
    const uidLabel = t('account.uid', { uid })
    return {
      value: id,
      label: alias ? `${alias} · ${uidLabel}` : uidLabel,
      content: (
        <span className="gh-account-identity">
          <AccountAvatar
            url={avatars[id]}
            className="gh-selector-avatar"
            iconClassName="size-4"
            attempt={avatarRevision}
          />
          <span className="grid min-w-0">
            <span className="truncate font-semibold">{alias || uidLabel}</span>
            {alias && <span className="truncate text-xs text-soft">{uidLabel}</span>}
          </span>
        </span>
      ),
    }
  })
  if (options.length > 1) {
    options.unshift({
      value: allAccounts,
      label: allLabel,
      content: (
        <span className="gh-account-identity">
          <span className="gh-selector-avatar" aria-hidden="true">
            <AccountsIcon className="size-4" />
          </span>
          <span className="min-w-0 truncate font-semibold">{allLabel}</span>
        </span>
      ),
    })
  }

  return (
    <Select
      ariaLabel={t('account')}
      className="gh-header-selector"
      detailed
      game={game}
      disabled={options.length === 0}
      value={account?.id ?? options[0]?.value}
      placeholder={t('account')}
      options={options}
      onChange={(value) => onChange(value === allAccounts ? undefined : value)}
    />
  )
}
