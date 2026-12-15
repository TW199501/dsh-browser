import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)

const outdir = resolve('.build/tests')
rmSync(outdir, { recursive: true, force: true })
mkdirSync(outdir, { recursive: true })

const tests = readdirSync('tests')
  .filter((name) => name.endsWith('.test.ts'))
  .map((name) => `tests/${name}`)
if (tests.length === 0) throw new Error('no test files found in tests/')

await build({
  entryPoints: tests,
  outdir,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  logLevel: 'warning',
})

const built = readdirSync(outdir)
  .filter((name) => name.endsWith('.js'))
  .map((name) => resolve(outdir, name))
const result = spawnSync(process.execPath, ['--test', ...built], { stdio: 'inherit' })
process.exit(result.status ?? 1)
