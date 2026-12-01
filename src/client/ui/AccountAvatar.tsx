import { useState } from 'react'
import { PlayerIcon } from '../icons.js'

export function AccountAvatar({
  url,
  className,
  iconClassName,
  attempt = 0,
}: {
  url: string | undefined
  className: string
  iconClassName: string
  attempt?: number
}) {
  const [failure, setFailure] = useState<{ url: string; attempt: number }>()

  return (
    <span className={className} aria-hidden="true">
      {url && (failure?.url !== url || failure.attempt !== attempt) ? (
        <img
          src={url}
          className="size-full object-cover"
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailure({ url, attempt })}
        />
      ) : (
        <PlayerIcon className={iconClassName} />
      )}
    </span>
  )
}
