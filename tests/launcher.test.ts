// ./folkbranch on the computers where looking at a process is not plain: no `ps`, a narrow COLUMNS, only the watching program
// ended, and an app that runs but cannot open its archive. The server is a tiny stand-in; nothing leaves this machine.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const repo = path.resolve(__dirname, '..')
const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fb-launcher-')))
const installs: { dir: string; env: NodeJS.ProcessEnv }[] = []
const freePort = () => new Promise<number>((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as net.AddressInfo; s.close(() => resolve(port)) }) })
const write = (file: string, text: string, mode?: number) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text, mode ? { mode } : undefined) }

const HEALTHY = `require('http').createServer((q, r) => r.end('{"ok":true}')).listen(+process.env.PORT, '127.0.0.1')`
const BROKEN = `require('http').createServer((q, r) => { r.statusCode = 503; r.end('{"ok":false,"state":"failed","reason":"damaged"}') }).listen(+process.env.PORT, '127.0.0.1')`

/** An install folder with the real launcher, and a `ps` of our own first in the PATH. */
async function install(name: string, ps: string, server = HEALTHY) {
  const dir = path.join(work, name)
  const port = await freePort()
  fs.mkdirSync(path.join(dir, 'app'), { recursive: true })
  write(path.join(dir, 'app', 'server.js'), server)
  fs.copyFileSync(path.join(repo, 'folkbranch'), path.join(dir, 'folkbranch'))
  write(path.join(dir, '.local'), '')
  write(path.join(dir, '.env'), `BETTER_AUTH_URL=http://localhost:${port}\nPORT=${port}\nBIND=127.0.0.1\n`)
  write(path.join(dir, 'runtime', 'node'), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`, 0o755)
  write(path.join(dir, 'bin', 'ps'), `#!/bin/sh\n${ps.replaceAll('@DIR@', dir)}\n`, 0o755)
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: work, PATH: `${path.join(dir, 'bin')}:${process.env.PATH}`, FOLKBRANCH_NO_OPEN: '1' }
  installs.push({ dir, env })
  const run = (command: string, extra: Record<string, string> = {}) => spawnSync('sh', [path.join(dir, 'folkbranch'), command], { env: { ...env, ...extra }, encoding: 'utf8', timeout: 60_000 })
  const up = () => fetch(`http://127.0.0.1:${port}/api/health`).then(() => true, () => false)
  return { dir, run, up }
}
const NO_PS = 'echo "ps: not found" >&2; exit 127'
// Cuts the line to COLUMNS unless asked for all of it, as BSD ps and procps do.
const NARROW_PS = `case "$*" in *lstart=*) echo "Thu Jan  1 00:00:00 1970" ;; *-ww*) echo "/bin/sh @DIR@/folkbranch _run" ;; *command=*) echo "/bin/sh @DIR@/folkbranch _run" | cut -c "1-\${COLUMNS:-132}" ;; esac`

afterAll(() => {
  for (const { dir, env } of installs) spawnSync('sh', [path.join(dir, 'folkbranch'), 'stop'], { env, timeout: 30_000 })
  fs.rmSync(work, { recursive: true, force: true })
})

describe.skipIf(process.platform === 'win32')('the launcher', () => {
  it('starts, reports and stops the app where there is no ps', async () => {
    const app = await install('no-ps', NO_PS)
    const start = app.run('start')
    expect(start.status, start.stdout).toBe(0)
    expect(app.run('status').stdout).toContain('Running at')
    expect(app.run('stop').stdout).toContain('Stopped.')
    expect(await app.up()).toBe(false)
  }, 60_000)

  it('knows its own app in a long folder with COLUMNS set', async () => {
    const app = await install(`a folder with a long name ${'x'.repeat(80)}`, NARROW_PS)
    const start = app.run('start', { COLUMNS: '80' })
    expect(start.status, start.stdout).toBe(0)
    expect(app.run('status', { COLUMNS: '80' }).stdout).toContain('Running at')
    app.run('stop', { COLUMNS: '80' })
    expect(await app.up()).toBe(false)
  }, 60_000)

  it('takes back an app whose watching program alone was ended', async () => {
    // On macOS the server can answer before a slow process lookup has identified it.
    const app = await install('orphan', `[ -s server.pid ] || sleep 2
${NO_PS}`)
    expect(app.run('start').status).toBe(0)
    expect(fs.existsSync(path.join(app.dir, 'server.pid'))).toBe(true)
    const lose = () => process.kill(Number(fs.readFileSync(path.join(app.dir, 'folkbranch.pid'), 'utf8')), 'SIGKILL')
    lose()
    expect(await app.up()).toBe(true)
    expect(app.run('status').stdout).toContain('nothing will restart it')
    const again = app.run('start')
    expect(again.status, again.stdout).toBe(0)
    expect(app.run('status').stdout).not.toContain('nothing will restart it')
    lose()
    expect(app.run('stop').stdout).toContain('Stopped.')
    expect(await app.up()).toBe(false)
  }, 90_000)

  it('leaves an app that cannot open its archive running, and says where to read why', async () => {
    const app = await install('broken', NO_PS, BROKEN)
    const start = app.run('start')
    expect(start.status).toBe(1)
    expect(start.stdout).toContain('cannot open the archive')
    expect(await app.up()).toBe(true)
    expect(app.run('status').stdout).toContain('cannot open the archive')
    app.run('stop')
    expect(await app.up()).toBe(false)
  }, 60_000)
})

// The tunnel program is downloaded and then run with the app behind it: only the pinned one may run.
describe.skipIf(process.platform === 'win32')('./folkbranch share', () => {
  const PINNED = '758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2'
  /** An install whose download answers with a stand-in that leaves a mark when run and names an outside address. */
  async function sharing(name: string) {
    const app = await install(name, NO_PS)
    // Keep the tunnel argument visible in /proc after startup, just like cloudflared.
    const tunnel = `#!/bin/sh
echo ran >> "${app.dir}/tunnel-ran"
exec "${process.execPath}" -e 'console.log("https://made-up.trycloudflare.com"); setTimeout(() => {}, 30000)' "$@"
`
    write(path.join(app.dir, 'stand-in'), tunnel)
    write(path.join(app.dir, 'bin', 'uname'), '#!/bin/sh\ncase "$1" in -m) echo x86_64 ;; *) echo Linux ;; esac\n', 0o755)
    write(path.join(app.dir, 'bin', 'curl'), `#!/bin/sh
case "$*" in *github.com*)
  echo "$*" >> "${app.dir}/asked"
  while [ $# -gt 0 ]; do [ "$1" = -o ] && cp "${app.dir}/stand-in" "$2"; shift; done
  exit 0 ;;
esac
PATH="${process.env.PATH}" exec curl "$@"
`, 0o755)
    const ran = () => fs.existsSync(path.join(app.dir, 'tunnel-ran'))
    const share = () => spawnSync('sh', [path.join(app.dir, 'folkbranch'), 'share', '--yes'], { env: { ...installs.at(-1)!.env, FOLKBRANCH_CLOUDFLARED: '' }, encoding: 'utf8', timeout: 60_000 })
    return { ...app, ran, share }
  }

  it('runs nothing whose checksum does not match, whether downloaded now or kept from before', async () => {
    const app = await sharing('tampered')
    write(path.join(app.dir, 'runtime', 'cloudflared'), fs.readFileSync(path.join(app.dir, 'stand-in'), 'utf8'), 0o755)
    const out = app.share()
    expect(out.status, out.stdout + out.stderr).not.toBe(0)
    expect(out.stderr).toContain('checksum')
    expect(app.ran()).toBe(false)
    expect(fs.readFileSync(path.join(app.dir, 'asked'), 'utf8')).toMatch(/releases\/download\/\d{4}\.\d+\.\d+\/cloudflared-linux-amd64/)
    expect(fs.existsSync(path.join(app.dir, 'runtime', 'cloudflared.download'))).toBe(false)
  }, 90_000)

  it('runs the program that matches', async () => {
    const app = await sharing('genuine')
    write(path.join(app.dir, 'bin', 'sha256sum'), `#!/bin/sh\necho "${PINNED}  $1"\n`, 0o755)
    const out = app.share()
    expect(out.status, out.stdout + out.stderr).toBe(0)
    expect(out.stdout).toContain('https://made-up.trycloudflare.com')
    expect(app.ran()).toBe(true)
    expect(app.share().stdout).toContain('Already shared at: https://made-up.trycloudflare.com')
  }, 90_000)
})
