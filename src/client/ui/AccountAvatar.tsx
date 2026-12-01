import { useEffect, useState } from 'react'
import { PlayerIcon } from '../icons.js'
import { getCachedImage } from '../image-cache.js'

interface ImageSource {
  url: string
  attempt: number
  src: string | undefined
}

export function AccountAvatar({
  url,
  className,
  iconClassName,
  attempt = 0,
}: {
  url: string | undefined
  className: string
  iconClassName: string
  attempt?: number | undefined
}) {
  const [image, setImage] = useState<ImageSource>()

  useEffect(() => {
    if (!url) return
    let active = true
    let objectUrl: string | undefined
    void getCachedImage(url).then((blob) => {
      if (!active) return
      if (blob) {
        try {
          objectUrl = URL.createObjectURL(blob)
        } catch {
          // The original image URL also works without blob support.
        }
      }
      setImage({ url, attempt, src: objectUrl ?? url })
    })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [url, attempt])

  const src = image && image.url === url && image.attempt === attempt ? image.src : undefined

  return (
    <span className={className} aria-hidden="true">
      {url && src ? (
        <img
          key={attempt}
          src={src}
          className="size-full object-cover"
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImage({ url, attempt, src: src === url ? undefined : url })}
        />
      ) : (
        <PlayerIcon className={iconClassName} />
      )}
    </span>
  )
}
