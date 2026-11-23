import { spawnSync } from 'node:child_process'
import process from 'node:process'

const types = {
  feat: '✨',
  fix: '🐛',
  docs: '📝',
  style: '🎨',
  refactor: '♻️',
  perf: '⚡️',
  test: '✅',
  build: '📦',
  ci: '👷',
  chore: '🔧',
  revert: '⏪️',
}

const [type, ...subjectParts] = process.argv.slice(2)
const subject = subjectParts.join(' ').trim()

if (!type || !subject || !Object.hasOwn(types, type)) {
  console.error('Usage: pnpm commit <type> <subject>')
  console.error(`Types: ${Object.keys(types).join(', ')}`)
  console.error('Example: pnpm commit feat "add draw history"')
  console.error('For other Gitmoji intentions, use git commit -m "🚧 describe the change".')
  process.exit(1)
}

const result = spawnSync('git', ['commit', '-m', `${types[type]} ${type}: ${subject}`], {
  stdio: 'inherit',
})

process.exit(result.status ?? 1)
