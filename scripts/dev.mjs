import { spawn } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))

const client = await createServer({ root })
try {
  await client.listen()
} catch (error) {
  await client.close()
  throw error
}
client.printUrls()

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

async function stop(code) {
  if (stopping) return
  stopping = true
  tsc.kill('SIGTERM')
  await client.close()
  process.exitCode = code
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => void stop(0))
}

tsc.on('exit', (code) => {
  if (stopping) return
  console.error(`[dev] tsc exited with code ${code ?? 'unknown'}`)
  void stop(code ?? 1)
})
tsc.on('error', (error) => {
  console.error('[dev] unable to start tsc', error)
  void stop(1)
})

console.log('[dev] Vite updates the linked Client bundle; TypeScript watches the Host entry')
