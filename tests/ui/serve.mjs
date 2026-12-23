// A built copy of the app on a throwaway data folder with an invented family, for browser checks that need no Docker:
// `pnpm build` once, then `startApp()`. Nothing real is read or written; the folder is removed on stop.
// The server runs in a process group of its own and is recorded in .local/run: it is stopped with this process however it ends
// (exit, Ctrl+C, SIGTERM), and one left behind by a process killed with -9 is stopped by the next startApp (scripts/stand-lib.mjs).
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadChronicleDemo } from '../../scripts/chronicle-demo.mjs'
import { markDevSeed, setupArchive } from '../../scripts/dev-seed.mjs'
import { onCleanup, reapOrphans, releasePort, removePidFile, signalGroup, spawnGroup, stopGroup, takePort, waitHealthy, writePidFile } from '../../scripts/stand-lib.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const NEXT = path.join(root, 'node_modules/next/dist/bin/next')

/**
 * Starts `next start` with the demo family (or an empty archive with `demo: false`), on `port` or, when that one is taken or
 * reserved by another run, the next free one (the address is in the result: use `B`, not the number asked for).
 * With `claim: false`, nobody has set the archive up yet: the setup screen is what a visitor meets (no cookie is returned).
 * With `people`, adds invented people from gen-family.py.
 * With `chronicle`, the invented chronicle entries of tests/fixtures/chronicle-demo.json too, shown to everyone.
 * With `devLogin`, the archive is marked as a test archive and the app accepts developer sign-in (/dev-login).
 * Returns the address, an owner's cookie, the data folder, and `stop()` (a promise; the server and its folder are gone when it resolves).
 */
export async function startApp({ port = 3590, language = 'en', claim = true, demo = true, people = 0, chronicle = false, devLogin = false, env = {} } = {}) {
  await reapOrphans({ log: (m) => console.error(`startApp: ${m}`) })
  port = await takePort(port)
  const data = mkdtempSync(path.join(tmpdir(), 'folkbranch-ui-'))
  const B = `http://127.0.0.1:${port}`
  // `next` itself, not `pnpm exec next`: a wrapper in between is what used to survive as an orphan holding the port.
  const child = spawnGroup(process.execPath, [NEXT, 'start', '-H', '127.0.0.1', '-p', String(port)], {
    cwd: root, stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, DATA_DIR: data, BETTER_AUTH_URL: B, SETUP_TOKEN: 'ui-check', BETTER_AUTH_SECRET: 'u'.repeat(64), NODE_ENV: 'production', KIT_GALLERY: '1', FOLKBRANCH_TELEMETRY: 'off', ...(devLogin ? { FOLKBRANCH_DEV_LOGIN: '1', FOLKBRANCH_DEV_LOGIN_BOUND: '127.0.0.1', FOLKBRANCH_DEV_LOGIN_ALLOW_PRODUCT_BUILD: '1' } : {}), ...env },
  })
  const pidName = `ui-${port}`
  writePidFile(pidName, { pid: child.pid, port, kind: 'ui-check', data })
  let err = ''
  child.stderr.on('data', (d) => { err = (err + d).slice(-2000) })
  // The process is ending: no time to wait, so the group is killed outright and the folder removed.
  const unhook = onCleanup(() => { signalGroup(child.pid, 'SIGKILL'); removePidFile(pidName); rmSync(data, { recursive: true, force: true }) })
  let stopping = null
  const stop = () => (stopping ??= (async () => {
    await stopGroup(child.pid)
    removePidFile(pidName)
    releasePort(port)
    rmSync(data, { recursive: true, force: true })
    unhook()
  })())
  try {
    await waitHealthy(B, { ms: 90000, child })
    if (!claim) return { B, port, cookie: null, data, pid: child.pid, stop }
    const cookie = await setupArchive(B, { name: 'Ann', familyName: 'Woods', language, demo, code: 'ui-check' })
    if (devLogin) markDevSeed(data, 'u'.repeat(64))
    if (people) {
      // Towns with points first, so the people written with their names have somewhere to stand on the map.
      for (let k = 0; k < 300; k++) {
        const lat = 44 + ((k * 37) % 100) / 10, lon = 4 + ((k * 53) % 300) / 10
        const p = await fetch(B + '/api/v1/places', { method: 'POST', headers: { cookie, origin: B, 'content-type': 'application/json' }, body: JSON.stringify({ name: `Town${k}`, lat, lon }) })
        if (!p.ok) throw new Error(`place ${k} answered ${p.status}: ${await p.text()}`)
      }
      const ged = execFileSync('python3', [path.join(root, 'tests/ui/gen-placed-family.py'), String(people)], { encoding: 'utf8', maxBuffer: 1e9 })
      const i = await fetch(B + '/api/v1/gedcom/import', { method: 'POST', headers: { cookie, origin: B, 'content-type': 'text/plain' }, body: ged })
      if (!i.ok) throw new Error('import answered ' + i.status)
    }
    if (chronicle) await loadChronicleDemo(B, { cookie }, { show: 'all' })
    return { B, port, cookie, data, pid: child.pid, stop }
  } catch (e) {
    await stop()
    throw new Error(`${e.message}\n${err}`)
  }
}

/** The cookie as Playwright wants it. */
export const cookiesFor = (B, cookie) => cookie.split('; ').map((c) => ({ name: c.split('=')[0], value: c.slice(c.indexOf('=') + 1), domain: new URL(B).hostname, path: '/', httpOnly: true }))
