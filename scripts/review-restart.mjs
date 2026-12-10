#!/usr/bin/env node
// `pnpm review:restart`: (re)starts the review copy of the app, the one a person opens to look at a change, and checks it before
// saying it is ready. Prints only the address. See docs/TESTING.md, "The review copy".
//   pnpm review:restart                        port 3811, Russian test archive
//   pnpm review:restart --port 3921 --lang en  another port and archive language (the language only matters for a fresh seed)
//   pnpm review:restart --build                build even when .next looks current
//   pnpm review:restart --reset                a fresh test archive (passed to dev:local)
//   pnpm review:restart --stop                 only stop the review copy on that port
//
// 1. Stops the previous copy: the one recorded in .local/run/dev-local-<port>.json, then whatever Folkbranch server still listens
//    on the port. Anything else on the port is left alone and named.
// 2. Builds when a source is newer than .next (or with --build).
// 3. Starts `pnpm dev:local --prod` in the background (its output: .local/run/review-<port>.log).
// 4. Waits for /api/health, then checks: / sends a visitor to /dev-login; /dev-login signs in; the chart page answers with the app
//    shell and its scripts load; /api/version names the build in .next (the stale-build guard).
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, openSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { acquireLock, buildIsCurrent, describeOwner, isAppServer, pidAlive, portIsFree, portOwner, readPidFile, removePidFile, root, RUN_DIR, signalGroup, sleep, staleBuildCheck, stopGroup, waitHealthy } from './stand-lib.mjs'

const argv = process.argv.slice(2)
const value = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined }
const flag = (n) => argv.includes(n)
const port = Number(value('--port') ?? 3811)
const lang = value('--lang') ?? 'ru'
const B = `http://127.0.0.1:${port}`
const log = path.join(RUN_DIR, `review-${port}.log`)
const die = (m, withLog = false) => {
  console.error(`review:restart: ${m}`)
  if (withLog) { try { console.error(`--- ${path.relative(root, log)} ---\n${readFileSync(log, 'utf8').trimEnd().split('\n').slice(-30).join('\n')}`) } catch {} }
  process.exit(1)
}
if (!Number.isInteger(port) || port < 1 || port > 65535) die('--port is not a port')
const note = (m) => { if (flag('--verbose')) console.error(m) }

// 1. The previous copy.
const recorded = readPidFile(`dev-local-${port}`)
if (recorded) {
  note(`stopping the review copy recorded for port ${port} (server ${recorded.pid}, launcher ${recorded.parent})`)
  if (pidAlive(recorded.parent)) signalGroup(recorded.parent, 'SIGTERM')
  await stopGroup(recorded.pid)
  removePidFile(`dev-local-${port}`)
}
for (let i = 0; i < 50 && !(await portIsFree(port)); i++) {
  const owner = portOwner(port)
  if (!owner) { await sleep(100); continue }
  if (!isAppServer(owner)) die(`port ${port} is taken by ${describeOwner(owner)}, which is not a Folkbranch server; not touching it`)
  note(`stopping ${describeOwner(owner)}`)
  await stopGroup(owner.pid)
  if (pidAlive(owner.pid)) { try { process.kill(owner.pid, 'SIGKILL') } catch {} }
  await sleep(200)
}
if (!(await portIsFree(port))) die(`port ${port} is still taken by ${describeOwner(portOwner(port))}`)
if (flag('--stop')) { console.log(`stopped ${B}/`); process.exit(0) }

// 2. The build.
mkdirSync(RUN_DIR, { recursive: true })
const b = buildIsCurrent()
if (flag('--build') || !b.current) {
  note(b.local ? `${b.newest.file} is newer than the build; building` : 'no build; building')
  // Not while a verify or a rehearsal in this folder is testing the build that is there.
  let unlock
  try { unlock = acquireLock('next') } catch (e) { die(e.message) }
  const out = openSync(path.join(RUN_DIR, `review-${port}.build.log`), 'w')
  const r = spawnSync('pnpm', ['build'], { cwd: root, stdio: ['ignore', flag('--verbose') ? 'inherit' : out, flag('--verbose') ? 'inherit' : out] })
  unlock()
  if (r.status !== 0) die(`pnpm build failed: see ${path.relative(root, path.join(RUN_DIR, `review-${port}.build.log`))}`)
}

// 3. Start, detached: the copy outlives this command; dev:local records it and stops its server when it is stopped.
mkdirSync(RUN_DIR, { recursive: true })
const fd = openSync(log, 'w')
const child = spawn(process.execPath, [path.join(root, 'scripts/dev-local.mjs'), '--prod', '--port', String(port), '--lang', lang, ...(flag('--reset') ? ['--reset'] : [])], { cwd: root, detached: true, stdio: ['ignore', fd, fd], env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } })
child.unref()
try { await waitHealthy(B, { ms: 180000, child }) } catch (e) { die(e.message, true) }
// dev:local seeds a fresh archive after the health check answers: wait for its pid file and for the archive to have an owner.
for (let i = 0; i < 100 && !readPidFile(`dev-local-${port}`); i++) await sleep(100)

// 4. The checks a person would otherwise do by eye.
const problems = []
const get = (p, headers = {}) => fetch(B + p, { redirect: 'manual', headers, signal: AbortSignal.timeout(30000) })
let home = null
for (let i = 0; i < 60; i++) { home = await get('/').catch(() => null); if (home && home.status >= 300 && home.status < 400 && /\/dev-login/.test(home.headers.get('location') ?? '')) break; await sleep(500) }
if (!home || !/\/dev-login/.test(home.headers.get('location') ?? '')) problems.push(`GET / answered ${home?.status} ${home?.headers.get('location') ?? ''}, not a redirect to /dev-login (is developer sign-in on? see SECURITY.md)`)
const login = await get('/dev-login').catch(() => null)
const cookie = (login?.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ')
if (!login || login.status !== 302 || !cookie) problems.push(`/dev-login answered ${login?.status} without a session: the archive is not a test archive, or it has more than one account`)
else {
  const page = await get('/', { cookie })
  const html = await page.text()
  if (page.status !== 200) problems.push(`the chart page answered ${page.status}`)
  if (!/<html[^>]*lang=/.test(html) || !/_next\/static\//.test(html)) problems.push('the chart page is not the app shell (no <html lang> or no scripts)')
  if (/updating or unreachable/i.test(html)) problems.push('the chart page says the archive is updating or unreachable')
  const asset = html.match(/\/_next\/static\/[^"'\s)]+\.js/)?.[0]
  if (asset) { const a = await get(asset); if (a.status !== 200) problems.push(`a script of the page (${asset}) answered ${a.status}`) } else problems.push('the chart page names no script')
  const graph = await get('/api/v1/graph', { cookie, origin: B })
  const g = graph.ok ? await graph.json().catch(() => null) : null
  if (!g?.persons?.length) problems.push(`the family does not load: /api/v1/graph answered ${graph.status} with ${g?.persons?.length ?? 0} people`)
}
const stale = await staleBuildCheck(B)
if (stale.ok === false) problems.push(stale.message)
else if (stale.ok === null) problems.push(`the build could not be compared: ${stale.message}`)
if (problems.length) die(`the review copy at ${B}/ started, but:\n - ${problems.join('\n - ')}`, true)
console.log(`${B}/`)
process.exit(0)
