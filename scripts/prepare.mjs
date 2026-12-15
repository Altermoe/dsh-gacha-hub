import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readdir, rm, unlink } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import manifest from '../package.json' with { type: 'json' }

const root = fileURLToPath(new URL('..', import.meta.url))
const client = resolve(root, manifest.exports['./client'])
const output = dirname(client)
// Keep source-map paths relative to the same depth as lib/.
const staging = await mkdtemp(join(root, '.pack-build-'))

async function listFiles(directory) {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true })
  return entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)))
}

try {
  const nodeOptions = { cwd: root, stdio: 'inherit' }
  const tsc = join(root, 'node_modules/typescript/bin/tsc')
  const vite = join(root, 'node_modules/vite/bin/vite.js')
  execFileSync(
    process.execPath,
    [tsc, '--project', 'tsconfig.build.json', '--outDir', staging],
    nodeOptions,
  )
  execFileSync(process.execPath, [vite, 'build', '--outDir', staging], nodeOptions)

  const files = await listFiles(staging)
  const entry = relative(output, client)
  // Preserve the watched directories and Host files. Publish the browser entry last.
  for (const file of [...files.filter((name) => name !== entry), entry]) {
    const target = join(output, file)
    await mkdir(dirname(target), { recursive: true })
    await copyFile(join(staging, file), target)
  }
  const current = new Set(files)
  for (const file of await listFiles(output)) {
    if (!current.has(file)) await unlink(join(output, file))
  }
} finally {
  await rm(staging, { recursive: true, force: true })
}
