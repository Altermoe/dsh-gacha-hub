import type { AccountId } from '../archive.js'
import { GachaError, type HubCall } from '../bridge.js'
import { getCachedImage } from './image-cache.js'

const bindingPrefix = 'dsh-gacha-hub:account-info:'
const bindingVersion = 1
const missingTtl = 10 * 60_000
const failedTtl = 60_000

interface Binding {
  version: typeof bindingVersion
  avatarUrl: string | null
  checkedAt: number
}

export interface AvatarPresentation {
  url: string
  revision: number
}

export type AccountAvatars = Partial<Record<AccountId, AvatarPresentation>>

function isAvatarUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}

function browserStorage(): Storage | undefined {
  try {
    return globalThis.window?.localStorage
  } catch {
    return undefined
  }
}

export function createAccountInfo(
  call: HubCall,
  {
    storage = browserStorage(),
    now = Date.now,
    refreshImage = (url: string) => getCachedImage(url, { refresh: true }),
  }: {
    storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
    now?: () => number
    refreshImage?: (url: string) => Promise<unknown>
  } = {},
) {
  const bindings = new Map<AccountId, Binding>()
  const retryAfter = new Map<AccountId, number>()
  const pending = new Map<AccountId, symbol>()
  const listeners = new Set<() => void>()
  let revision = 0
  let avatars: AccountAvatars = {}

  function read(id: AccountId): { [K in keyof Binding]?: unknown } | undefined {
    try {
      const raw = storage?.getItem(`${bindingPrefix}${id}`)
      if (!raw) return undefined
      const value: unknown = JSON.parse(raw)
      if (value && typeof value === 'object') return value
    } catch {
      // Account information remains usable when storage is unavailable or corrupt.
    }
  }

  function publish(id: AccountId, url: string | null) {
    if (url) {
      avatars = { ...avatars, [id]: { url, revision: ++revision } }
    } else {
      if (!avatars[id]) return
      const next = { ...avatars }
      delete next[id]
      avatars = next
    }
    for (const listener of listeners) listener()
  }

  function restore(id: AccountId): Binding | undefined {
    const current = bindings.get(id)
    if (current) return current
    const saved = read(id)
    if (
      saved?.version !== bindingVersion ||
      typeof saved.checkedAt !== 'number' ||
      !Number.isFinite(saved.checkedAt) ||
      (saved.avatarUrl !== null && !isAvatarUrl(saved.avatarUrl))
    ) {
      return undefined
    }
    const binding: Binding = {
      version: bindingVersion,
      avatarUrl: saved.avatarUrl,
      checkedAt: saved.checkedAt,
    }
    bindings.set(id, binding)
    publish(id, binding.avatarUrl)
    return binding
  }

  function remember(id: AccountId, avatarUrl: string | null) {
    const binding: Binding = { version: bindingVersion, avatarUrl, checkedAt: now() }
    bindings.set(id, binding)
    retryAfter.delete(id)
    try {
      const stored = read(id)
      // An older Client can display live results without replacing a newer schema.
      if (typeof stored?.version !== 'number' || stored.version <= bindingVersion) {
        storage?.setItem(`${bindingPrefix}${id}`, JSON.stringify(binding))
      }
    } catch {
      // Keep the binding in memory if writing fails.
    }
    publish(id, avatarUrl)
  }

  return {
    getSnapshot: () => avatars,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    async load(ids: readonly AccountId[]) {
      const request = Symbol()
      const missing: AccountId[] = []
      const time = now()
      for (const id of ids) {
        const binding = restore(id)
        if (
          pending.has(id) ||
          (retryAfter.get(id) ?? 0) > time ||
          (binding && (binding.avatarUrl !== null || binding.checkedAt + missingTtl > time))
        ) {
          continue
        }
        pending.set(id, request)
        missing.push(id)
      }
      if (!missing.length) return

      const result = await call('account-avatars', { ids: missing, includeMissing: true }).catch(
        () => undefined,
      )
      for (const id of missing) {
        if (pending.get(id) !== request) continue
        pending.delete(id)
        const url = result?.[id]
        if (url === null || isAvatarUrl(url)) remember(id, url)
        else retryAfter.set(id, now() + failedTtl)
      }
    },
    async refresh(id: AccountId, signal?: AbortSignal) {
      signal?.throwIfAborted()
      const request = Symbol()
      pending.set(id, request)
      try {
        const result = await call('account-avatars', { ids: [id], includeMissing: true }, signal)
        signal?.throwIfAborted()
        const url = result[id]
        if (url !== null && !isAvatarUrl(url)) throw new GachaError('unavailable')
        if (pending.get(id) !== request) return
        if (url) await refreshImage(url)
        signal?.throwIfAborted()
        if (pending.get(id) === request) remember(id, url)
      } finally {
        if (pending.get(id) === request) pending.delete(id)
      }
    },
    remove(id: AccountId) {
      pending.delete(id)
      retryAfter.delete(id)
      bindings.delete(id)
      try {
        storage?.removeItem(`${bindingPrefix}${id}`)
      } catch {
        // Deletion can still clear the in-memory binding.
      }
      publish(id, null)
    },
  }
}
