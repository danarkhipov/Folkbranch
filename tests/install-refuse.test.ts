// install.sh on systems the ready build cannot run on: the real script, with stand-ins for ldd and for the Node that
// would run the app. It says so in words that name Docker, and puts nothing in place.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const repo = path.resolve(__dirname, '..')
const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fb-refuse-')))
afterAll(() => fs.rmSync(work, { recursive: true, force: true }))
const sh = (cmd: string) => { const r = spawnSync('sh', ['-c', cmd], { cwd: work, encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); return r.stdout }
const sum = (file: string) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const version = fs.readFileSync(path.join(repo, 'install.sh'), 'utf8').match(/^NODE_VERSION=(.*)$/m)![1]

/** A release archive of one folder, as the installer unpacks it, and the folder of Node it would fetch: `node` answers `fits`. */
function stage(fits: boolean) {
  const system = process.platform === 'darwin' ? 'darwin' : 'linux'
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const dir = fs.mkdtempSync(path.join(work, 'case-'))
  const bundle = path.join(dir, 'bundle')
  fs.mkdirSync(path.join(bundle, 'folkbranch-test'), { recursive: true })
  fs.writeFileSync(path.join(bundle, 'folkbranch-test', 'server.js'), '')
  fs.writeFileSync(path.join(bundle, 'folkbranch-test', 'folkbranch'), '#!/bin/sh\n[ "$1" = doctor ] && echo "Users:   1"\nexit 0\n', { mode: 0o755 })
  const archive = path.join(dir, 'bundle.tar.gz')
  sh(`tar -czf '${archive}' -C '${bundle}' folkbranch-test`)
  fs.writeFileSync(`${archive}.sha256`, `${sum(archive)}  bundle.tar.gz\n`)

  const base = `node-v${version}-${system}-${arch}`
  const mirror = path.join(dir, 'node', `v${version}`)
  fs.mkdirSync(path.join(dir, 'node-src', base, 'bin'), { recursive: true })
  fs.mkdirSync(mirror, { recursive: true })
  const refuses = "echo \"Error: /lib/libc.so.6: version GLIBC_2.34 not found (required by better_sqlite3.node)\" >&2; exit 1"
  const script = `#!/bin/sh\n[ "$1" = -v ] && { echo v${version}; exit 0; }\n${fits ? 'exit 0' : refuses}\n`
  fs.writeFileSync(path.join(dir, 'node-src', base, 'bin', 'node'), script, { mode: 0o755 })
  const lines: string[] = []
  // Which archive the installer asks for depends on whether this computer has xz: offer both.
  for (const [ext, flag] of [['gz', '-czf'], ['xz', '-cJf']]) {
    if (ext === 'xz' && spawnSync('xz', ['--version']).status !== 0) continue
    const file = path.join(mirror, `${base}.tar.${ext}`)
    sh(`tar ${flag} '${file}' -C '${path.join(dir, 'node-src')}' ${base}`)
    lines.push(`${sum(file)}  ${base}.tar.${ext}`)
  }
  fs.writeFileSync(path.join(mirror, 'SHASUMS256.txt'), `${lines.join('\n')}\n`)
  return { dir, archive, node: path.join(dir, 'node') }
}

function install(extra: Record<string, string>, caseDir: string) {
  const bin = path.join(caseDir, 'bin')
  fs.mkdirSync(bin, { recursive: true })
  const target = path.join(caseDir, 'folkbranch')
  const r = spawnSync('sh', [path.join(repo, 'install.sh'), '--local', '--dir', target, '--no-open'], {
    cwd: caseDir, encoding: 'utf8', timeout: 60_000,
    // No node of the computer's own: the one the installer fetches is the stand-in.
    env: { HOME: caseDir, TMPDIR: caseDir, PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`, FOLKBRANCH_TELEMETRY: 'off', ...extra } as unknown as NodeJS.ProcessEnv,
  })
  return { status: r.status, out: r.stdout + r.stderr, target }
}

describe.skipIf(process.platform === 'win32')('a system the ready build is not for', () => {
  it('Alpine is told it will not get a build, and is pointed to Docker', () => {
    const s = stage(true)
    fs.mkdirSync(path.join(s.dir, 'bin'))
    fs.writeFileSync(path.join(s.dir, 'bin', 'ldd'), '#!/bin/sh\necho "musl libc (aarch64)"\n', { mode: 0o755 })
    const r = install({ FOLKBRANCH_BUNDLE: pathToFileURL(s.archive).href }, s.dir)
    expect(r.status).toBe(1)
    expect(r.out).toContain('musl')
    expect(r.out).toContain('--docker')
    // Not the words for a build that is late: this one never comes.
    expect(r.out).not.toMatch(/still being published|Try again/)
    expect(fs.existsSync(path.join(r.target, 'app'))).toBe(false)
  })

  it('a build that does not load on the Node it would run on stops the install before anything is replaced', () => {
    const s = stage(false)
    const r = install({ FOLKBRANCH_BUNDLE: pathToFileURL(s.archive).href, FOLKBRANCH_NODE_DIST: pathToFileURL(s.node).href }, s.dir)
    expect(r.status).toBe(1)
    expect(r.out).toContain('does not load on this system')
    expect(r.out).toContain('--docker')
    expect(fs.existsSync(path.join(r.target, 'app'))).toBe(false)
    expect(fs.existsSync(path.join(r.target, 'app.new'))).toBe(false)
  })

  it('and the same install goes through when it does load', () => {
    const s = stage(true)
    const r = install({ FOLKBRANCH_BUNDLE: pathToFileURL(s.archive).href, FOLKBRANCH_NODE_DIST: pathToFileURL(s.node).href }, s.dir)
    expect(r.status, r.out).toBe(0)
    expect(fs.existsSync(path.join(r.target, 'app', 'server.js'))).toBe(true)
  })
})
