import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { encryptLoginModule } from '../src/host/login-cipher.js'

const root = await realpath(fileURLToPath(new URL('..', import.meta.url)))
const dest = join(root, 'login', 'miyoushe.v1.enc')
const [sourcePath, keyPath, ...extra] = process.argv.slice(2)

function requireOutsideRepo(path) {
  const fromRoot = relative(root, path)
  if (
    fromRoot === '' ||
    (fromRoot !== '..' && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot))
  ) {
    throw new Error('Keep the provider source and encryption key outside the repository')
  }
  return path
}

async function readOrCreateKey(path) {
  const parent = await realpath(dirname(resolve(path)))
  const candidate = requireOutsideRepo(join(parent, basename(path)))
  try {
    return await readFile(requireOutsideRepo(await realpath(candidate)))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }

  const key = randomBytes(32)
  try {
    await writeFile(candidate, key, { flag: 'wx', mode: 0o600 })
    return key
  } catch (error) {
    key.fill(0)
    throw error
  }
}

async function seal() {
  if (!sourcePath || !keyPath || extra.length) {
    throw new Error('Usage: pnpm run login:encrypt <private-provider.mjs> <private-key-file>')
  }
  const source = await readFile(requireOutsideRepo(await realpath(sourcePath)))
  try {
    const key = await readOrCreateKey(keyPath)
    try {
      if (key.length !== 32) throw new Error('The login key file must contain 32 raw bytes')
      const envelope = encryptLoginModule(source, key)
      const temp = await mkdtemp(join(dirname(dest), '.encrypt-'))
      try {
        const staged = join(temp, basename(dest))
        await writeFile(staged, envelope, { flag: 'wx' })
        await rename(staged, dest)
      } finally {
        await rm(temp, { recursive: true, force: true })
      }
    } finally {
      key.fill(0)
    }
  } finally {
    source.fill(0)
  }
  process.stdout.write('Encrypted login provider written to login/miyoushe.v1.enc\n')
}

await seal().catch((error) => {
  process.stderr.write(`Login encryption failed: ${error.code ?? error.message}\n`)
  process.exitCode = 1
})
