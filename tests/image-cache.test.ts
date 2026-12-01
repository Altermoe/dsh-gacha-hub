import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createImageCache } from '../src/client/image-cache.js'

const url = 'https://cdn.example.com/avatar.png'

class MemoryDirectory {
  readonly directories = new Map<string, MemoryDirectory>()
  readonly files = new Map<string, File>()
  failWrites = false
  private modified = 0

  async getDirectoryHandle(name: string, options?: FileSystemGetDirectoryOptions) {
    let child = this.directories.get(name)
    if (!child && options?.create) {
      child = new MemoryDirectory()
      this.directories.set(name, child)
    }
    if (!child) throw new DOMException('missing directory', 'NotFoundError')
    return child
  }

  async getFileHandle(name: string, options?: FileSystemGetFileOptions) {
    if (!this.files.has(name) && !options?.create) {
      throw new DOMException('missing file', 'NotFoundError')
    }
    return {
      getFile: async () => {
        const file = this.files.get(name)
        if (!file) throw new DOMException('missing file', 'NotFoundError')
        return file
      },
      createWritable: async () => {
        let pending: Blob
        return {
          write: async (image: FileSystemWriteChunkType) => {
            assert.ok(image instanceof Blob)
            if (this.failWrites) throw new DOMException('full', 'QuotaExceededError')
            pending = image
          },
          close: async () => {
            this.files.set(name, new File([pending], name, { lastModified: ++this.modified }))
          },
          abort: async () => {},
        }
      },
    }
  }

  async *values() {
    for (const name of this.files.keys()) yield { name, kind: 'file' } as const
  }

  async removeEntry(name: string) {
    this.files.delete(name)
  }
}

async function imageDirectory(root: MemoryDirectory) {
  const namespace = await root.getDirectoryHandle('dsh-gacha-hub', { create: true })
  return namespace.getDirectoryHandle('images-v1', { create: true })
}

function image(text: string, type = 'image/png') {
  return new Response(new Blob([text], { type }))
}

test('shares simultaneous image loads and preserves MIME and bytes across cache instances', async () => {
  const root = new MemoryDirectory()
  let requests = 0
  const request: typeof fetch = async (input, options) => {
    requests++
    assert.equal(input, url)
    assert.equal(options?.credentials, 'omit')
    assert.equal(options?.referrerPolicy, 'no-referrer')
    assert.equal(options?.cache, 'default')
    return image('picture', 'image/webp')
  }
  const load = createImageCache({ getRoot: () => root, request })
  const [first, second] = await Promise.all([load(url), load(`${url}#ignored`)])
  assert.equal(first, second)
  assert.equal(await first?.text(), 'picture')
  assert.equal(first?.type, 'image/webp')

  const reopened = await createImageCache({ getRoot: () => root, request })(url)
  assert.equal(await reopened?.text(), 'picture')
  assert.equal(reopened?.type, 'image/webp')
  assert.equal(requests, 1)
})

test('queues forced refresh behind the initial load and preserves the latest image on errors', async () => {
  const root = new MemoryDirectory()
  const modes: (RequestCache | undefined)[] = []
  const initial = Promise.withResolvers<Response>()
  const request: typeof fetch = async (_input, options) => {
    modes.push(options?.cache)
    if (modes.length === 1) return initial.promise
    if (modes.length === 2) return image('new picture')
    throw new TypeError('network offline')
  }
  const load = createImageCache({ getRoot: () => root, request })
  const old = load(url)
  const refreshed = load(url, { refresh: true })
  const shared = load(url, { refresh: true })
  initial.resolve(image('old picture'))
  assert.equal(await (await old)?.text(), 'old picture')
  assert.equal(await (await refreshed)?.text(), 'new picture')
  assert.equal(await refreshed, await shared)
  assert.deepEqual(modes, ['default', 'reload'])

  const reopened = createImageCache({ getRoot: () => root, request })
  assert.equal(await (await reopened(url, { refresh: true }))?.text(), 'new picture')
  assert.equal(await (await reopened(url))?.text(), 'new picture')
  assert.deepEqual(modes, ['default', 'reload', 'reload'])
})

test('falls back cleanly when storage or CORS is unavailable and uses memory if a write fails', async () => {
  let requests = 0
  const denied = createImageCache({
    getRoot: async () => {
      throw new DOMException('denied', 'SecurityError')
    },
    request: async () => {
      requests++
      return image('manual refresh')
    },
  })
  assert.equal(await denied(url), undefined)
  assert.equal(requests, 0)
  assert.equal(await (await denied(url, { refresh: true }))?.text(), 'manual refresh')
  assert.equal(await (await denied(url))?.text(), 'manual refresh')
  assert.equal(requests, 1)

  const root = new MemoryDirectory()
  const directory = await imageDirectory(root)
  const corsDenied = createImageCache({
    getRoot: () => root,
    request: async () => {
      throw new TypeError('Failed to fetch')
    },
  })
  assert.equal(await corsDenied(url), undefined)
  assert.equal(directory.files.size, 0)

  directory.failWrites = true
  const load = createImageCache({ getRoot: () => root, request: async () => image('OPFS full') })
  assert.equal(await (await load(url))?.text(), 'OPFS full')
  assert.equal(await (await load(url))?.text(), 'OPFS full')
  assert.equal(directory.files.size, 0)
})

test('ignores invalid files and avoids storing oversized or unsupported responses', async () => {
  const root = new MemoryDirectory()
  const directory = await imageDirectory(root)
  const load = createImageCache({ getRoot: () => root, request: async () => image('old picture') })
  await load(url)
  for (const key of directory.files.keys()) {
    directory.files.set(key, new File([new Uint8Array([255, 1])], key))
  }
  const reopened = createImageCache({
    getRoot: () => root,
    request: async () => image('replacement'),
  })
  assert.equal(await (await reopened(url))?.text(), 'replacement')

  for (const response of [
    new Response('<html>Error</html>', { headers: { 'Content-Type': 'text/html' } }),
    new Response(new Blob([new Uint8Array(2 * 1024 * 1024 + 1)], { type: 'image/jpeg' })),
  ]) {
    const before = directory.files.size
    const loadNewImage = createImageCache({ getRoot: () => root, request: async () => response })
    assert.equal(await loadNewImage(`${url}?variant=invalid`), undefined)
    assert.equal(directory.files.size, before)
  }
})

test('bounds disk storage and keeps the most recently written files in its version directory', async () => {
  const root = new MemoryDirectory()
  const directory = await imageDirectory(root)
  directory.files.set('unrecognized', new File(['leave intact'], 'unrecognized'))
  const load = createImageCache({ getRoot: () => root, request: async () => image('old image') })
  for (let entry = 0; entry < 65; entry++) await load(`${url}?variant=${entry}`)
  assert.equal(directory.files.size, 65)
  assert.ok(directory.files.has('unrecognized'))

  const reopened = createImageCache({
    getRoot: () => root,
    request: async () => image('new image'),
  })
  assert.equal(await (await reopened(`${url}?variant=64`))?.text(), 'old image')
  assert.equal(await (await reopened(`${url}?variant=0`))?.text(), 'new image')
  assert.equal(directory.files.size, 65)
})
