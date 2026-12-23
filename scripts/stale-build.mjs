#!/usr/bin/env node
// `pnpm check:stale`: does a running copy of the app serve the build that is in .next? A server left running across a
// `pnpm build` keeps the old build in memory while its files are gone from disk; open pages then fail with "The archive is
// updating or unreachable". This names it. Exit 0: same build (or nothing to compare with --quiet-missing); 1: stale; 2: no answer.
//   pnpm check:stale                      every copy recorded in .local/run (dev:local, review copy, browser checks)
//   pnpm check:stale --port 3811          the copy on that port
//   pnpm check:stale http://host:port     any address
import { pidFiles, staleBuildCheck } from './stand-lib.mjs'

const argv = process.argv.slice(2)
const i = argv.indexOf('--port')
const targets = argv.filter((a) => /^https?:\/\//.test(a))
if (i >= 0) targets.push(`http://127.0.0.1:${argv[i + 1]}`)
if (!targets.length) for (const f of pidFiles()) if (f.port) targets.push(`http://127.0.0.1:${f.port}`)
if (!targets.length) { console.log('check:stale: no running copy is recorded in .local/run; name one with --port or an address'); process.exit(argv.includes('--quiet-missing') ? 0 : 2) }
let stale = false, missing = false
for (const B of targets) {
  const r = await staleBuildCheck(B)
  console.log(`${r.ok === true ? 'ok   ' : r.ok === false ? 'STALE' : 'n/a  '} ${r.message}`)
  if (r.ok === false) stale = true
  if (r.ok === null) missing = true
}
process.exit(stale ? 1 : missing && !argv.includes('--quiet-missing') ? 2 : 0)
