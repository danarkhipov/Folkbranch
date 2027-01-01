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

    const badBundle = (name: string) => {
      program(path.join(work, name, 'folkbranch-test'), `process.exit(1) // ${name}`)
      const file = path.join(work, `${name}.tar.gz`)
      expect(sh(`tar -czf "${file}" -C "${path.join(work, name)}" folkbranch-test`).status).toBe(0)
      write(`${file}.sha256`, `${createHash('sha256').update(fs.readFileSync(file)).digest('hex')}  ${name}.tar.gz\n`)
      return file
    }
    const bundle = badBundle('bad-one')

    vi.spyOn(process, 'cwd').mockReturnValue(path.join(dir, 'app'))
    const command = updateHow('local', '9.9.9').back!.command!
    // Run before anything failed, it touches nothing: there is no previous version to go back to yet.
    expect(sh(command).status).not.toBe(0)
    expect(fs.existsSync(path.join(dir, 'app', 'server.js'))).toBe(true)

    const install = sh(`sh "${path.join(repo, 'install.sh')}" --local --dir "${dir}"`, { FOLKBRANCH_BUNDLE: pathToFileURL(bundle).href })
    expect(install.status, install.stdout + install.stderr).toBe(1)
    expect(install.stdout.split('\n')).toContain(`  ${command}`)

    // A second version that does not start either: the one kept is still the one that worked, not the first failure.
    const again = sh(`sh "${path.join(repo, 'install.sh')}" --local --dir "${dir}"`, { FOLKBRANCH_BUNDLE: pathToFileURL(badBundle('bad-two')).href })
    expect(again.status, again.stdout + again.stderr).toBe(1)
    expect(fs.readFileSync(path.join(dir, 'app.old', 'server.js'), 'utf8')).toContain('previous')

    const back = sh(command)
    expect(back.status, back.stdout + back.stderr).toBe(0)
    expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toBe('previous')
    expect(fs.readFileSync(path.join(dir, 'data', 'family.db'), 'utf8')).toBe('the archive')
  }, 120_000)

  it('keeps the previous version after an update that starts, and `folkbranch rollback` goes to it and back', async () => {
    const at = path.join(work, 'two versions')
    const port = await freePort()
    const version = fs.readFileSync(path.join(repo, 'install.sh'), 'utf8').match(/^NODE_VERSION=(.*)$/m)![1]
    program(path.join(at, 'app'), `require('http').createServer((q, r) => r.end('old')).listen(+process.env.PORT, '127.0.0.1')`)
    fs.copyFileSync(path.join(repo, 'folkbranch'), path.join(at, 'folkbranch'))
    fs.chmodSync(path.join(at, 'folkbranch'), 0o755)
    write(path.join(at, '.local'), '')
    write(path.join(at, '.env'), `BETTER_AUTH_URL=http://localhost:${port}\nPORT=${port}\nBIND=127.0.0.1\n`)
    write(path.join(at, 'data', 'family.db'), 'the archive')
    write(path.join(at, 'runtime', 'node'), `#!/bin/sh\n[ "$1" = -v ] && { echo v${version}; exit 0; }\nexec "${process.execPath}" "$@"\n`, 0o755)
    const launch = `"${path.join(at, 'folkbranch')}"`
    const answer = async () => (await fetch(`http://127.0.0.1:${port}/`)).text()
    try {
      expect(sh(`${launch} rollback`).status).toBe(1)
      program(path.join(work, 'good', 'folkbranch-test'), `require('http').createServer((q, r) => r.end('new')).listen(+process.env.PORT, '127.0.0.1')`)
      const file = path.join(work, 'good.tar.gz')
      expect(sh(`tar -czf "${file}" -C "${path.join(work, 'good')}" folkbranch-test`).status).toBe(0)
      write(`${file}.sha256`, `${createHash('sha256').update(fs.readFileSync(file)).digest('hex')}  good.tar.gz\n`)
      const install = sh(`sh "${path.join(repo, 'install.sh')}" --local --dir "${at}"`, { FOLKBRANCH_BUNDLE: pathToFileURL(file).href })
      expect(install.status, install.stdout + install.stderr).toBe(0)
      expect(await answer()).toBe('new')
      for (const then of ['old', 'new']) {
        const back = sh(`${launch} rollback`)
        expect(back.status, back.stdout + back.stderr).toBe(0)
        expect(await answer()).toBe(then)
      }
      expect(fs.readFileSync(path.join(at, 'data', 'family.db'), 'utf8')).toBe('the archive')
    } finally { sh(`${launch} stop`) }
  }, 180_000)

  it('the command for a server is the same one, run as root', () => {
    vi.spyOn(process, 'cwd').mockReturnValue('/opt/folkbranch/app')
    expect(updateHow('server', '9.9.9').back!.command).toBe('cd "/opt/folkbranch" && test -d app.old && sudo ./folkbranch stop && sudo mv app app.failed && sudo mv app.old app && sudo cp app/folkbranch . && sudo ./folkbranch start')
  })
})
