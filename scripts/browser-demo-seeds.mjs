// The application imports some types as values, so the normal TypeScript loader
// cannot run the seed builder directly; bundle it for Node first.
import { mkdir } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { build } from 'esbuild'

await mkdir('node_modules/.cache', { recursive: true })
const outfile = 'node_modules/.cache/browser-demo-seed.mjs'
await build({ entryPoints: ['scripts/browser-demo-seed.ts'], bundle: true, platform: 'node', packages: 'external', format: 'esm', outfile })
for (const lang of ['en', 'ru']) {
  const result = spawnSync(process.execPath, [outfile, lang], { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`Could not create the ${lang} browser demo seed`)
}
