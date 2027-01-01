// install.sh on the Docker road, and on a 32-bit Raspberry Pi: the real script, with stand-ins for docker, uname and getconf.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const repo = path.resolve(__dirname, '..')
const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fb-docker-')))
afterAll(() => fs.rmSync(work, { recursive: true, force: true }))
const listen = () => new Promise<net.Server>((resolve) => { const s = net.createServer((c) => c.end('HTTP/1.1 200 OK\r\ncontent-length: 0\r\n\r\n')).listen(0, '127.0.0.1', () => resolve(s)) })
const portOf = (s: net.Server) => (s.address() as net.AddressInfo).port

// The container that runs is "healthy" while the file says so; `up` of a broken release takes that away and fails.
const DOCKER = `#!/bin/sh
echo "$FOLKBRANCH_IMAGE|$*" >> "$STATE/log"
case "$*" in
  *"node -e"*) [ -f "$STATE/healthy" ] ;;
  *"folkbranch.mjs doctor"*) echo "Users:   1" ;;
  "compose ps -q folkbranch") echo cid ;;
  "inspect --format {{.Image}} cid") cat "$STATE/image" ;;
  "tag "*) echo "$2" > "$STATE/previous" ;;
  "image inspect folkbranch-previous:"*) [ -f "$STATE/previous" ] ;;
  *" up "*) if [ -f "$STATE/broken" ]; then rm -f "$STATE/healthy"; exit 1; fi ;;
esac
`

function install(name: string, extra: Record<string, string> = {}) {
  const dir = path.join(work, name)
  const bin = path.join(dir, 'bin'), state = path.join(dir, 'state')
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(bin, { recursive: true })
    fs.mkdirSync(state)
    fs.writeFileSync(path.join(bin, 'docker'), DOCKER, { mode: 0o755 })
    for (const f of ['docker-compose.yml', 'Caddyfile', 'folkbranch']) fs.copyFileSync(path.join(repo, f), path.join(dir, f))
  }
  for (const [file, text] of Object.entries(extra)) fs.writeFileSync(path.join(bin, file), text, { mode: 0o755 })
  const env = { ...process.env, HOME: work, TMPDIR: work, STATE: state, PATH: `${bin}:${process.env.PATH}` }
  const run = (...args: string[]) => new Promise<{ status: number | null; out: string }>((resolve) => {
    // Not spawnSync: a server of this test answers on the busy port while the script looks at it.
    const child = spawn('sh', [path.join(repo, 'install.sh'), '--docker', '--dir', dir, ...args], { env })
    let out = ''
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { out += d })
    child.on('close', (status) => resolve({ status, out }))
  })
  const file = (f: string) => path.join(state, f)
  const settings = () => fs.readFileSync(path.join(dir, '.env'), 'utf8')
  return { dir, run, file, settings }
}

describe.skipIf(process.platform === 'win32')('install.sh with Docker', () => {
  it('moves the app on a repeated run with --port, or says why not and changes nothing', async () => {
    const app = install('port')
    fs.writeFileSync(app.file('healthy'), '')
    const free = await listen(), port = portOf(free)
    free.close()
    expect((await app.run('--port', String(port))).status).toBe(0)

    const busy = await listen(), taken = portOf(busy)
    const refused = await app.run('--port', String(taken))
    busy.close()
    expect(refused.status).toBe(1)
    expect(refused.out).toContain(`Port ${taken} is in use by another program, so the app stays on port ${port}.`)
    expect(refused.out).toMatch(/\n  sh .*install\.sh --port \d+ --dir ".*" --docker/)
    expect(app.settings()).toContain(`\nPORT=${port}\n`)

    const next = await listen(), moved = portOf(next)
    next.close()
    const again = await app.run('--port', String(moved))
    expect(again.status, again.out).toBe(0)
    expect(app.settings()).toContain(`\nPORT=${moved}\n`)
    expect(again.out).toContain(`Running at http://localhost:${moved}`)
  }, 60_000)

  it('names the way back when the new image does not start, twice in a row the same one', async () => {
    const app = install('update')
    fs.writeFileSync(app.file('healthy'), '')
    fs.writeFileSync(app.file('image'), 'sha256:worked')
    expect((await app.run()).status).toBe(0)

    fs.writeFileSync(app.file('broken'), '')
    const first = await app.run()
    expect(first.status).toBe(1)
    expect(first.out).toMatch(/FOLKBRANCH_IMAGE=folkbranch-previous:\d+ docker compose up -d --no-build/)
    // The container now runs the broken image, which does not answer: the name must not move to it.
    fs.writeFileSync(app.file('image'), 'sha256:broken')
    await app.run()
    expect(fs.readFileSync(app.file('previous'), 'utf8').trim()).toBe('sha256:worked')
  }, 60_000)
})

describe.skipIf(process.platform === 'win32')('install.sh on 32-bit ARM', () => {
  it.each([['armv7l', '32'], ['aarch64', '32']])('says that a 64-bit system is needed (%s, %s-bit programs)', (machine, bits) => {
    const app = install(`arm-${machine}`, {
      uname: `#!/bin/sh\n[ "$1" = -m ] && { echo ${machine}; exit 0; }\necho Linux\n`,
      getconf: `#!/bin/sh\necho ${bits}\n`,
    })
    const r = spawnSync('sh', [path.join(repo, 'install.sh'), '--dir', app.dir], { env: { ...process.env, HOME: work, TMPDIR: work, PATH: `${path.join(app.dir, 'bin')}:${process.env.PATH}` }, encoding: 'utf8' })
    expect(r.status).toBe(1)
    expect(r.stdout).toContain('needs a 64-bit one')
    expect(r.stdout).not.toContain('Try again in a few minutes')
    expect(fs.existsSync(path.join(app.dir, '.env'))).toBe(false)
  })
})
