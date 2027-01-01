// The real install.ps1 with stand-in bundles, on PowerShell where there is one (GitHub's Linux runners have `pwsh`;
// FOLKBRANCH_PWSH names another, such as a script that runs it in a container with the temp folder mounted). Nothing
// leaves this machine. It is not a Windows computer: `icacls` and the launcher are stand-ins.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { ZipFile } from 'yazl'

const script = path.resolve(__dirname, '..', 'install.ps1')
const PWSH = process.env.FOLKBRANCH_PWSH ?? 'pwsh'
const has = process.platform !== 'win32' && spawnSync(PWSH, ['-NoProfile', '-Command', 'exit 0']).status === 0

// Releases ship one Windows build, x64. Asking for an arm64 zip that is not there was the bug.
it('install.ps1 asks only for the build that exists, whatever the processor', () => {
  const text = fs.readFileSync(script, 'utf8')
  expect(text).not.toMatch(/win32-arm64|win-arm64/)
  expect(text).toContain("$Arch = 'x64'")
})

it('install.ps1 makes its secrets with the cryptographic generator', () => {
  const text = fs.readFileSync(script, 'utf8')
  expect(text).toContain('[Security.Cryptography.RandomNumberGenerator]::Create()')
  expect(text).not.toMatch(/\| *Get-Random/)
})

describe.skipIf(!has)('install.ps1 under PowerShell', () => {
  const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fb-ps1-')))
  const dir = path.join(work, 'folkbranch')
  afterAll(() => fs.rmSync(work, { recursive: true, force: true }))

  async function bundle(name: string, starts: boolean) {
    const zip = new ZipFile()
    const launcher = `#!/bin/sh\nif [ "$1" = doctor ]; then echo "Users:   1"; exit 0; fi\nif [ "$1" = start ]; then exit ${starts ? 0 : 1}; fi\n`
    for (const [file, text] of [['folkbranch.cmd', launcher], ['folkbranch.ps1', `# ${name}`], ['server.js', name]]) zip.addBuffer(Buffer.from(text), `folkbranch-win32-x64/${file}`)
    zip.end()
    const chunks: Buffer[] = []
    for await (const chunk of zip.outputStream) chunks.push(chunk as Buffer)
    const data = Buffer.concat(chunks)
    const file = path.join(work, `${name}.zip`)
    fs.writeFileSync(file, data)
    fs.writeFileSync(`${file}.sha256`, `${createHash('sha256').update(data).digest('hex')}  ${name}.zip\n`)
    return file
  }

  /** Runs the installer on one bundle. A zip keeps no run bit, so the launcher stand-in gets one as it is copied into place. */
  async function install(name: string, starts: boolean, before = '', extra: Record<string, string> = {}) {
    const env = { ...process.env, HOME: work, CI: '1', FOLKBRANCH_DIR: dir, FOLKBRANCH_BUNDLE: await bundle(name, starts), PATH: `${path.join(work, 'bin')}:${process.env.PATH}`, ...extra }
    const runnable = 'function global:Copy-Item { Microsoft.PowerShell.Management\\Copy-Item @args; if (Test-Path folkbranch.cmd) { chmod +x ./folkbranch.cmd } };'
    const child = spawn(PWSH, ['-NoProfile', '-Command', `${runnable} ${before} try { & '${script}'; exit $LASTEXITCODE } catch { Write-Host $_; exit 1 }`], { env })
    let out = ''
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { out += d })
    const status = await new Promise<number | null>((resolve) => child.on('close', resolve))
    return { status, out }
  }
  const version = (folder: string, at = dir) => { try { return fs.readFileSync(path.join(at, folder, 'server.js'), 'utf8') } catch { return null } }

  it('keeps the version that worked through two bad ones, and puts it back when the new one cannot be moved in', async () => {
    fs.mkdirSync(path.join(work, 'bin'))
    fs.writeFileSync(path.join(work, 'bin', 'icacls'), '#!/bin/sh\n', { mode: 0o755 })
    fs.mkdirSync(path.join(dir, 'runtime'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'runtime', 'node.exe'), '')

    const first = await install('v1', true)
    expect(first.status, first.out).toBe(0)
    const env = fs.readFileSync(path.join(dir, '.env'), 'utf8')
    for (const [key, length] of [['BETTER_AUTH_SECRET', 48], ['SETUP_TOKEN', 24], ['RECOVERY_TOKEN', 32]] as const) expect(env).toMatch(new RegExp(`^${key}=[A-Za-z0-9]{${length}}\\r?$`, 'm'))

    expect((await install('v2', false)).status).toBe(1)
    const third = await install('v3', false)
    expect(third.out).toContain('Rename-Item app.old app')
    expect([version('app'), version('app.old')]).toEqual(['v3', 'v1'])

    expect((await install('v4', true)).status).toBe(0)
    expect([version('app'), version('app.old'), version('app.failed')]).toEqual(['v4', null, null])
    expect(fs.readFileSync(path.join(dir, '.env'), 'utf8')).toBe(env)

    const locked = await install('v5', true, "function global:Move-Item { throw 'locked by a scanner' };")
    expect(locked.status).toBe(1)
    expect(locked.out).toContain('could not be put in place')
    expect(version('app')).toBe('v4')
  }, 600_000)

  // Windows on ARM takes the x64 build, and Node with it. A Node that cannot load the app there stops the install before
  // anything is replaced, and the words name a way out. `node.exe` here is a script that answers the probe yes or no.
  it('on ARM installs the x64 build when its Node loads the app, and refuses with a way out when it does not', async () => {
    const arm = path.join(work, 'arm')
    const at = (fits: boolean) => {
      fs.mkdirSync(path.join(arm, 'runtime'), { recursive: true })
      fs.writeFileSync(path.join(arm, 'runtime', 'node.exe'), `#!/bin/sh\nexit ${fits ? 0 : 1}\n`, { mode: 0o755 })
    }
    const env = { FOLKBRANCH_DIR: arm, PROCESSOR_ARCHITECTURE: 'ARM64' }
    at(true)
    const ok = await install('a1', true, '', env)
    expect(ok.status, ok.out).toBe(0)
    expect(version('app', arm)).toBe('a1')

    at(false)
    const refused = await install('a2', true, '', env)
    expect(refused.status).toBe(1)
    expect(refused.out).toContain('Windows on ARM')
    expect(refused.out).toContain('Docker Desktop')
    expect(refused.out).toContain('WSL')
    expect([version('app', arm), version('app.new', arm), version('app.old', arm)]).toEqual(['a1', null, null])
  }, 600_000)
})
