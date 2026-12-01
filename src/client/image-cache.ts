const maxImageBytes = 2 * 1024 * 1024
const maxMemoryEntries = 24
const maxDiskEntries = 64

// The index is the MIME byte in images-v1; keep existing indexes stable.
const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']

interface CacheFile {
  getFile(): Promise<File>
  createWritable(): Promise<Pick<FileSystemWritableFileStream, 'write' | 'close' | 'abort'>>
}

interface CacheDirectory {
  getFileHandle(name: string, options?: FileSystemGetFileOptions): Promise<CacheFile>
  removeEntry(name: string): Promise<void>
  values?(): AsyncIterable<Pick<FileSystemHandle, 'kind' | 'name'>>
}

interface CacheRoot {
  getDirectoryHandle(
    name: string,
    options?: FileSystemGetDirectoryOptions,
  ): Promise<CacheDirectory & CacheRoot>
}

async function readImage(directory: CacheDirectory, key: string) {
  try {
    const file = await (await directory.getFileHandle(key)).getFile()
    if (file.size <= 1 || file.size > maxImageBytes + 1) return
    const [typeIndex] = new Uint8Array(await file.slice(0, 1).arrayBuffer())
    const type = typeIndex === undefined ? undefined : imageTypes[typeIndex]
    // Materialize the bytes so the displayed Blob survives eviction or replacement of the file.
    if (type) return new Blob([await file.slice(1).arrayBuffer()], { type })
  } catch {
    // Missing or unreadable files are cache misses.
  }
}

async function writeImage(directory: CacheDirectory, key: string, image: Blob) {
  const writable = await (await directory.getFileHandle(key, { create: true })).createWritable()
  try {
    const header = new Uint8Array([imageTypes.indexOf(image.type)])
    await writable.write(new Blob([header, image]))
    await writable.close()
  } catch (error) {
    await writable.abort().catch(() => {})
    throw error
  }
}

async function pruneImages(directory: CacheDirectory, keep: string) {
  const entries = directory.values?.()
  if (!entries) return
  const keys: string[] = []
  for await (const entry of entries) {
    if (entry.kind === 'file' && /^[a-f\d]{64}$/.test(entry.name) && entry.name !== keep) {
      keys.push(entry.name)
    }
  }
  if (keys.length < maxDiskEntries) return

  const files = await Promise.allSettled(
    keys.map(async (key) => {
      const file = await (await directory.getFileHandle(key)).getFile()
      return { key, modified: file.lastModified }
    }),
  )
  const oldest = files
    .flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
    .sort((a, b) => a.modified - b.modified)
    .slice(0, keys.length - maxDiskEntries + 1)
  await Promise.allSettled(oldest.map(({ key }) => directory.removeEntry(key)))
}

async function fetchImage(url: string, refresh: boolean, request: typeof fetch) {
  try {
    const response = await request(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: refresh ? 'reload' : 'default',
      signal: AbortSignal.timeout?.(8_000) ?? null,
    })
    const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
    const size = Number(response.headers.get('content-length'))
    if (!response.ok || !type || !imageTypes.includes(type) || size > maxImageBytes) {
      await response.body?.cancel()
      return
    }
    const reader = response.body?.getReader()
    if (!reader) return
    const chunks: BlobPart[] = []
    let bytes = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > maxImageBytes) {
          await reader.cancel()
          return
        }
        chunks.push(value)
      }
    } finally {
      reader.releaseLock()
    }
    if (bytes > 0) return new Blob(chunks, { type })
  } catch {
    // Offline, denied CORS and timeouts leave the caller with its previous or original image.
  }
}

export function createImageCache({
  getRoot = () => globalThis.navigator?.storage?.getDirectory?.(),
  request = (...args: Parameters<typeof fetch>) => fetch(...args),
}: {
  getRoot?: () => CacheRoot | Promise<CacheRoot> | undefined
  request?: typeof fetch
} = {}) {
  let directoryPromise: Promise<CacheDirectory | undefined> | undefined
  let diskWrites = Promise.resolve()
  const memory = new Map<string, Blob>()
  const pending = new Map<string, { promise: Promise<Blob | undefined>; refresh: boolean }>()

  async function openDirectory() {
    const root = await getRoot()
    const namespace = await root?.getDirectoryHandle('dsh-gacha-hub', { create: true })
    return namespace?.getDirectoryHandle('images-v1', { create: true })
  }

  async function load(url: string, refresh: boolean) {
    const resident = memory.get(url)
    if (resident && !refresh) return remember(url, resident)

    const directory = await (directoryPromise ??= openDirectory().catch(() => undefined))
    const key = directory && (await fileKey(url).catch(() => undefined))
    const cached = resident ?? (directory && key ? await readImage(directory, key) : undefined)
    if (cached && !refresh) return remember(url, cached)
    if (!key && !refresh) return

    const image = await fetchImage(url, refresh, request)
    if (!image) return cached && remember(url, cached)

    if (directory && key) {
      diskWrites = diskWrites
        .then(async () => {
          await writeImage(directory, key, image)
          await pruneImages(directory, key)
        })
        .catch(() => {})
      await diskWrites
    }
    return remember(url, image)
  }

  function remember(url: string, image: Blob) {
    memory.delete(url)
    memory.set(url, image)
    if (memory.size > maxMemoryEntries) {
      const oldest = memory.keys().next().value
      if (oldest !== undefined) memory.delete(oldest)
    }
    return image
  }

  return async function getCachedImage(input: string, { refresh = false } = {}) {
    let url: URL
    try {
      url = new URL(input)
    } catch {
      return
    }
    if (url.protocol !== 'https:' || url.username || url.password) return
    url.hash = ''
    const key = url.href
    const active = pending.get(key)
    if (active && (!refresh || active.refresh)) return active.promise

    // Queue a refresh after any in-flight ordinary read so it replaces the older bytes.
    const promise = active ? active.promise.then(() => load(key, refresh)) : load(key, refresh)
    pending.set(key, { promise, refresh })
    try {
      return await promise
    } finally {
      if (pending.get(key)?.promise === promise) pending.delete(key)
    }
  }
}

async function fileKey(url: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url))
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export const getCachedImage = createImageCache()
