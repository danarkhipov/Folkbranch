#!/usr/bin/env node
// `pnpm verify`: everything a change must pass before it is uploaded, in one command, in order, stopping at the first failure,
// with a summary table at the end. See docs/TESTING.md.
//
//   pnpm verify                      types, translations, ESLint, the ratchets, every unit test, the site, the build,
//                                    every browser check: the set before a release
//   pnpm verify --quick              types, translations, ESLint and the fast unit tests (under a minute)
//   pnpm verify --ui layout,toast    the browser stage runs only these checks (names from tests/ui/checks.mjs, or part of a file name)
//   pnpm verify --since main         only the unit tests related to files changed since main, and only the browser checks
//                                    scripts/verify-map.json maps them to (with --ui: both sets)
//   pnpm verify --keep-going         run every stage even after a failure
//   pnpm verify --only tsc,eslint    only these stages (tsc, i18n, eslint, ratchets, unit, site, build, ui)
//   pnpm verify --skip build         leave stages out
//   pnpm verify --shard 2/4          the second of four browser groups balanced by runtime
//   pnpm verify --jobs 4             four browser checks at a time; those that measure time run one by one after them
//   pnpm verify --build              build even when .next is newer than every source (it is skipped then otherwise)
//   pnpm verify --perf               the browser stage includes the speed budgets
//   pnpm verify --verbose            stream every stage's output (otherwise it goes to .local/verify/<stage>.log)
//
// A failed browser check is run once more, alone, with a fresh app: one that passes then is reported as "flaky" and does not
// fail the run; one that fails twice does. Browsers are always Playwright's own Chromium (FG_CHANNEL=bundled), never Google
// Chrome. Ports come from scripts/stand-lib.mjs (free ones, UI_PORT_SHIFT honoured), and a lock in .local/locks/next.lock keeps a
// second verify, a rehearsal or a review:restart build in this folder from replacing the .next this one is testing.
import { uiShards } from './ui-shards.mjs'
import { spawn } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { acquireLock, buildIsCurrent, pidFiles, reapOrphans, root, staleBuildCheck } from './stand-lib.mjs'
import { changedSince, checksFor } from './verify-select.mjs'

const argv = process.argv.slice(2)
const flag = (n) => argv.includes(n)
const value = (n) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : undefined }
const list = (n) => (value(n) ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const die = (m) => { console.error(`verify: ${m}`); process.exit(2) }

const STAGES = ['tsc', 'i18n', 'eslint', 'ratchets', 'unit', 'site', 'build', 'ui']
const quick = flag('--quick')
const keepGoing = flag('--keep-going')
const verbose = flag('--verbose') || !!process.env.CI
const since = value('--since')
const uiNames = list('--ui')
const shard = value('--shard')
const jobs = Math.max(1, Number(value('--jobs') ?? process.env.UI_JOBS ?? 1) || 1)
for (const s of [...list('--only'), ...list('--skip')]) if (!STAGES.includes(s)) die(`unknown stage ${s}; stages: ${STAGES.join(', ')}`)
let stages = quick ? ['tsc', 'i18n', 'eslint', 'unit'] : STAGES
if (list('--only').length) stages = STAGES.filter((s) => list('--only').includes(s))
stages = stages.filter((s) => !list('--skip').includes(s))
if (shard && !/^\d+\/\d+$/.test(shard)) die('--shard takes i/n, e.g. 2/4')

const logs = path.join(root, '.local/verify')
const shots = path.resolve(process.env.UI_SHOTS ?? path.join(root, 'ui-shots'))
// Never Google Chrome on this computer: Playwright's own Chromium, with no keychain prompt.
if (!process.env.FG_CHANNEL || process.env.FG_CHANNEL === 'chrome') process.env.FG_CHANNEL = 'bundled'

let release
try { release = acquireLock('next') } catch (e) { die(e.message) }
rmSync(logs, { recursive: true, force: true }); mkdirSync(logs, { recursive: true })
await reapOrphans({ log: (m) => console.log(`verify: ${m}`) })

const fmt = (ms) => (ms >= 60000 ? `${Math.floor(ms / 60000)}m${String(Math.round((ms % 60000) / 1000)).padStart(2, '0')}s` : `${(ms / 1000).toFixed(1)}s`)
const tail = (file, n = 40) => { try { return readFileSync(file, 'utf8').replace(/\x1b\[[0-9;]*m/g, '').trimEnd().split('\n').slice(-n).join('\n') } catch { return '' } }

/** Runs a command, its output to a log (and to the terminal with --verbose). Resolves the exit code. */
function run(name, cmd, args, env = {}) {
  const log = path.join(logs, `${name}.log`)
  const out = createWriteStream(log)
  out.write(`$ ${cmd} ${args.join(' ')}\n`)
  return new Promise((done) => {
    const child = spawn(cmd, args, { cwd: root, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
    const both = (d) => { out.write(d); if (verbose) process.stdout.write(d) }
    child.stdout.on('data', both); child.stderr.on('data', both)
    child.on('error', (e) => { out.write(String(e)); out.end(() => done(1)) })
    child.on('exit', (code, sig) => out.end(() => done(sig ? 1 : code)))
  })
}

const results = []
const warnings = []
let failedAny = false
const record = (r) => { results.push(r); if (r.result === 'FAIL') failedAny = true; const mark = r.result === 'PASS' ? 'ok  ' : r.result === 'SKIP' ? 'skip' : r.result === 'FLAKY' ? 'flky' : 'FAIL'; console.log(`${mark} ${r.stage.padEnd(9)} ${fmt(r.ms).padStart(7)}  ${r.note ?? ''}`) }

async function stage(name, fn) {
  if (failedAny && !keepGoing) { results.push({ stage: name, result: 'NOT RUN', ms: 0, note: 'an earlier stage failed' }); return }
  console.log(`\n▶ ${name}`)
  const t = Date.now()
  const r = await fn()
  record({ stage: name, ms: Date.now() - t, ...r })
  if (r.result === 'FAIL' && r.log && !verbose) console.log(`--- last lines of ${path.relative(root, r.log)} ---\n${tail(r.log)}\n---`)
}
const simple = (name, cmd, args, note) => async () => {
  const code = await run(name, cmd, args)
  return { result: code === 0 ? 'PASS' : 'FAIL', log: path.join(logs, `${name}.log`), note: code === 0 ? note : `exit ${code}` }
}

const started = Date.now()
const uiRows = []
console.log(`verify: stages ${stages.join(' → ')}${since ? `; since ${since}` : ''}${keepGoing ? '; keep going' : '; stop at the first failure'}. Logs: ${path.relative(root, logs)}/`)

try {
  if (stages.includes('tsc')) await stage('tsc', simple('tsc', 'pnpm', ['exec', 'tsc', '--noEmit', '-p', 'tsconfig.json'], 'no type errors'))
  if (stages.includes('i18n')) await stage('i18n', simple('i18n', 'pnpm', ['i18n:check'], 'every language complete'))
  if (stages.includes('eslint')) await stage('eslint', async () => {
    // Errors fail; a suppression in eslint-suppressions.json that no longer occurs only gets a note (pnpm exec eslint . --prune-suppressions).
    const code = await run('eslint', 'pnpm', ['exec', 'eslint', '.', '--pass-on-unpruned-suppressions'])
    const text = tail(path.join(logs, 'eslint.log'), 8)
    const counts = text.match(/(\d+) problems? \((\d+) errors?, (\d+) warnings?\)/)
    const unpruned = /suppressions left that do not occur/.test(text) ? '; old suppressions to prune: pnpm exec eslint . --prune-suppressions' : ''
    return { result: code === 0 ? 'PASS' : 'FAIL', log: path.join(logs, 'eslint.log'), note: (counts ? `${counts[2]} errors, ${counts[3]} warnings` : code === 0 ? '0 errors' : `exit ${code}`) + unpruned }
  })
  // The ratchet test files a release has (the UI-kit and modularity ones come with the release that adds the kit).
  const ratchetTests = ['tests/modularity.test.ts', 'tests/ui-inventory.test.ts'].filter((f) => existsSync(path.join(root, f)))
  if (stages.includes('ratchets')) await stage('ratchets', async () => {
    // The UI-kit and modularity numbers may only go down (docs/ui-inventory.json, docs/modularity-baseline.json); no import cycle.
    const a = ratchetTests.length ? await run('ratchets', 'pnpm', ['exec', 'vitest', 'run', ...ratchetTests]) : 0
    const b = a === 0 || keepGoing ? await run('cycles', 'pnpm', ['exec', 'madge', '--circular', '--extensions', 'ts,tsx', '--ts-config', 'tsconfig.json', 'app', 'components', 'lib']) : 1
    return { result: a === 0 && b === 0 ? 'PASS' : 'FAIL', log: path.join(logs, a !== 0 ? 'ratchets.log' : 'cycles.log'), note: a !== 0 ? 'a UI-kit or modularity number went up' : b !== 0 ? 'an import cycle' : ratchetTests.length ? 'UI kit, modularity, no cycles' : 'no import cycles (this release has no UI-kit or modularity ratchets)' }
  })
  if (stages.includes('unit')) await stage('unit', async () => {
    // The ratchet files already ran in their own stage (unless it was left out); the migration suites run here with the rest.
    const ex = stages.includes('ratchets') ? ratchetTests.flatMap((f) => ['--exclude', f]) : []
    // --quick: the fast set (vitest.config.mts). Otherwise the slow one too; the site has a stage of its own.
    const sets = quick ? ['--project', 'fast'] : ['--project', 'fast', '--project', 'slow']
    const code = await run('unit', 'pnpm', ['exec', 'vitest', 'run', ...sets, ...ex, ...(since ? ['--changed', since, '--passWithNoTests'] : [])])
    const sum = tail(path.join(logs, 'unit.log'), 12).match(/Tests\s+(.+)/)
    return { result: code === 0 ? 'PASS' : 'FAIL', log: path.join(logs, 'unit.log'), note: (sum?.[1]?.trim() ?? `exit ${code}`) + (since ? ` (changed since ${since})` : '') }
  })
  // The public site is generated again at release time, so it is checked there and not on every change.
  if (stages.includes('site')) await stage('site', async () => {
    if (since) return { result: 'SKIP', note: 'checked before a release: pnpm test:site' }
    const code = await run('site', 'pnpm', ['exec', 'vitest', 'run', '--project', 'site'])
    return { result: code === 0 ? 'PASS' : 'FAIL', log: path.join(logs, 'site.log'), note: code === 0 ? 'the public site matches this version' : `exit ${code}` }
  })
  if (stages.includes('build')) await stage('build', async () => {
    const b = buildIsCurrent()
    if (b.current && !flag('--build')) return { result: 'SKIP', note: `.next is newer than every source (newest: ${b.newest.file}); --build to force` }
    const code = await run('build', 'pnpm', ['build'])
    return { result: code === 0 ? 'PASS' : 'FAIL', log: path.join(logs, 'build.log'), note: code === 0 ? 'pnpm build' : `exit ${code}` }
  })
  // The stale-build guard: a copy of the app left running here (dev:local, the review copy) that no longer serves .next.
  if (stages.includes('build') || stages.includes('ui')) {
    for (const f of pidFiles().filter((x) => x.port && x.kind === 'dev-local')) {
      const s = await staleBuildCheck(`http://127.0.0.1:${f.port}`)
      if (s.ok === false) { warnings.push(s.message); console.log(`verify: ${s.message}`) }
    }
  }
  if (stages.includes('ui')) await stage('ui', async () => {
    if (!existsSync(path.join(root, '.next/BUILD_ID'))) return { result: 'FAIL', note: 'no build in .next (run without --skip build)' }
    const b = buildIsCurrent()
    if (!b.current) console.log(`verify: note: ${b.newest.file} is newer than the build in .next; the browser checks test the build`)
    const { CHECKS, pickChecks, runCheck } = await import('../tests/ui/checks.mjs')
    const { chromium } = await import('playwright-core')
    if (!existsSync(chromium.executablePath())) return { result: 'FAIL', note: `Playwright's Chromium is missing: pnpm exec playwright-core install chromium` }
    let picked = []
    const perf = flag('--perf')
    if (!since && !uiNames.length) picked = pickChecks([], { perf })
    else {
      if (uiNames.length) picked.push(...pickChecks(uiNames, { perf }))
      if (since) {
        let m
        try { m = checksFor(changedSince(since), CHECKS) } catch (e) { return { result: 'FAIL', note: e.message } }
        for (const w of m.why) console.log(`   ${w}`)
        picked.push(...(m.all ? pickChecks([], { perf }) : m.names.length ? pickChecks(m.names, { perf }) : []))
      }
      picked = CHECKS.filter((c) => picked.includes(c))
    }
    if (uiNames.length && !pickChecks(uiNames, { perf }).length) return { result: 'FAIL', note: `--ui ${uiNames.join(',')} names no check` }
    if (shard) {
      const [i, n] = shard.split('/').map(Number)
      if (i < 1 || i > n || !Number.isSafeInteger(n)) die('Invalid shard: ' + shard)
      picked = uiShards(picked, n, value('--dedicated-ui'))[i - 1].checks
    }
    if (!picked.length) return { result: 'SKIP', note: 'no browser check concerns the changed files' }
    rmSync(shots, { recursive: true, force: true }); mkdirSync(shots, { recursive: true })
    console.log(`   ${picked.length} check(s): ${picked.map((c) => c.name).join(', ')}`)
    const slugOf = (c) => c.name.replace(/[^a-zA-Z0-9@-]/g, '_')
    const attempt = (c, suffix, quiet) => runCheck(c, { shots, log: path.join(logs, 'ui', `${slugOf(c)}${suffix}.log`), quiet: quiet || !verbose })
    /** Records a check after its first run: a failed one is run once more, alone, with a fresh app. */
    const settle = async (c, first) => {
      let row = { name: c.name, result: first.ok ? 'PASS' : 'FAIL', ms: first.ms, log: first.log }
      if (!first.ok) {
        // A pass now means the first failure came from contention, not from the code.
        console.log(`     ${c.name} failed (${fmt(first.ms)}); running it again alone`)
        const again = await attempt(c, '.retry')
        row = { name: c.name, result: again.ok ? 'FLAKY' : 'FAIL', ms: first.ms + again.ms, log: again.log, firstLog: first.log }
        if (!again.ok) { failedAny = true; if (!verbose) console.log(`--- last lines of ${path.relative(root, again.log)} ---\n${tail(again.log, 30)}\n---`) }
      }
      uiRows.push(row)
      console.log(`   ${row.result.padEnd(5)} ${c.name.padEnd(28)} ${fmt(row.ms).padStart(7)}${row.result === 'FLAKY' ? '  (failed once, passed alone: see ' + path.relative(root, row.firstLog) + ')' : ''}`)
    }
    // Side by side first (each check has its own app and port), their failures held back so that a retry is really alone.
    const together = jobs > 1 ? picked.filter((c) => !c.alone) : []
    const queue = [...together], failedTogether = []
    await Promise.all(Array.from({ length: jobs > 1 ? jobs : 0 }, async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        const first = await attempt(c, '', true)
        if (first.ok) await settle(c, first)
        else failedTogether.push([c, first])
      }
    }))
    for (const [c, first] of failedTogether) await settle(c, first)
    for (const c of picked.filter((x) => !together.includes(x))) {
      if (failedAny && !keepGoing) { uiRows.push({ name: c.name, result: 'NOT RUN', ms: 0 }); continue }
      await settle(c, await attempt(c, ''))
    }
    const fails = uiRows.filter((r) => r.result === 'FAIL').length, flaky = uiRows.filter((r) => r.result === 'FLAKY').length
    // The stage itself is already counted as failed above when a check failed twice.
    if (fails) failedAny = false
    return { result: fails ? 'FAIL' : 'PASS', note: `${uiRows.filter((r) => r.result === 'PASS').length} passed, ${flaky} flaky (passed on retry), ${fails} failed${uiRows.some((r) => r.result === 'NOT RUN') ? ', rest not run' : ''}` }
  })
} finally {
  release?.()
}

// The summary: every stage, then every browser check, slowest first.
const total = Date.now() - started
console.log(`\n${'='.repeat(72)}\nverify summary (${fmt(total)})\n${'-'.repeat(72)}`)
console.log(`${'stage'.padEnd(10)}${'result'.padEnd(9)}${'time'.padStart(8)}  note`)
for (const s of STAGES.filter((x) => stages.includes(x))) {
  const r = results.find((x) => x.stage === s) ?? { result: 'NOT RUN', ms: 0, note: '' }
  console.log(`${s.padEnd(10)}${r.result.padEnd(9)}${fmt(r.ms).padStart(8)}  ${r.note ?? ''}`)
}
if (uiRows.length) {
  console.log(`${'-'.repeat(72)}\n${'browser check'.padEnd(30)}${'result'.padEnd(9)}${'time'.padStart(8)}`)
  for (const r of [...uiRows].sort((a, b) => (a.result === b.result ? b.ms - a.ms : ['FAIL', 'FLAKY', 'NOT RUN', 'PASS'].indexOf(a.result) - ['FAIL', 'FLAKY', 'NOT RUN', 'PASS'].indexOf(b.result)))) console.log(`${r.name.padEnd(30)}${r.result.padEnd(9)}${fmt(r.ms).padStart(8)}`)
  const flaky = uiRows.filter((r) => r.result === 'FLAKY')
  if (flaky.length) console.log(`\nflaky (failed once, passed alone; not a failure, but look): ${flaky.map((r) => r.name).join(', ')}`)
}
for (const w of warnings) console.log(`\nwarning: ${w}`)
const ok = results.every((r) => r.result === 'PASS' || r.result === 'SKIP')
// In GitHub Actions the same table goes to the job's summary page.
if (process.env.GITHUB_STEP_SUMMARY) {
  const md = [`### pnpm verify: ${ok ? 'PASS' : 'FAIL'} (${fmt(total)})`, '', '| stage | result | time | note |', '|---|---|---|---|',
    ...results.map((r) => `| ${r.stage} | ${r.result} | ${fmt(r.ms)} | ${String(r.note ?? '').replace(/\|/g, '/')} |`),
    ...(uiRows.length ? ['', '| browser check | result | time |', '|---|---|---|', ...uiRows.map((r) => `| ${r.name} | ${r.result} | ${fmt(r.ms)} |`)] : []),
    ...warnings.map((w) => `\n> warning: ${w}`), '']
  try { writeFileSync(process.env.GITHUB_STEP_SUMMARY, md.join('\n') + '\n', { flag: 'a' }) } catch {}
}
writeFileSync(path.join(logs, 'summary.json'), JSON.stringify({ ok, total, stages: results, ui: uiRows, since: since ?? null, at: new Date().toISOString() }, null, 1))
console.log(`${'='.repeat(72)}\n${ok ? 'PASS' : 'FAIL'}: ${ok ? 'nothing broke' : results.filter((r) => r.result === 'FAIL').map((r) => r.stage).join(', ') + ' failed'}. Logs in ${path.relative(root, logs)}/${uiRows.length ? `, screenshots in ${path.relative(root, shots)}/` : ''}`)
process.exit(ok ? 0 : 1)
