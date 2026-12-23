#!/usr/bin/env node
// `pnpm dev:local`: the app on this computer, on an invented family, already signed in as its owner: no invitation link.
//   pnpm dev:local                 next dev on port 3000 (the next free one if it is taken)
//   pnpm dev:local --port 3100     another port; fails if it is taken
//   pnpm dev:local --reset         throw away the data folder and start again from a fresh seed
//   pnpm dev:local --prod          next start on the build in .next (run `pnpm build` first)
//   pnpm dev:local --lang ru       the language of the archive (en by default)
// The data lives in .local/dev-data (Git ignores it). Developer sign-in works only here: see SECURITY.md, "Developer sign-in".
// The server runs in a process group of its own, recorded in .local/run/dev-local-<port>.json: it stops with this command
// (Ctrl+C, SIGTERM, exit), and one left by a command killed with -9 is stopped by the next dev:local or `pnpm review:restart`.
import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { freePort, isDevSeeded, markDevSeed, portIsFree, seedFamily } from './dev-seed.mjs'
import { describeOwner, localBuild, onCleanup, portOwner, reapOrphans, readPidFile, removePidFile, signalGroup, spawnGroup, stopGroup, writePidFile } from './stand-lib.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const argv = process.argv.slice(2)
const flag = (name) => argv.includes(name)
const value = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined }
const die = (m) => { console.error(`dev:local: ${m}`); process.exit(1) }

const home = path.join(root, '.local'), data = path.join(home, 'dev-data'), secretFile = path.join(home, 'dev-secret')
const prod = flag('--prod')
const language = value('--lang') ?? 'en'
if (!/^[a-z]{2}(-[A-Z]{2})?$/.test(language)) die(`${language} is not a language code`)

if (flag('--reset')) { rmSync(data, { recursive: true, force: true }); rmSync(secretFile, { force: true }) }
mkdirSync(home, { recursive: true })
try {
  writeFileSync(secretFile, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 })
} catch (e) {
  if (e.code !== 'EEXIST') throw e
}
const secret = readFileSync(secretFile, 'utf8').trim()
mkdirSync(data, { recursive: true })

const fresh = !existsSync(path.join(data, 'family.db'))
// A folder that is not ours, or one made before the mark, is never touched: only --reset replaces it.
if (!fresh && !isDevSeeded(data, secret)) die(`${data} is not a test archive made by this command. Run it with --reset to make a fresh one.`)
if (prod && !existsSync(path.join(root, '.next/BUILD_ID'))) die('no build: run `pnpm build` first, or leave out --prod')

// A server this command left behind when it was killed outright is stopped first: it would hold the port with an old build.
await reapOrphans({ log: (m) => console.error(`dev:local: ${m}`) })
let port
if (value('--port')) {
  port = Number(value('--port'))
  if (!Number.isInteger(port) || port < 1 || port > 65535) die('--port is not a port')
  if (!(await portIsFree(port))) {
    const owner = portOwner(port), mine = readPidFile(`dev-local-${port}`)
    die(`port ${port} is taken by ${describeOwner(owner)}.${mine ? ` It is the dev copy started ${mine.startedAt}${mine.build ? ` on build ${mine.build}` : ''}.` : ''} To replace it: pnpm review:restart --port ${port}`)
  }
} else port = await freePort(3000)
const B = `http://127.0.0.1:${port}`

const env = { ...process.env, DATA_DIR: data, BETTER_AUTH_URL: B, BETTER_AUTH_SECRET: secret, SETUP_TOKEN: 'dev-local', FOLKBRANCH_DEV_LOGIN: '1', FOLKBRANCH_DEV_LOGIN_BOUND: '127.0.0.1', KIT_GALLERY: '1' }
// Nothing from the shell may point this copy at a real archive or turn it into something else.
// A developer's own copy is not an install to count, and is not asked; FOLKBRANCH_TELEMETRY=on overrides it to look at the screen.
env.FOLKBRANCH_TELEMETRY ??= 'off'
for (const k of ['FOLKBRANCH_DEMO', 'RAILWAY_VOLUME_MOUNT_PATH', 'RAILWAY_PROJECT_ID', 'RAILWAY_PUBLIC_DOMAIN', 'FOLKBRANCH_DEV_LOGIN_ALLOW_PRODUCT_BUILD', 'PORT', 'HOSTNAME']) delete env[k]
if (prod) { env.NODE_ENV = 'production'; env.FOLKBRANCH_DEV_LOGIN_ALLOW_PRODUCT_BUILD = '1' } else delete env.NODE_ENV
if (!prod) spawnSync(process.execPath, [path.join(root, 'scripts/copy-wasm.mjs')], { cwd: root, stdio: 'inherit' })

const next = path.join(root, 'node_modules/next/dist/bin/next')
const child = spawnGroup(process.execPath, [next, prod ? 'start' : 'dev', '-H', '127.0.0.1', '-p', String(port)], { cwd: root, stdio: ['ignore', 'inherit', 'inherit'], env })
const pidName = `dev-local-${port}`
writePidFile(pidName, { pid: child.pid, port, kind: 'dev-local', mode: prod ? 'prod' : 'dev', build: prod ? localBuild()?.build ?? '' : '', data })
// However this command ends, the server and everything it started end with it.
onCleanup(() => { signalGroup(child.pid, 'SIGTERM'); removePidFile(pidName) })
let leaving = false
const leave = async (code) => { if (leaving) return; leaving = true; await stopGroup(child.pid); removePidFile(pidName); process.exit(code) }
process.removeAllListeners('SIGINT'); process.removeAllListeners('SIGTERM')
process.on('SIGINT', () => leave(0)); process.on('SIGTERM', () => leave(0))
child.on('exit', (c) => { removePidFile(pidName); if (!leaving) process.exit(c ?? 0) })
const kill = () => { signalGroup(child.pid, 'SIGTERM') }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let up = false
for (let i = 0; i < 600 && !up; i++) { up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); if (!up) await sleep(200) }
if (!up) { kill(); die('the app did not come up') }
if (fresh) {
  try {
    await seedFamily(B, { name: language === 'ru' ? 'Даниил' : 'Ann', familyName: language === 'ru' ? 'Соколовы' : 'Whitlock', language, demo: true, code: 'dev-local' })
    markDevSeed(data, secret)
  } catch (e) { kill(); die(`seeding failed: ${e.message}`) }
}
console.log(`\nFolkbranch dev copy: ${B}\nOpening it signs you in as the owner of the test archive, no link needed. Data: ${data}\n`)
