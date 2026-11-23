import { spawnSync } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'

// lint-staged appends filenames; pnpm would otherwise forward them to tsc as root files.
const result = spawnSync(
  process.execPath,
  [path.join('node_modules', 'typescript', 'bin', 'tsc'), '--noEmit'],
  {
    stdio: 'inherit',
  },
)

process.exit(result.status ?? 1)
