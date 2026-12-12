// `pnpm smoke` (scripts/smoke-deployed.mjs) against this throwaway instance, with its session: the live channel must open at
// once, uncompressed, with no-cache, no-transform and X-Accel-Buffering: no. Everything it reports as FAIL fails this check.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { ok, finish, O, COOKIE } from './lib.mjs'

const script = fileURLToPath(new URL('../../scripts/smoke-deployed.mjs', import.meta.url))
const r = spawnSync(process.execPath, [script, O], { env: { ...process.env, SMOKE_COOKIE: COOKIE }, encoding: 'utf8', timeout: 90000 })
const out = r.stdout ?? ''
console.log(out.trim())
const lines = out.split('\n')
for (const name of ['the live channel opens with your session', 'the live channel is not compressed on the way', 'the live channel says no-cache, no-transform', 'the live channel says X-Accel-Buffering: no', 'its first event (the version) arrives at once']) {
  ok(`smoke: ${name}`, lines.some((l) => l.startsWith('PASS') && l.includes(name)), lines.find((l) => l.includes(name)) ?? 'not reported')
}
ok('smoke: nothing failed', !/^FAIL /m.test(out), `exit ${r.status}`)
finish()
