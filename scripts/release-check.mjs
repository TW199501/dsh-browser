import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const changelog = readFileSync(resolve(root, 'CHANGELOG.md'), 'utf8')
const version = String(pkg.version ?? '')

if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(`release:check: invalid package version ${JSON.stringify(version)}`)
  process.exit(1)
}

const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const hasEntry = new RegExp(`^## \\[${escaped}\\] - \\d{4}-\\d{2}-\\d{2}$`, 'm').test(changelog)
if (!hasEntry) {
  console.error(`release:check: CHANGELOG.md has no dated entry for ${version}`)
  process.exit(1)
}

console.log(`release:check: version and CHANGELOG entry are aligned for ${version}`)
