#!/usr/bin/env node
// The fast install check, on one Mac with Docker: one command, a table "system → method → result → time", a non-zero exit
// when anything failed. It installs the version under test the way a person does (`cat install.sh | sh`), on clean systems:
//
//   Debian 12, Ubuntu 22.04, Ubuntu 24.04, AlmaLinux 9, Fedora 43   arm64, natively, in containers side by side
//   Debian 12 as x64                                                   emulated (a fresh install; --x64-upgrade adds the upgrade)
//   Alpine and Ubuntu 20.04                                            must refuse in words that name Docker
//   macOS itself                                                       in a temporary HOME, no Docker, a minimal PATH
//   Docker                                                             install.sh --docker, the release before, then this one
//
// Each Linux and macOS system does two things: a fresh install (family with a photo, stop, start, run the command again), and the
// upgrade from the release before (people and photo kept, byte for byte). It uses only builds it made itself from git, so no
// download of a release asset or of the npm package happens here and none is counted. Nothing but Node (nodejs.org) and the
// base images (Docker Hub) comes from the internet, once, into the cache. FOLKBRANCH_TELEMETRY=off throughout.
//
//   node scripts/verify-install.mjs                       the whole check on HEAD against the release before it
//   node scripts/verify-install.mjs --prepare             only make the builds (they are cached by commit), then stop
//   node scripts/verify-install.mjs --only debian-12      some systems: ids or groups (linux, x64, refuse, mac, docker)
//   node scripts/verify-install.mjs --dry-run             the plan, the disk and the skip decision; starts nothing
//   --ref REF --old-ref REF        the version under test (HEAD) and the release before it (the newest tag below it)
//   --new-linux-arm64 F --old-linux-arm64 F --new-linux-x64 F --new-darwin-arm64 F --old-darwin-arm64 F   builds you already have
//   --no-build                     missing builds are a SKIP (a failure with --strict) instead of being made
//   --force                        do not skip when only texts and the site changed since the last green run
//   --floor-gb N                   refuse to start with less free disk (30 for everything, 8 with --only)
//   --jobs N                       systems at the same time (5)      --keep   keep the run folder     --clean-cache   remove the cache
//
// It removes only what it made: containers and folders named fbic-<run id>, and what is labelled fbic.run=<run id>. Builds take
// the shared build lock (/private/tmp/fb-113-build.lock, FB_BUILD_LOCK) and never remove a lock they did not create. The server
// install on systemd with a reboot is scripts/verify-install-vm.sh (tart), not this.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const flag = (n) => args.includes(n)
const value = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined }
const die = (m, code = 2) => { console.error(`verify-install: ${m}`); process.exit(code) }
if (flag('--help') || flag('-h')) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n')); process.exit(0) }

const CACHE = path.resolve(process.env.FB_INSTALL_CACHE ?? path.join(os.homedir(), '.cache', 'folkbranch-install-check'))
if (process.env.FB_INSTALL_CACHE === '' || /[:\r\n]/.test(CACHE) || CACHE === path.parse(CACHE).root || CACHE === os.homedir()) die('Invalid install cache directory')
const guestScript = path.join(repo, 'scripts', 'verify-install-guest.sh')
const ID = randomBytes(3).toString('hex')
const PREFIX = `fbic-${ID}`
const RUN = path.join(CACHE, 'runs', PREFIX)
const LOCK = process.env.FB_BUILD_LOCK ?? '/private/tmp/fb-113-build.lock'
const started = Date.now()
const secs = (t) => Math.round((Date.now() - t) / 1000)
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const log = (m) => console.log(`[${mmss(secs(started))}] ${m}`)
const sh = (cmd, a, o = {}) => execFileSync(cmd, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...o }).trim()
const git = (...a) => sh('git', ['-C', repo, ...a])
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------------------------------------------------------------------------------------------------------- what is tested
const ref = value('--ref') ?? 'HEAD'
let sha; try { sha = git('rev-parse', '--verify', '--short=12', '--end-of-options', `${ref}^{commit}`) } catch { die(`no such commit: ${ref}`) }
const fullSha = git('rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`)
const tags = git('tag', '--list', 'v*', '--sort=-v:refname').split('\n').filter(Boolean)
const isAncestor = (a, b) => spawnSync('git', ['-C', repo, 'merge-base', '--is-ancestor', a, b]).status === 0
const oldRef = value('--old-ref') ?? tags.find((t) => git('rev-parse', '--verify', '--end-of-options', `${t}^{commit}`) !== fullSha && isAncestor(t, fullSha))
if (!oldRef) die('no release before this one found: give --old-ref')
const oldSha = git('rev-parse', '--verify', '--short=12', '--end-of-options', `${oldRef}^{commit}`)
const versionOf = (r) => JSON.parse(git('show', `${r}:package.json`)).version
const nodeOf = (r) => git('show', `${r}:install.sh`).match(/^NODE_VERSION=(.*)$/m)?.[1]

// ----------------------------------------------------------------------------------------------------------------- systems
const APT = (from) => `FROM ${from}\nRUN apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends curl ca-certificates xz-utils procps && rm -rf /var/lib/apt/lists/* && useradd -m -s /bin/sh fb\n`
const DNF = (from) => `FROM ${from}\nRUN dnf install -y -q --allowerasing curl tar xz procps-ng shadow-utils findutils && dnf clean all && useradd -m fb\n`
const APK = (from) => `FROM ${from}\nRUN apk add --no-cache curl ca-certificates xz && adduser -D fb\n`
const SYSTEMS = [
  { id: 'debian-12', group: 'linux', from: 'debian:12', recipe: APT, arch: 'arm64', modes: ['fresh', 'upgrade'] },
  { id: 'ubuntu-22.04', group: 'linux', from: 'ubuntu:22.04', recipe: APT, arch: 'arm64', modes: ['fresh', 'upgrade'] },
  { id: 'ubuntu-24.04', group: 'linux', from: 'ubuntu:24.04', recipe: APT, arch: 'arm64', modes: ['fresh', 'upgrade'] },
  { id: 'almalinux-9', group: 'linux', from: 'almalinux:9', recipe: DNF, arch: 'arm64', modes: ['fresh', 'upgrade'] },
  { id: 'fedora-43', group: 'linux', from: 'fedora:43', recipe: DNF, arch: 'arm64', modes: ['fresh', 'upgrade'] },
  { id: 'debian-12-x64', group: 'x64', from: 'debian:12', recipe: APT, arch: 'x64', modes: flag('--x64-upgrade') ? ['fresh', 'upgrade'] : ['fresh'], emulated: true },
  { id: 'alpine-3.21', group: 'refuse', from: 'alpine:3.21', recipe: APK, arch: 'arm64', modes: ['refuse'] },
  { id: 'ubuntu-20.04', group: 'refuse', from: 'ubuntu:20.04', recipe: APT, arch: 'arm64', modes: ['refuse'] },
  { id: 'macos', group: 'mac', modes: ['fresh', 'upgrade'] },
  { id: 'docker', group: 'docker', modes: ['docker'] },
]
const only = value('--only')?.split(',')
const chosen = SYSTEMS.filter((s) => !only || only.some((o) => o === s.id || o === s.group))
if (!chosen.length) die(`nothing matches --only ${value('--only')}`)
const METHOD = { fresh: 'install.sh, new', upgrade: `upgrade from ${oldRef.replace(/^v/, '')}`, refuse: 'install.sh must refuse', docker: `install.sh --docker, ${oldRef.replace(/^v/, '')} then new` }

// ------------------------------------------------------------------------------------------------- is a run needed at all
// Only texts and the site changed since the last green run (or since the release before): nothing the installer touches.
const NOT_INSTALL = [/^locales\//, /^landing\//, /^docs\//, /^[^/]+\.md$/, /^CHANGELOG\.md$/, /^\.github\/workflows\/(site|pr-title|scorecard|codeql|dependabot-merge|dependency-audit)\.yml$/, /^(LICENSE|NOTICE|licenses\/|\.gitleaks\.toml|\.editorconfig|\.githooks\/)/, /^public\/(?!.*\.(js|mjs|wasm)$)/]
function changedSinceGreen() {
  const last = (() => { try { return JSON.parse(fs.readFileSync(path.join(CACHE, 'last-green.json'), 'utf8')) } catch { return null } })()
  const base = last?.sha && spawnSync('git', ['-C', repo, 'cat-file', '-e', last.sha]).status === 0 && isAncestor(last.sha, fullSha) ? last.sha : oldRef
  const files = new Set(git('diff', '--name-only', base, fullSha).split('\n').filter(Boolean))
  if (ref === 'HEAD') for (const f of git('status', '--porcelain', '--untracked-files=no').split('\n').filter(Boolean)) files.add(f.slice(3).split(' -> ').pop())
  return { base, files: [...files], relevant: [...files].filter((f) => !NOT_INSTALL.some((re) => re.test(f))) }
}

// --------------------------------------------------------------------------------------------------------------------- disk
const freeGb = () => { const s = fs.statfsSync(fs.existsSync(CACHE) ? CACHE : os.homedir()); return (s.bavail * s.bsize) / 1024 ** 3 }
const floorGb = Number(value('--floor-gb') ?? (only ? 8 : 30))

// ---------------------------------------------------------------------------------------------------- the shared build lock
let lockToken = null
async function withBuildLock(why, fn) {
  const waitUntil = Date.now() + Number(value('--lock-wait') ?? 90) * 60000
  for (;;) {
    try {
      fs.mkdirSync(LOCK)
      lockToken = randomBytes(8).toString('hex')
      fs.writeFileSync(path.join(LOCK, 'owner.txt'), `in use: install-check ${PREFIX} (${why}) since ${new Date().toString()}\n`)
      fs.writeFileSync(path.join(LOCK, '.install-check-token'), lockToken)
      break
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
      if (Date.now() > waitUntil) die(`the build lock is still held after waiting: ${fs.readFileSync(path.join(LOCK, 'owner.txt'), 'utf8').trim()}`, 3)
      log(`waiting for the build lock: ${fs.readFileSync(path.join(LOCK, 'owner.txt'), 'utf8').trim()}`)
      await sleep(30000)
    }
  }
  try { return await fn() } finally { releaseLock() }
}
// Only a lock this run made: the token file is ours alone.
function releaseLock() {
  try {
    if (lockToken && fs.readFileSync(path.join(LOCK, '.install-check-token'), 'utf8') === lockToken) fs.rmSync(LOCK, { recursive: true, force: true })
  } catch {}
  lockToken = null
}

// -------------------------------------------------------------------------------------------------------- run, with output kept
const logs = path.join(RUN, 'logs')
function exec(name, cmd, a, { cwd, env, timeout = 3600000, check = true, clean = false } = {}) {
  return new Promise((resolve, reject) => {
    const file = path.join(logs, `${name}.log`)
    const out = fs.createWriteStream(file)
    // A clean environment is one with none of this session's settings (a PORT, a DATA_DIR) that could reach the app under test.
    const child = spawn(cmd, a, { cwd, env: { ...(clean ? {} : process.env), FOLKBRANCH_TELEMETRY: 'off', ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
    let tail = ''
    const take = (d) => { out.write(d); tail = (tail + d).slice(-3000) }
    child.stdout.on('data', take); child.stderr.on('data', take)
    const timer = setTimeout(() => child.kill('SIGKILL'), timeout)
    child.on('close', (code) => {
      clearTimeout(timer); out.end()
      if (check && code) reject(new Error(`${name}: exit ${code}: ${tail.slice(-600)}`))
      else resolve({ code, out: fs.readFileSync(file, 'utf8') })
    })
  })
}
const slug = (s) => s.replace(/[^a-z0-9]+/gi, '-').toLowerCase()

// ----------------------------------------------------------------------------------------------------------- downloads, cached
async function download(url, file) {
  if (fs.existsSync(file)) return
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await exec(`download-${slug(path.basename(file))}`, 'curl', ['-fsSL', url, '-o', `${file}.part`])
  fs.renameSync(`${file}.part`, file)
}
const nodeMemo = new Map()
function nodeMirror(version, os_, arch) {
  const key = `${version}-${os_}-${arch}`
  if (!nodeMemo.has(key)) nodeMemo.set(key, (async () => {
    const dir = path.join(CACHE, 'downloads', 'node', `v${version}`)
    const base = `node-v${version}-${os_}-${arch}`
    await download(`https://nodejs.org/dist/v${version}/SHASUMS256.txt`, path.join(dir, 'SHASUMS256.txt'))
    const sums = fs.readFileSync(path.join(dir, 'SHASUMS256.txt'), 'utf8')
    const want = sums.split('\n').find((l) => l.endsWith(`  ${base}.tar.xz`))?.split(/\s+/)[0]
    const file = path.join(dir, `${base}.tar.xz`)
    await download(`https://nodejs.org/dist/v${version}/${base}.tar.xz`, file)
    const have = createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    if (have !== want) { fs.rmSync(file); throw new Error(`the Node download ${base} does not match its checksum`) }
    return { dir, file, sums: path.join(dir, 'SHASUMS256.txt') }
  })())
  return nodeMemo.get(key)
}

// ----------------------------------------------------------------------------------------------------------------- builds
const artifactDir = (key, target) => path.join(CACHE, 'artifacts', key, target)
const have = (file) => fs.existsSync(file) && fs.existsSync(`${file}.sha256`)
const override = { 'new-linux-arm64': value('--new-linux-arm64'), 'old-linux-arm64': value('--old-linux-arm64'), 'new-linux-x64': value('--new-linux-x64'), 'new-darwin-arm64': value('--new-darwin-arm64'), 'old-darwin-arm64': value('--old-darwin-arm64'), 'old-linux-x64': value('--old-linux-x64') }
const noBuild = flag('--no-build') || flag('--dry-run')
const sources = new Map()
async function source(r, key) {
  if (!sources.has(key)) sources.set(key, (async () => {
    const dir = path.join(RUN, `src-${key}`)
    fs.mkdirSync(dir, { recursive: true })
    const commit = git('rev-parse', '--verify', '--end-of-options', `${r}^{commit}`)
    const archive = path.join(RUN, `src-${key}.tar`)
    try {
      execFileSync('git', ['-C', repo, 'archive', '--format=tar', '-o', archive, commit])
      execFileSync('tar', ['-xf', archive, '-C', dir])
    } finally { fs.rmSync(archive, { force: true }) }
    return dir
  })())
  return sources.get(key)
}
const memo = new Map()
const once = (k, fn) => { if (!memo.has(k)) memo.set(k, fn()); return memo.get(k) }

/** The Linux archive of a commit, built in Docker for that processor (the same Dockerfile stage the image uses), kept by commit. */
function linuxBundle(which, arch) {
  const [r, key] = which === 'new' ? [ref, sha] : [oldRef, oldSha]
  return once(`linux-${which}-${arch}`, async () => {
    const given = override[`${which}-linux-${arch}`]
    if (given) { if (!have(given)) throw new Error(`${given} (or its .sha256) is missing`); return path.resolve(given) }
    const out = artifactDir(key, `linux-${arch}`)
    const file = path.join(out, `folkbranch-linux-${arch}.tar.xz`)
    if (have(file)) return file
    if (noBuild) return null
    return withBuildLock(`building ${key} for linux ${arch}`, async () => {
      if (have(file)) return file
      log(`building ${r} (${key}) for linux ${arch} in Docker`)
      const src = await source(r, key)
      const platform = `linux/${arch === 'x64' ? 'amd64' : 'arm64'}`
      const tag = `fbic-build:${key}-${arch}`
      fs.mkdirSync(out, { recursive: true })
      await exec(`build-${key}-${arch}`, 'docker', ['build', '--platform', platform, '--target', 'build', '-t', tag, src])
      await exec(`bundle-${key}-${arch}`, 'docker', ['run', '--rm', '--platform', platform, '--label', `fbic.run=${ID}`, '--name', `${PREFIX}-mk-${key}-${arch}`, '-v', `${out}:/out`, tag, 'sh', '-c', '(command -v xz >/dev/null || { apt-get update -qq && apt-get install -y -qq --no-install-recommends xz-utils; }) && node scripts/make-bundle.mjs && cp dist/folkbranch-linux-*.tar.xz dist/folkbranch-linux-*.tar.xz.sha256 /out/'])
      // The image of the same build is the "docker" system's: the stage above is its cache, so this is quick.
      if (arch === 'arm64' && chosen.some((s) => s.group === 'docker')) await exec(`image-${key}`, 'docker', ['build', '--platform', platform, '-t', `fbic-app:${key}-${arch}`, src])
      await exec(`rmi-${key}-${arch}`, 'docker', ['rmi', tag], { check: false })
      return file
    })
  })
}
/** The macOS archive of a commit, built on this Mac in a folder of the run. */
function darwinBundle(which) {
  const [r, key] = which === 'new' ? [ref, sha] : [oldRef, oldSha]
  return once(`darwin-${which}`, async () => {
    const given = override[`${which}-darwin-arm64`]
    if (given) { if (!have(given)) throw new Error(`${given} (or its .sha256) is missing`); return path.resolve(given) }
    const out = artifactDir(key, 'darwin-arm64')
    const file = path.join(out, 'folkbranch-darwin-arm64.tar.xz')
    if (have(file)) return file
    if (noBuild) return null
    return withBuildLock(`building ${key} for macOS`, async () => {
      if (have(file)) return file
      log(`building ${r} (${key}) for macOS on this Mac`)
      const src = await source(r, key)
      const env = { NEXT_TELEMETRY_DISABLED: '1', CI: '1', BUNDLE_DIR: path.join(src, 'dist') }
      await exec(`mac-install-${key}`, 'pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], { cwd: src, env })
      await exec(`mac-build-${key}`, 'pnpm', ['build'], { cwd: src, env })
      await exec(`mac-bundle-${key}`, 'node', ['scripts/make-bundle.mjs'], { cwd: src, env })
      fs.mkdirSync(out, { recursive: true })
      for (const f of ['folkbranch-darwin-arm64.tar.xz', 'folkbranch-darwin-arm64.tar.xz.sha256']) fs.copyFileSync(path.join(src, 'dist', f), path.join(out, f))
      fs.rmSync(src, { recursive: true, force: true })
      return file
    })
  })
}
/** The image of a commit for the Docker system. */
function appImage(which) {
  const [r, key] = which === 'new' ? [ref, sha] : [oldRef, oldSha]
  return once(`image-${which}`, async () => {
    const given = value(`--${which}-image`)
    if (given) return given
    const tag = `fbic-app:${key}-arm64`
    if (spawnSync('docker', ['image', 'inspect', tag]).status === 0) return tag
    if (noBuild) return null
    await linuxBundle(which, 'arm64')
    if (spawnSync('docker', ['image', 'inspect', tag]).status === 0) return tag
    return withBuildLock(`building the image of ${key}`, async () => {
      log(`building the image of ${r} (${key})`)
      await exec(`image-${key}`, 'docker', ['build', '--platform', 'linux/arm64', '-t', tag, await source(r, key)])
      return tag
    })
  })
}

// ------------------------------------------------------------------------------------------------------- system containers
function systemImage(s) {
  return once(`img-${s.id}`, async () => {
    const dockerfile = s.recipe(s.from)
    const tag = `fbic-img:${slug(s.id)}-${createHash('sha256').update(dockerfile).digest('hex').slice(0, 8)}`
    if (spawnSync('docker', ['image', 'inspect', tag]).status === 0) return tag
    log(`making the image of ${s.id}`)
    const child = spawn('docker', ['build', '-q', '--platform', `linux/${s.arch === 'x64' ? 'amd64' : 'arm64'}`, '-t', tag, '-'], { stdio: ['pipe', 'ignore', 'pipe'] })
    let err = ''
    child.stderr.on('data', (d) => { err += d })
    child.stdin.end(dockerfile)
    const code = await new Promise((r) => child.on('close', r))
    if (code) throw new Error(`image of ${s.id}: ${err.slice(-400)}`)
    return tag
  })
}

/** What a system sees: both installers, the guest script, and (as asked) the archives and the Node it will fetch. */
function mount(os_, arch, { newBuild = true, oldBuild = false } = {}) {
  return once(`m-${os_}-${arch}-${newBuild}-${oldBuild}`, async () => {
    const dir = path.join(RUN, `m-${os_}-${arch}-${newBuild ? 'n' : ''}${oldBuild ? 'o' : ''}`)
    fs.mkdirSync(dir, { recursive: true })
    const put = (from, to) => { try { fs.linkSync(from, path.join(dir, to)) } catch { fs.copyFileSync(from, path.join(dir, to)) } }
    const get = (which) => (os_ === 'linux' ? linuxBundle(which, arch) : darwinBundle(which))
    const nu = newBuild ? await get('new') : null
    const old = oldBuild ? await get('old') : null
    if (nu) { put(nu, 'new.tar.xz'); put(`${nu}.sha256`, 'new.tar.xz.sha256') }
    if (old) { put(old, 'old.tar.xz'); put(`${old}.sha256`, 'old.tar.xz.sha256') }
    fs.writeFileSync(path.join(dir, 'install.sh'), git('show', `${ref}:install.sh`) + '\n')
    fs.writeFileSync(path.join(dir, 'install-old.sh'), git('show', `${oldRef}:install.sh`) + '\n')
    fs.copyFileSync(guestScript, path.join(dir, 'guest.sh'))
    if (nu || old) for (const v of new Set([nodeOf(ref), nodeOf(oldRef)].filter(Boolean))) {
      const n = await nodeMirror(v, os_, os_ === 'linux' ? arch : 'arm64')
      const to = path.join(dir, 'node', `v${v}`)
      fs.mkdirSync(to, { recursive: true })
      for (const f of [n.sums, n.file]) { try { fs.linkSync(f, path.join(to, path.basename(f))) } catch { fs.copyFileSync(f, path.join(to, path.basename(f))) } }
    }
    return { dir, hasNew: !!nu, hasOld: !!old }
  })
}

// ------------------------------------------------------------------------------------------------------------------ rows
const rows = []
const record = (system, mode, status, t, detail = '') => { rows.push({ system, method: METHOD[mode] ?? mode, status, secs: secs(t), detail }); log(`${status.padEnd(4)} ${system} → ${METHOD[mode] ?? mode} (${secs(t)} s)${detail ? ` :: ${detail.slice(0, 160)}` : ''}`) }
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)) }) })
function parse(out, code) {
  const fails = out.split('\n').filter((l) => l.startsWith('FAIL ')).map((l) => l.slice(5))
  return { ok: code === 0 && !fails.length && /^TIME /m.test(out), detail: fails.join(' | ') || (code ? `exit ${code}: ${out.trim().split('\n').slice(-3).join(' ')}` : ''), note: out.match(/^NOTE (.*)$/m)?.[1] }
}
let slots = Number(value('--jobs') ?? 5)
const waiting = []
const acquire = () => (slots > 0 ? (slots--, Promise.resolve()) : new Promise((r) => waiting.push(r)))
const release = () => { const next = waiting.shift(); if (next) next(); else slots++ }

async function linuxRows(s) {
  const t0 = Date.now()
  let box = null
  try {
    const img = await systemImage(s)
    const m = await mount('linux', s.arch, { oldBuild: s.modes.includes('upgrade') })
    const need = (mode) => (mode === 'upgrade' ? m.hasNew && m.hasOld : m.hasNew)
    await acquire()
    try {
      box = `${PREFIX}-${slug(s.id)}`
      await exec(`start-${box}`, 'docker', ['run', '-d', '--init', '--name', box, '--label', `fbic.run=${ID}`, '--platform', `linux/${s.arch === 'x64' ? 'amd64' : 'arm64'}`, '--memory', '1g', '-u', 'fb', '-v', `${m.dir}:/m:ro`, img, 'sleep', '3600'])
      for (const mode of s.modes) {
        const t = Date.now()
        if (!need(mode)) { record(s.id, mode, 'SKIP', t, 'no build to test (--no-build, or it was not made)'); continue }
        const r = await exec(`${box}-${mode}`, 'docker', ['exec', '-u', 'fb', '-w', '/home/fb', '-e', 'HOME=/home/fb', '-e', 'FB_M=/m', '-e', `FB_PORT=${3000 + s.modes.indexOf(mode)}`, '-e', `FB_DIR=/home/fb/check-${mode}`, box, 'sh', '/m/guest.sh', mode], { check: false, timeout: 1500000 })
        const p = parse(r.out, r.code)
        record(s.id, mode, p.ok ? 'PASS' : 'FAIL', t, p.ok ? p.note ?? '' : p.detail)
      }
    } finally { release() }
  } catch (e) {
    for (const mode of s.modes) if (!rows.some((r) => r.system === s.id && r.method === METHOD[mode])) record(s.id, mode, 'FAIL', t0, e.message)
  } finally {
    if (box) spawnSync('docker', ['rm', '-fv', box], { stdio: 'ignore' })
  }
}

async function macRows(s) {
  const t0 = Date.now()
  if (process.platform !== 'darwin' || process.arch !== 'arm64') { for (const mode of s.modes) record(s.id, mode, 'SKIP', t0, 'this is not a Mac with an Apple chip'); return }
  try {
    const m = await mount('darwin', 'arm64', { oldBuild: s.modes.includes('upgrade') })
    await acquire()
    try {
      for (const mode of s.modes) {
        const t = Date.now()
        if (!(mode === 'upgrade' ? m.hasNew && m.hasOld : m.hasNew)) { record(s.id, mode, 'SKIP', t, 'no build to test'); continue }
        // A home of its own for each, a PATH with no Node, no Homebrew: what a person who has nothing yet has.
        const home = path.join(RUN, `home-mac-${mode}`)
        fs.mkdirSync(home, { recursive: true })
        const port = await freePort()
        const env = { HOME: home, TMPDIR: home, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', FB_M: m.dir, FB_PORT: String(port) }
        const r = await exec(`mac-${mode}`, 'sh', [guestScript, mode], { cwd: home, env, clean: true, check: false, timeout: 1500000 })
        spawnSync('./folkbranch', ['stop'], { cwd: path.join(home, 'folkbranch'), stdio: 'ignore', env })
        const p = parse(r.out, r.code)
        record(s.id, mode, p.ok ? 'PASS' : 'FAIL', t, p.ok ? '' : p.detail)
      }
    } finally { release() }
  } catch (e) { for (const mode of s.modes) if (!rows.some((r) => r.system === s.id)) record(s.id, mode, 'FAIL', t0, e.message) }
}

async function dockerRows(s) {
  const t0 = Date.now()
  let dir = null
  try {
    if (spawnSync('docker', ['compose', 'version'], { stdio: 'ignore' }).status !== 0) throw new Error('docker compose is missing')
    const [imgNew, imgOld] = [await appImage('new'), await appImage('old')]
    const m = await mount('docker', 'none', { newBuild: false })
    if (!imgNew || !imgOld) { record(s.id, 'docker', 'SKIP', t0, 'no image to test (--no-build, or it was not made)'); return }
    await acquire()
    try {
      const t = Date.now()
      // The folder's name is the Compose project's: one of this run's, so that it is found and removed by it.
      dir = path.join(RUN, `${PREFIX}-docker`)
      fs.mkdirSync(dir, { recursive: true })
      // What a person who installed the release before has in the folder: its own compose file, kept by the installer.
      for (const f of ['docker-compose.yml', 'Caddyfile', 'folkbranch']) fs.writeFileSync(path.join(dir, f), git('show', `${oldRef}:${f}`) + '\n', { mode: f === 'folkbranch' ? 0o755 : 0o644 })
      const port = await freePort()
      const r = await exec('docker-mode', 'sh', [guestScript, 'docker'], { cwd: dir, env: { FB_M: m.dir, FB_PORT: String(port), FB_DIR: dir, FB_IMAGE_OLD: imgOld, FB_IMAGE_NEW: imgNew, HOME: os.homedir(), PATH: process.env.PATH }, clean: true, check: false, timeout: 1500000 })
      const p = parse(r.out, r.code)
      record(s.id, 'docker', p.ok ? 'PASS' : 'FAIL', t, p.ok ? '' : p.detail)
    } finally { release() }
  } catch (e) { record(s.id, 'docker', 'FAIL', t0, e.message) }
  finally { if (dir) spawnSync('docker', ['compose', 'down', '-v'], { cwd: dir, stdio: 'ignore' }) }
}

// ---------------------------------------------------------------------------------------------------------------- cleanup
let cleaned = false
function cleanup() {
  if (cleaned) return
  cleaned = true
  // Only this run's: by the label it put on them, and by the folder name it gave the Compose project.
  const ids = spawnSync('docker', ['ps', '-aq', '--filter', `label=fbic.run=${ID}`], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean)
  if (ids.length) spawnSync('docker', ['rm', '-fv', ...ids], { stdio: 'ignore' })
  const proj = path.join(RUN, `${PREFIX}-docker`)
  if (fs.existsSync(proj)) spawnSync('docker', ['compose', 'down', '-v'], { cwd: proj, stdio: 'ignore' })
  releaseLock()
  if (!flag('--keep')) for (const e of fs.existsSync(RUN) ? fs.readdirSync(RUN) : []) if (e !== 'logs') fs.rmSync(path.join(RUN, e), { recursive: true, force: true })
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { cleanup(); process.exit(130) })

// -------------------------------------------------------------------------------------------------------------------- main
if (flag('--clean-cache')) {
  // Never recursively remove a directory supplied by the caller. Recognize our
  // run folders even in caches created before this version.
  const entries = ['artifacts', 'downloads', 'runs', 'reports', 'last-green.json']
  if (fs.existsSync(CACHE)) {
    const runs = path.join(CACHE, 'runs')
    const names = fs.readdirSync(CACHE).filter((name) => name !== '.DS_Store')
    const known = fs.lstatSync(runs, { throwIfNoEntry: false })?.isDirectory()
      && fs.readdirSync(runs).some((name) => /^fbic-[a-f0-9]{6}$/.test(name))
    if (fs.lstatSync(CACHE).isSymbolicLink() || (names.length && (!known || names.some((name) => !entries.includes(name))))) {
      die('Not an install cache: ' + CACHE)
    }
  }
  const images = spawnSync('docker', ['images', '--format', '{{.Repository}}:{{.Tag}}'], { encoding: 'utf8' }).stdout.split('\n').filter((i) => /^fbic-(img|app|build):/.test(i))
  if (images.length) spawnSync('docker', ['rmi', ...images], { stdio: 'inherit' })
  for (const name of entries) fs.rmSync(path.join(CACHE, name), { recursive: true, force: true })
  console.log(`removed ${images.length} images and cache entries in ${CACHE}`)
  process.exit(0)
}
const free = freeGb()
const plan = chosen.map((s) => `${s.id} (${s.modes.join(', ')})`).join('; ')
const touched = changedSinceGreen()
console.log(`Folkbranch install check ${PREFIX}: ${versionOf(ref)} (${sha}) against ${oldRef} (${oldSha})`)
if (ref === 'HEAD' && git('status', '--porcelain', '--untracked-files=no')) console.log('Note: uncommitted changes are not tested: the commit is what is installed. Commit first.')
console.log(`Systems: ${plan}`)
console.log(`Disk: ${free.toFixed(1)} GB free, floor ${floorGb} GB. Cache: ${CACHE}`)
console.log(`Since ${touched.base === oldRef ? oldRef : `the last green run (${touched.base.slice(0, 12)})`}: ${touched.files.length} files changed, ${touched.relevant.length} that an install can notice.`)

if (flag('--dry-run')) {
  const status = (f) => (f ? 'cached' : 'would be built')
  console.log('\nPlan (nothing was started):')
  console.log(`  ${!touched.relevant.length ? 'would be skipped: only texts and the site changed' : 'would run'}; ${free < floorGb ? `would REFUSE for disk (${free.toFixed(1)} < ${floorGb} GB)` : 'disk is enough'}`)
  for (const [name, f] of [['linux arm64, new', path.join(artifactDir(sha, 'linux-arm64'), 'folkbranch-linux-arm64.tar.xz')], ['linux arm64, old', path.join(artifactDir(oldSha, 'linux-arm64'), 'folkbranch-linux-arm64.tar.xz')], ['linux x64, new', path.join(artifactDir(sha, 'linux-x64'), 'folkbranch-linux-x64.tar.xz')], ['macOS, new', path.join(artifactDir(sha, 'darwin-arm64'), 'folkbranch-darwin-arm64.tar.xz')], ['macOS, old', path.join(artifactDir(oldSha, 'darwin-arm64'), 'folkbranch-darwin-arm64.tar.xz')]]) console.log(`  ${name.padEnd(18)} ${status(have(f))}`)
  process.exit(0)
}

fs.mkdirSync(logs, { recursive: true })
if (!flag('--force') && !flag('--prepare') && !touched.relevant.length) { console.log('Only texts and the site changed: nothing here can be affected. Skipped (--force runs it anyway).'); process.exit(0) }
if (free < floorGb) die(`only ${free.toFixed(1)} GB free, and this needs ${floorGb} GB: free some disk or lower --floor-gb. Nothing was started.`, 4)
if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0 && chosen.some((s) => s.group !== 'mac')) die('Docker is not running. Start it and run this again.', 4)

let exitCode = 0
try {
  // Everything that has to be made starts now, in the order the lock gives; each system starts when its own parts are ready.
  const linux = chosen.filter((s) => s.group === 'linux' || s.group === 'x64' || s.group === 'refuse')
  const jobs = []
  if (flag('--prepare')) {
    for (const a of new Set(linux.map((s) => s.arch))) { jobs.push(linuxBundle('new', a)); if (linux.some((s) => s.arch === a && s.modes.includes('upgrade'))) jobs.push(linuxBundle('old', a)) }
    if (chosen.some((s) => s.group === 'mac')) jobs.push(darwinBundle('new'), darwinBundle('old'))
    if (chosen.some((s) => s.group === 'docker')) jobs.push(appImage('new'), appImage('old'))
    await Promise.all(jobs)
    console.log(`Builds ready in ${mmss(secs(started))}: ${CACHE}/artifacts`)
  } else {
    for (const s of chosen) jobs.push(s.group === 'mac' ? macRows(s) : s.group === 'docker' ? dockerRows(s) : linuxRows(s))
    await Promise.all(jobs)
    // The refusals first in the table, then each system in the order it was named.
    const order = chosen.map((s) => s.id)
    rows.sort((a, b) => order.indexOf(a.system) - order.indexOf(b.system))
    const w = (k) => Math.max(...rows.map((r) => String(r[k]).length), k.length)
    const line = (r) => `${r.system.padEnd(w('system'))}  ${r.method.padEnd(w('method'))}  ${r.status.padEnd(4)}  ${String(r.secs).padStart(4)} s${r.detail && r.status !== 'PASS' ? `  ${r.detail.slice(0, 200)}` : ''}`
    console.log(`\n${'system'.padEnd(w('system'))}  ${'method'.padEnd(w('method'))}  result    time`)
    for (const r of rows) console.log(line(r))
    const bad = rows.filter((r) => r.status === 'FAIL' || (r.status === 'SKIP' && flag('--strict')))
    const total = secs(started)
    console.log(`\n${rows.filter((r) => r.status === 'PASS').length} passed, ${bad.length} failed, ${rows.filter((r) => r.status === 'SKIP').length} skipped, in ${mmss(total)} (${total} s). Logs: ${logs}`)
    const reports = path.join(CACHE, 'reports')
    fs.mkdirSync(reports, { recursive: true })
    fs.writeFileSync(path.join(reports, `${PREFIX}.md`), `# Install check ${PREFIX}, ${new Date().toISOString().slice(0, 10)}\n\n${versionOf(ref)} (${sha}) against ${oldRef} (${oldSha}); ${total} s.\n\n| system | method | result | time |\n|---|---|---|---|\n${rows.map((r) => `| ${r.system} | ${r.method} | ${r.status}${r.detail && r.status !== 'PASS' ? `: ${r.detail.replace(/\|/g, '/').slice(0, 200)}` : ''} | ${r.secs} s |`).join('\n')}\n`)
    if (bad.length) exitCode = 1
    // Skipped for lack of builds is not green: only a complete run lets the next one skip on "only texts changed".
    else if (!rows.some((r) => r.status === 'SKIP') && !only) fs.writeFileSync(path.join(CACHE, 'last-green.json'), JSON.stringify({ sha: fullSha, at: new Date().toISOString() }))
  }
} catch (e) {
  console.error(`verify-install: ${e.message}`)
  exitCode = 1
} finally {
  cleanup()
}
process.exit(exitCode)
