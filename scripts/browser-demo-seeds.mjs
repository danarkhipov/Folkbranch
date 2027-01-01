// The application imports some types as values, so the normal TypeScript loader
// cannot run the seed builder directly; bundle it for Node first.
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { build } from 'esbuild'
import path from 'node:path'
import { DEMO_LANGS } from '../lib/browser-demo/words.ts'

const outputRoot = path.resolve(process.argv[2] ?? 'public/browser-demo')
const cacheRoot = path.resolve('node_modules/.cache')
await mkdir(cacheRoot, { recursive: true })
const temporary = await mkdtemp(path.join(cacheRoot, 'folkbranch-browser-seeds-'))
try {
  const outfile = path.join(temporary, 'browser-demo-seed.mjs')
  await build({ entryPoints: ['scripts/browser-demo-seed.ts'], bundle: true, platform: 'node', packages: 'external', format: 'esm', outfile })
  for (const lang of DEMO_LANGS) {
    const result = spawnSync(process.execPath, [outfile, lang, outputRoot], { stdio: 'inherit' })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(`Could not create the ${lang} browser demo seed`)
  }
} finally {
  await rm(temporary, { recursive: true, force: true })
}
