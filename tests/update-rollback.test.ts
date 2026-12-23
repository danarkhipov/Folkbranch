// A new version that does not start: the real install.sh says how to go back, the update notice shows the same
// command, and running it brings the previous version up. The programs here are tiny stand-ins; nothing leaves this machine.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { updateHow } from '../lib/self-update'

const repo = path.resolve(__dirname, '..')
const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fb-rollback-')))
// A space in the path, where a careless command breaks.
const dir = path.join(work, 'my archive')
const env = { HOME: work, TMPDIR: work, PATH: process.env.PATH ?? '', FOLKBRANCH_NO_OPEN: '1' }
const sh = (cmd: string, extra: Record<string, string> = {}) => spawnSync('sh', ['-c', cmd], { cwd: work, env: { ...process.env, ...env, ...extra }, encoding: 'utf8', timeout: 90_000 })
const write = (file: string, text: string, mode?: number) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text, mode ? { mode } : undefined) }
const program = (into: string, server: string) => {
  write(path.join(into, 'server.js'), server)
  fs.copyFileSync(path.join(repo, 'folkbranch'), path.join(into, 'folkbranch'))
}
const freePort = () => new Promise<number>((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as net.AddressInfo; s.close(() => resolve(port)) }) })

afterAll(() => {
  if (fs.existsSync(path.join(dir, 'folkbranch'))) sh(`"${path.join(dir, 'folkbranch')}" stop`)
  vi.restoreAllMocks()
  fs.rmSync(work, { recursive: true, force: true })
})

describe.skipIf(process.platform === 'win32')('a new version that does not start', () => {
  it('leaves the previous one, and the command shown brings it back', async () => {
    const port = await freePort()
    program(path.join(dir, 'app'), `require('http').createServer((q, r) => r.end('previous')).listen(+process.env.PORT, '127.0.0.1')`)
    fs.copyFileSync(path.join(repo, 'folkbranch'), path.join(dir, 'folkbranch'))
    fs.chmodSync(path.join(dir, 'folkbranch'), 0o755)
    write(path.join(dir, '.local'), '')
    write(path.join(dir, '.env'), `BETTER_AUTH_URL=http://localhost:${port}\nPORT=${port}\nBIND=127.0.0.1\n`)
    write(path.join(dir, 'data', 'family.db'), 'the archive')
    // The installer keeps a Node of its own version here; a stand-in keeps it from downloading one.
    const version = fs.readFileSync(path.join(repo, 'install.sh'), 'utf8').match(/^NODE_VERSION=(.*)$/m)![1]
    write(path.join(dir, 'runtime', 'node'), `#!/bin/sh\n[ "$1" = -v ] && { echo v${version}; exit 0; }\nexec "${process.execPath}" "$@"\n`, 0o755)

    program(path.join(work, 'bundle', 'folkbranch-test'), 'process.exit(1)')
    const bundle = path.join(work, 'bundle.tar.gz')
    expect(sh(`tar -czf "${bundle}" -C "${path.join(work, 'bundle')}" folkbranch-test`).status).toBe(0)
    write(`${bundle}.sha256`, `${createHash('sha256').update(fs.readFileSync(bundle)).digest('hex')}  bundle.tar.gz\n`)

    vi.spyOn(process, 'cwd').mockReturnValue(path.join(dir, 'app'))
    const command = updateHow('local', '9.9.9').back!.command!
    // Run before anything failed, it touches nothing: there is no previous version to go back to yet.
    expect(sh(command).status).not.toBe(0)
    expect(fs.existsSync(path.join(dir, 'app', 'server.js'))).toBe(true)

    const install = sh(`sh "${path.join(repo, 'install.sh')}" --local --dir "${dir}"`, { FOLKBRANCH_BUNDLE: pathToFileURL(bundle).href })
    expect(install.status, install.stdout + install.stderr).toBe(1)
    expect(install.stdout.split('\n')).toContain(`  ${command}`)

    const back = sh(command)
    expect(back.status, back.stdout + back.stderr).toBe(0)
    expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toBe('previous')
    expect(fs.readFileSync(path.join(dir, 'data', 'family.db'), 'utf8')).toBe('the archive')
  }, 120_000)

  it('the command for a server is the same one, run as root', () => {
    vi.spyOn(process, 'cwd').mockReturnValue('/opt/folkbranch/app')
    expect(updateHow('server', '9.9.9').back!.command).toBe('cd "/opt/folkbranch" && test -d app.old && sudo ./folkbranch stop && sudo mv app app.failed && sudo mv app.old app && sudo cp app/folkbranch . && sudo ./folkbranch start')
  })
})
