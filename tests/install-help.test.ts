// `--help` says what to type, in the way the person started, and installs nothing.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const repo = path.resolve(__dirname, '..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-help-'))
const run = (command: string, args: string[]) => spawnSync(command, args, { cwd: home, encoding: 'utf8', env: { ...process.env, HOME: home, FOLKBRANCH_AGAIN: '' } })
const COMMANDS = ['open', 'start', 'stop', 'restart', 'status', 'backup', 'rollback']

describe.skipIf(process.platform === 'win32')('help', () => {
  it.each(['--help', '-h', 'help'])('npx folkbranch %s: the commands, the options and Windows', (flag) => {
    const r = run(process.execPath, [path.join(repo, 'npm', 'bin.mjs'), flag])
    expect(r.status, r.stderr).toBe(0)
    for (const word of [...COMMANDS, 'npx folkbranch update', '--dir', '--port', 'install.ps1']) expect(r.stdout).toContain(word)
    expect(fs.readdirSync(home)).toEqual([])
  })

  it('install.sh says the same, and ./folkbranch help names the same commands', () => {
    const install = run('sh', [path.join(repo, 'install.sh'), '--help'])
    const launcher = run('sh', [path.join(repo, 'folkbranch'), 'help'])
    expect([install.status, launcher.status]).toEqual([0, 0])
    for (const word of ['--dir', '--port', 'install.ps1']) expect(install.stdout).toContain(word)
    for (const word of ['open', 'backup', 'rollback', '--port', 'install.sh']) expect(launcher.stdout).toContain(word)
    expect(fs.readdirSync(home)).toEqual([])
  })
})

describe.skipIf(process.platform === 'win32')('a busy port', () => {
  it('the launcher names the command that moves to a free one, as it was started', async () => {
    const net = await import('node:net')
    const busy = net.createServer().listen(0, '127.0.0.1')
    await new Promise((done) => busy.on('listening', done))
    const port = (busy.address() as { port: number }).port
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-busy-'))
    fs.copyFileSync(path.join(repo, 'folkbranch'), path.join(dir, 'folkbranch'))
    fs.writeFileSync(path.join(dir, '.local'), '')
    fs.writeFileSync(path.join(dir, '.env'), `PORT=${port}\nBIND=127.0.0.1\n`)
    fs.mkdirSync(path.join(dir, 'runtime'))
    fs.writeFileSync(path.join(dir, 'runtime', 'node'), '#!/bin/sh\n', { mode: 0o755 })
    const { spawn } = await import('node:child_process')
    const out = await new Promise<string>((resolve) => {
      let text = ''
      const child = spawn('sh', [path.join(dir, 'folkbranch'), 'start'], { env: { ...process.env, HOME: home, FOLKBRANCH_AGAIN: 'npx folkbranch' } })
      child.stdout.on('data', (d) => { text += d })
      child.on('close', () => resolve(text))
    })
    busy.close()
    expect(out).toMatch(new RegExp(`Port ${port} is in use[\\s\\S]*\\n  npx folkbranch --port \\d+ --dir "`))
    expect(out).not.toContain(`--port ${port}`)
  }, 60_000)
})
