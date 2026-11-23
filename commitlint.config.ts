import type { SyncRule, UserConfig } from '@commitlint/types'
import { gitmojis } from 'gitmojis'

const conventionalEmojis = {
  build: '📦',
  chore: '🔧',
  ci: '👷',
  docs: '📝',
  feat: '✨',
  fix: '🐛',
  perf: '⚡️',
  refactor: '♻️',
  revert: '⏪️',
  style: '🎨',
  test: '✅',
} as const

const conventionalTypes = Object.keys(conventionalEmojis) as Array<keyof typeof conventionalEmojis>
const conventionalTypeNames: string[] = conventionalTypes

const gitmojiNames = gitmojis.map(({ name }) => name)

const gitmojiHeader: SyncRule = (parsed) => {
  const header = parsed.header ?? ''
  const conventional = /^([a-z]+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/u.exec(header)
  const intention = gitmojis.find(
    ({ code, emoji }) =>
      header === code ||
      header === emoji ||
      header.startsWith(`${code} `) ||
      header.startsWith(`${emoji} `),
  )
  const gitmoji = intention
    ? new RegExp(
        `^(?:${intention.code}|${intention.emoji})(?:\\s+([a-z]+)(?=\\s*(?:\\([^)]*\\))?!?:))?(?:\\(([^)]+)\\))?(!)?\\s*:?[ \\t]*(.*)$`,
        'u',
      ).exec(header)
    : null

  if (!conventional && !gitmoji) {
    return [false, 'header must be "<gitmoji> [type](scope)!: subject" (Unicode or :shortcode:)']
  }

  const type = conventional?.[1] ?? gitmoji?.[1]
  const breaking = conventional?.[3] ?? gitmoji?.[3]
  const subject = conventional?.[4] ?? gitmoji?.[4]
  const validIntention = conventional
    ? conventionalTypeNames.includes(conventional[1] ?? '')
    : Boolean(intention)

  if (!validIntention) {
    return [false, `unknown gitmoji; see docs/COMMIT_CONVENTION.md`]
  }

  if (type && !conventionalTypeNames.includes(type)) {
    return [false, `unknown conventional type "${type}"`]
  }

  if (breaking && !/\bBREAKING[ -]CHANGE:/u.test(parsed.raw ?? '')) {
    return [false, 'a breaking header requires a BREAKING CHANGE footer']
  }

  if (!subject?.trim()) {
    return [false, 'subject may not be empty']
  }

  return [true]
}

const config: UserConfig = {
  extends: ['@commitlint/config-conventional'],
  plugins: [{ rules: { 'gitmoji-header': gitmojiHeader } }],
  rules: {
    'gitmoji-header': [2, 'always'],
    'type-enum': [2, 'always', [...conventionalTypes, ...gitmojiNames]],
    'type-empty': [0],
    'subject-empty': [0],
    'subject-case': [0],
    'header-max-length': [2, 'always', 100],
    'body-max-line-length': [2, 'always', 100],
    'footer-max-line-length': [2, 'always', 100],
  },
  prompt: {
    questions: {
      type: {
        description: '选择提交意图；传统 type 会自动映射为对应 Gitmoji',
        enum: Object.fromEntries(
          conventionalTypes.map((type) => [
            type,
            { title: type, emoji: conventionalEmojis[type], description: type },
          ]),
        ),
      },
    },
  },
}

export default config
