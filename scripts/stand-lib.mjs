// The test stand's plumbing, shared by `pnpm verify`, the browser checks (tests/ui/serve.mjs), `pnpm dev:local`,
// `pnpm review:restart`, the release rehearsal and the smoke script. Nothing here touches an archive.
//
// - Ports: one helper picks them (takePort). A port is reserved by a small file in the system's temp folder, so two runs on one
//   computer (two agents, two worktrees) never pick the same one; UI_PORT_SHIFT still moves the preferred numbers.
// - Servers: started in their own process group (spawnGroup) and stopped as a group (stopGroup), so `pnpm exec`, `next start`
//   and its workers all go together. Each one is written to a pid file in .local/run with the pid of the process that started it;
//   reapOrphans() stops a server whose starter died without cleaning up (killed with -9, a closed terminal).
// - Builds: the build a running server answers with (/api/version) against the one in .next: a server left running across a
//   `pnpm build` serves pages of a build that is no longer on disk ("The archive is updating or unreachable").
// - A lock (acquireLock) so two runs of `pnpm verify` in one folder cannot trample each other's .next.
import { execFileSync, spawn } from 'node:child_process'
import { linkSync, mkdtempSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, readlinkSync, rmSync, statSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('..', import.meta.url))
export const RUN_DIR = path.join(root, '.local/run')
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const win = process.platform === 'win32'

// ---------------------------------------------------------------------------------------------------------------- processes

/** True while a process with this pid exists (EPERM: it exists, it is someone else's). */
export function pidAlive(pid) {
  if (!pid || pid <= 0) return false
  try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' }
}

/** The command line of a process (its program name only where `ps` is not allowed), or '' when it is gone or unreadable. */
export function commandOf(pid) {
  if (win || !pidAlive(pid)) return ''
  try { return execFileSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch {}
  try { return (execFileSync('lsof', ['-a', '-p', String(pid), '-d', 'txt', '-Fn'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').find((l) => l.startsWith('n')) ?? '').slice(1) } catch { return '' }
}

/** The working folder of a process ('' when unknown). */
export function cwdOf(pid) {
  if (win) return ''
  if (process.platform === 'linux') { try { return readlinkSync(`/proc/${pid}/cwd`) } catch {} }
  try { return (execFileSync('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').find((l) => l.startsWith('n')) ?? '').slice(1) } catch { return '' }
}

/** Who listens on 127.0.0.1:port (any address, in fact): { pid, command, cwd }, or null. */
export function portOwner(port) {
  if (win) return null
  let out = ''
  try { out = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fp'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return null }
  const pid = Number(out.split('\n').find((l) => l.startsWith('p'))?.slice(1))
  return pid ? { pid, command: commandOf(pid), cwd: cwdOf(pid) } : null
}

/** "pid 123 (node …/next start -p 3811), started in /path" */
export const describeOwner = (o) => (o ? `pid ${o.pid} (${o.command.slice(0, 120) || 'unknown command'})${o.cwd ? `, started in ${o.cwd}` : ''}` : 'nobody')

/** The folder holds a checkout of this app (its package.json is named folkbranch). */
const isCheckout = (dir) => { try { return JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')).name === 'folkbranch' } catch { return false } }
/**
 * Looks like a Folkbranch server (next start / next dev / dev-local, or node started in a checkout of this app), the only kind
 * of process this stand will stop by port or pid file.
 */
export const isAppServer = (o) => !!o && (/next(-server|\/dist\/bin\/next| start| dev)|dev-local\.mjs/.test(o.command) || (/(^|\/)node(\s|$)/.test(o.command) && !!o.cwd && isCheckout(o.cwd)))

const groups = new Map()
/** Starts a process in a group of its own; stopGroup(child.pid) stops it with everything it started. */
export function spawnGroup(cmd, args, options = {}) {
  const child = spawn(cmd, args, { ...options, detached: !win })
  groups.set(child.pid, child)
  child.on('exit', () => groups.delete(child.pid))
  return child
}

/** Sends a signal to a whole group; falls back to the one process. Returns false when nothing was there. */
export function signalGroup(pid, signal = 'SIGTERM') {
  if (!pid) return false
  if (!win) { try { process.kill(-pid, signal); return true } catch {} }
  try { process.kill(pid, signal); return true } catch { return false }
}

/** True while anything of the group is alive (a group outlives its leader when a worker is still there). */
function groupAlive(pid) {
  if (win) return pidAlive(pid)
  try { process.kill(-pid, 0); return true } catch (e) { return e.code === 'EPERM' || pidAlive(pid) }
}

/** SIGTERM to the group, SIGKILL after `ms` when something is still there. Resolves when all of it is gone. */
export async function stopGroup(pid, ms = 5000) {
  if (!pid || !groupAlive(pid)) return
  signalGroup(pid, 'SIGTERM')
  const end = Date.now() + ms
  while (Date.now() < end && groupAlive(pid)) await sleep(100)
  if (groupAlive(pid)) { signalGroup(pid, 'SIGKILL'); for (let i = 0; i < 30 && groupAlive(pid); i++) await sleep(100) }
}

const cleanups = new Set()
let hooked = false
/** Runs `fn` (synchronous: the process is ending) on exit, Ctrl+C, SIGTERM or SIGHUP, once. Returns a function that unregisters it. */
export function onCleanup(fn) {
  cleanups.add(fn)
  if (!hooked) {
    hooked = true
    const all = () => { for (const f of [...cleanups]) { cleanups.delete(f); try { f() } catch {} } }
    process.on('exit', all)
    for (const [sig, n] of [['SIGINT', 2], ['SIGTERM', 15], ['SIGHUP', 1]]) process.on(sig, () => { all(); process.exit(128 + n) })
  }
  return () => cleanups.delete(fn)
}

// Whatever is still running when this process ends goes with it: no `next start` outlives the script that started it.
onCleanup(() => { for (const pid of groups.keys()) signalGroup(pid, 'SIGKILL') })

// ---------------------------------------------------------------------------------------------------------------- pid files

/** Records a server: its pid (the group), the pid of the process that started it, its port and what it is. */
export function writePidFile(name, info) {
  mkdirSync(RUN_DIR, { recursive: true })
  const file = path.join(RUN_DIR, `${name}.json`)
  writeFileSync(file, JSON.stringify({ ...info, parent: info.parent ?? process.pid, root, startedAt: new Date().toISOString() }, null, 1))
  return file
}
export const readPidFile = (name) => { try { return JSON.parse(readFileSync(path.join(RUN_DIR, `${name}.json`), 'utf8')) } catch { return null } }
export const removePidFile = (name) => rmSync(path.join(RUN_DIR, `${name}.json`), { force: true })
export const pidFiles = () => { try { return readdirSync(RUN_DIR).filter((n) => n.endsWith('.json')).map((n) => ({ name: n.slice(0, -5), ...readPidFile(n.slice(0, -5)) })) } catch { return [] } }

/**
 * Stops the servers in .local/run whose starter is gone: what a killed `ui-check`, `verify` or `dev:local` left behind.
 * A pid is stopped only while its command still looks like one of ours (a pid can be reused by an unrelated program).
 */
export async function reapOrphans({ log = () => {} } = {}) {
  const reaped = []
  for (const f of pidFiles()) {
    if (!f.pid) { removePidFile(f.name); continue }
    if (!pidAlive(f.pid) && !groupAlive(f.pid)) { removePidFile(f.name); continue }
    if (f.parent && pidAlive(f.parent)) continue
    // The leader gone but its workers still there: the group id is still ours. Otherwise the command must look like ours.
    if (pidAlive(f.pid) && !isAppServer({ command: commandOf(f.pid), cwd: cwdOf(f.pid) })) { removePidFile(f.name); continue }
    log(`stopping a leftover server on port ${f.port} (pid ${f.pid}; the process that started it, ${f.parent}, is gone)`)
    await stopGroup(f.pid)
    removePidFile(f.name)
    reaped.push(f)
  }
  return reaped
}

// ---------------------------------------------------------------------------------------------------------------- ports

/** True when nothing listens on 127.0.0.1:port. */
export const portIsFree = (port) => new Promise((resolve) => { const s = net.createServer(); s.once('error', () => resolve(false)); s.listen(port, '127.0.0.1', () => s.close(() => resolve(true))) })

const RESERVED = path.join(os.homedir(), '.cache', 'folkbranch', 'ports')
const reservedBy = (port) => { try { return JSON.parse(readFileSync(path.join(RESERVED, String(port)), 'utf8')) } catch { return null } }
const mine = new Set()
onCleanup(() => { for (const p of mine) rmSync(path.join(RESERVED, String(p)), { force: true }) })

/** Gives a port back. */
export function releasePort(port) { mine.delete(port); rmSync(path.join(RESERVED, String(port)), { force: true }) }

/**
 * A free port, reserved for this process until releasePort() or its exit. Starts at `preferred` (+ UI_PORT_SHIFT when `shift`),
 * skips ports in use or reserved by another live process. `exact`: that port or an error naming who holds it.
 */
export async function takePort(preferred, { exact = false, shift = false, span = 400 } = {}) {
  const start = preferred + (shift ? Number(process.env.UI_PORT_SHIFT ?? 0) : 0)
  mkdirSync(RESERVED, { recursive: true, mode: 0o700 })
  for (let p = start; p < Math.min(65535, start + (exact ? 1 : span)); p++) {
    // UI_PORT_SHIFT can put a free server in the IRC range. Both the browser and the health probe reject it.
    if ((p >= 6665 && p <= 6669) || p === 6697) {
      if (exact) throw new Error(`port ${p} is blocked by fetch`)
      continue
    }
    const r = reservedBy(p)
    if (r && r.pid !== process.pid && pidAlive(r.pid)) { if (exact) throw new Error(`port ${p} is reserved by another test run (pid ${r.pid}: ${r.what ?? ''})`); continue }
    if (!(await portIsFree(p))) { if (exact) throw new Error(`port ${p} is taken by ${describeOwner(portOwner(p))}`); continue }
    const file = path.join(RESERVED, String(p))
    try {
      if (r) rmSync(file, { force: true })
      const fd = openSync(file, 'wx')
      writeFileSync(fd, JSON.stringify({ pid: process.pid, what: process.argv.slice(1, 3).join(' '), at: Date.now() }))
      closeSync(fd)
    } catch { if (exact) throw new Error(`port ${p} was just taken by another test run`); continue }
    mine.add(p)
    return p
  }
  throw new Error(`no free port from ${start}`)
}

// ---------------------------------------------------------------------------------------------------------------- builds

/** The build in .next: Next's BUILD_ID, the app's own build id (what /api/version answers), and when it was made. */
export function localBuild(dir = root) {
  const id = path.join(dir, '.next/BUILD_ID')
  if (!existsSync(id)) return null
  let build = ''
  try {
    const c = JSON.parse(readFileSync(path.join(dir, '.next/required-server-files.json'), 'utf8')).config
    build = c?.env?.NEXT_PUBLIC_FOLKBRANCH_BUILD || c?.deploymentId || ''
  } catch {}
  return { nextId: readFileSync(id, 'utf8').trim(), build, at: statSync(id).mtimeMs }
}

/** Two build ids are the same build (Next keeps a version of it with only letters, digits, - and _ as deploymentId). */
export const sameBuild = (a, b) => !!a && !!b && a.replace(/[^a-zA-Z0-9_-]/g, '-') === b.replace(/[^a-zA-Z0-9_-]/g, '-')

/** What a running server says it is: { build, protocol, state } from /api/version, or null when it does not answer. */
export async function serverBuild(B, ms = 5000) {
  try {
    const r = await fetch(new URL('/api/version', B), { signal: AbortSignal.timeout(ms) })
    const j = await r.json().catch(() => null)
    return j && typeof j.build === 'string' ? { ...j, status: r.status } : null
  } catch { return null }
}

/**
 * The stale-build guard: does the server at B run the build that is in .next? { ok, server, local, message }.
 * `ok: false` with a message that says what to do when it does not; `ok: null` when there is no server or no build to compare.
 */
export async function staleBuildCheck(B, dir = root) {
  const local = localBuild(dir)
  const server = await serverBuild(B)
  if (!server) return { ok: null, local, server, message: `${B} does not answer /api/version` }
  if (!local) return { ok: null, local, server, message: `no build in ${path.join(dir, '.next')}` }
  if (sameBuild(server.build, local.build)) return { ok: true, local, server, message: `${B} runs the build in .next (${local.build})` }
  return { ok: false, local, server, message: `STALE SERVER: ${B} runs build ${server.build}, but .next holds ${local.build || local.nextId}. Pages it serves ask for files that are no longer on disk ("The archive is updating or unreachable"). Restart it: pnpm review:restart --port ${new URL(B).port}` }
}

const SOURCES = ['app', 'components', 'lib', 'locales', 'public', 'plugins']
const SOURCE_FILES = ['next.config.ts', 'proxy.ts', 'instrumentation.ts', 'package.json', 'pnpm-lock.yaml', 'postcss.config.mjs', 'tsconfig.json']
/** The newest file the build is made from: { file, at }. */
export function newestSource(dir = root) {
  let best = { file: '', at: 0 }
  const see = (f) => { try { const t = statSync(f).mtimeMs; if (t > best.at) best = { file: path.relative(dir, f), at: t } } catch {} }
  const walk = (d) => { let names = []; try { names = readdirSync(d, { withFileTypes: true }) } catch { return } for (const n of names) { if (n.name === 'node_modules' || n.name.startsWith('.')) continue; const f = path.join(d, n.name); if (n.isDirectory()) walk(f); else see(f) } }
  for (const s of SOURCES) walk(path.join(dir, s))
  for (const f of SOURCE_FILES) see(path.join(dir, f))
  return best
}

/** Whether .next is newer than every source: { current, local, newest }. */
export function buildIsCurrent(dir = root) {
  const local = localBuild(dir)
  const newest = newestSource(dir)
  return { current: !!local && local.at >= newest.at, local, newest }
}

// ---------------------------------------------------------------------------------------------------------------- lock

/** One run at a time in this folder. Throws naming the holder when another live run has it; a dead holder's lock is taken over. */
export function acquireLock(name, what = process.argv.slice(1).join(' ')) {
  const dir = path.join(root, '.local/locks')
  mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${name}.lock`)
  // Publish complete metadata at once. A competing process must never see an empty lock.
  const staging = mkdtempSync(path.join(dir, '.holder-'))
  const owner = path.join(staging, 'owner')
  const record = JSON.stringify({ pid: process.pid, what, at: new Date().toISOString() })
  try {
    writeFileSync(owner, record, { flag: 'wx', mode: 0o600 })
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        linkSync(owner, file)
        const release = () => { try { if (readFileSync(file, 'utf8') === record) rmSync(file, { force: true }) } catch {} }
        onCleanup(release)
        return release
      } catch (e) {
        if (e.code !== 'EEXIST') throw e
        // Only one contender may inspect and remove a stale lock.
        const guard = file + '.reaping'
        mkdirSync(guard)
        try {
          let holder
          try { holder = JSON.parse(readFileSync(file, 'utf8')) } catch (err) {
            if (err.code === 'ENOENT') continue
            if (!(err instanceof SyntaxError)) throw err
          }
          if (holder && pidAlive(holder.pid)) throw new Error(`another ${name} run holds ${path.relative(root, file)}: pid ${holder.pid} (${holder.what}), since ${holder.at}. Wait for it, or stop it.`)
          rmSync(file, { force: true })
        } finally { rmSync(guard, { recursive: true, force: true }) }
      }
    }
  } finally { rmSync(staging, { recursive: true, force: true }) }
  throw new Error(`could not take ${file}`)
}

/** Waits for /api/health to answer 200. Throws after `ms`, or as soon as `child` exits. */
export async function waitHealthy(B, { ms = 120000, child } = {}) {
  const end = Date.now() + ms
  let exited = null
  child?.once('exit', (code, sig) => { exited = sig ?? code })
  while (Date.now() < end) {
    if (exited !== null) throw new Error(`the server exited (${exited}) before it answered`)
    if (await fetch(new URL('/api/health', B), { signal: AbortSignal.timeout(3000) }).then((r) => r.ok).catch(() => false)) return
    await sleep(200)
  }
  throw new Error(`${B} did not answer /api/health within ${Math.round(ms / 1000)} s`)
}
