import { execFileSync } from 'node:child_process'

const marker = Buffer.from('\0GITCRYPT\0')
const list = execFileSync('git', ['ls-files', '-z', '--', 'login/private/'], { encoding: 'utf8' })
const paths = new Set(list.split('\0').filter(Boolean))

for (const file of paths) {
  let blob
  try {
    blob = execFileSync('git', ['cat-file', 'blob', `:${file}`], {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    process.stderr.write(`Could not verify Git blob for ${file}\n`)
    process.exitCode = 1
    continue
  }
  if (!blob.subarray(0, marker.length).equals(marker)) {
    process.stderr.write(
      `Expected a git-crypt blob for ${file}. Unlock the checkout, then stage the file again.\n`,
    )
    process.exitCode = 1
  }
}
