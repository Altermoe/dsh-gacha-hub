import { spawn } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { context } from 'esbuild'
import { clientBuildOptions } from './client-build.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))

const client = await context(clientBuildOptions)
await client.watch()
console.log('[dev] watching src/client for the browser bundle')

const tsc = spawn(
  process.execPath,
  [
    path.join(root, 'node_modules', 'typescript', 'bin', 'tsc'),
    '--project',
    'tsconfig.build.json',
    '--watch',
    '--preserveWatchOutput',
  ],
  { cwd: root, stdio: 'inherit' },
)

let stopping = false

async function stop(signal) {
  if (stopping) return
  stopping = true
  console.log(`\n[dev] stopping (${signal})`)
  tsc.kill('SIGTERM')
  await client.dispose()
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    void stop(signal).finally(() => process.exit(0))
  })
}

tsc.on('exit', (code) => {
  if (stopping) return
  console.error(`[dev] tsc exited with code ${code ?? 'unknown'}`)
  void client.dispose().then(() => process.exit(code ?? 1))
})

console.log('[dev] watching src for the Host entry')
console.log('[dev] Client edits reload the open page; Host edits reload the plugin row')
