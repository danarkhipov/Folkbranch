#!/usr/bin/env node
// Looks at the app the way a person does: starts a built copy on an invented family and runs the browser checks in
// tests/ui (and the map scenario in tests/e2e). Phone and desktop sizes, the map's layers, the chronicle, speed after a reload.
//   node scripts/ui-check.mjs                 the checks that gate a pull request
//   node scripts/ui-check.mjs --perf          also the speed budgets (a family of 2,000; slower, for a nightly run)
//   node scripts/ui-check.mjs --no-build      use the build already in .next
//   node scripts/ui-check.mjs layout          only the checks named "layout", or whose file name contains the word
// Screenshots of every state it looked at go to ./ui-shots (UI_SHOTS=dir to move them), for the pull request.
// The list of checks and how one runs are in tests/ui/checks.mjs; `pnpm verify` (scripts/verify.mjs) runs the same list with a
// retry, timings and a summary. Ports come from scripts/stand-lib.mjs: a busy one is skipped, UI_PORT_SHIFT moves them all.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pickChecks, runCheck } from '../tests/ui/checks.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const perf = args.includes('--perf')
const only = args.filter((a) => !a.startsWith('--'))
const shots = path.resolve(process.env.UI_SHOTS ?? path.join(root, 'ui-shots'))
rmSync(shots, { recursive: true, force: true }); mkdirSync(shots, { recursive: true })

if (!args.includes('--no-build') && !existsSync(path.join(root, '.next/BUILD_ID'))) {
  console.log('== pnpm build')
  if (spawnSync('pnpm', ['build'], { cwd: root, stdio: 'inherit' }).status !== 0) process.exit(1)
}

const checks = pickChecks(only, { perf })
let failed = 0
for (const c of checks) {
  console.log(`== ${c.file}${c.variant ? ` (${c.variant})` : ''}`)
  if (!(await runCheck(c, { shots })).ok) failed++
}
console.log(`\n${checks.length - failed} of ${checks.length} checks passed; screenshots in ${shots} (${existsSync(shots) ? readdirSync(shots).length : 0} files)`)
process.exit(failed ? 1 : 0)
