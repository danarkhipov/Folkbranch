// A new data folder is its owner's alone; one opened to others on purpose keeps its permissions, and so do its new files.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const repo = path.resolve(__dirname, '..')
const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fb-modes-')))
const freePort = () => new Promise<number>((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as net.AddressInfo; s.close(() => resolve(port)) }) })
const installs: string[] = []
const run = (dir: string, command: string) => spawnSync('sh', ['-c', `umask 022; ./folkbranch ${command}`], { cwd: dir, encoding: 'utf8', timeout: 90_000, env: { ...process.env, HOME: work, FOLKBRANCH_NO_OPEN: '1' } })
const mode = (file: string) => (fs.statSync(file).mode & 0o777).toString(8)

/** An install whose app writes one file into the data folder as it starts. */
async function install(name: string) {
  const dir = path.join(work, name), port = await freePort()
  installs.push(dir)
  fs.mkdirSync(path.join(dir, 'app'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'runtime'))
  fs.copyFileSync(path.join(repo, 'folkbranch'), path.join(dir, 'folkbranch'))
  fs.chmodSync(path.join(dir, 'folkbranch'), 0o755)
  fs.writeFileSync(path.join(dir, '.local'), '')
  fs.writeFileSync(path.join(dir, '.env'), `BETTER_AUTH_URL=http://localhost:${port}\nPORT=${port}\nBIND=127.0.0.1\n`)
  fs.writeFileSync(path.join(dir, 'runtime', 'node'), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`, { mode: 0o755 })
  fs.writeFileSync(path.join(dir, 'app', 'server.js'), `require('fs').writeFileSync(process.env.DATA_DIR + '/written', 'x'); require('http').createServer((q, r) => r.end()).listen(+process.env.PORT, '127.0.0.1')`)
  return dir
}

afterAll(() => {
  for (const dir of installs) run(dir, 'stop')
  fs.rmSync(work, { recursive: true, force: true })
})

describe.skipIf(process.platform === 'win32')('the data folder', () => {
  it('is made for its owner alone, and so is what the app writes in it', async () => {
    const dir = await install('new')
    const r = run(dir, 'start')
    expect(r.status, r.stdout).toBe(0)
    expect([mode(path.join(dir, 'data')), mode(path.join(dir, 'data', 'written'))]).toEqual(['700', '600'])
  }, 120_000)

  it('keeps the permissions of a folder shared on purpose, for new files too', async () => {
    const dir = await install('shared')
    fs.mkdirSync(path.join(dir, 'data'))
    fs.chmodSync(path.join(dir, 'data'), 0o750)
    const r = run(dir, 'start')
    expect(r.status, r.stdout).toBe(0)
    expect([mode(path.join(dir, 'data')), mode(path.join(dir, 'data', 'written'))]).toEqual(['750', '644'])
  }, 120_000)
})
