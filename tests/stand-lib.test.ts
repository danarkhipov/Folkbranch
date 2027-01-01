// The test stand's own plumbing (scripts/stand-lib.mjs, scripts/verify-select.mjs, tests/ui/checks.mjs): ports, process groups,
// orphans, the lock, the stale-build guard and the change → browser-check map. These are what keep `pnpm verify`, the browser
// checks and the review copy from leaving servers behind or testing an old build.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'
import os from 'node:os'
import { afterAll, describe, expect, it } from 'vitest'
// @ts-expect-error plain JavaScript modules of the stand
import * as stand from '../scripts/stand-lib.mjs'
// @ts-expect-error plain JavaScript modules of the stand
import { checksFor, glob } from '../scripts/verify-select.mjs'
// @ts-expect-error plain JavaScript modules of the stand
import { CHECKS, pickChecks } from './ui/checks.mjs'

const made: string[] = []
afterAll(() => { for (const f of made) fs.rmSync(path.join(stand.RUN_DIR, `${f}.json`), { force: true }) })

describe('ports', () => {
  it('skips the ports that fetch refuses even on loopback', async () => {
    const port = await stand.takePort(6666)
    try { expect(port).toBeGreaterThan(6669) } finally { stand.releasePort(port) }
    await expect(stand.takePort(6697, { exact: true })).rejects.toThrow(/blocked by fetch/)
  })

  it('skips a port in use and reserves the one it gives, so a second taker gets another', async () => {
    const busy = net.createServer()
    await new Promise<void>((r) => busy.listen(0, '127.0.0.1', () => r()))
    const used = (busy.address() as net.AddressInfo).port
    const a = await stand.takePort(used)
    expect(a).not.toBe(used)
    // Reserved by this process: free for it to take again (a retry of the same check), and on record for other processes.
    expect(await stand.takePort(used, { exact: false })).toBe(a)
    await expect(stand.takePort(used, { exact: true })).rejects.toThrow(/taken/)
    stand.releasePort(a)
    busy.close()
  })
})

describe('process groups and orphans', () => {
  it('stops a whole group, the child it started included', async () => {
    const leader = stand.spawnGroup(process.execPath, ['-e', "require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' }); setInterval(() => {}, 1000)"], { stdio: 'ignore' })
    await new Promise((r) => setTimeout(r, 300))
    await stand.stopGroup(leader.pid, 2000)
    expect(() => process.kill(-leader.pid, 0)).toThrow()
  })

  it('stops a server whose starter is gone, and leaves one whose starter lives', async () => {
    // A stand-in for `next start` in this checkout: node, started here. Its starter: a process that already ended.
    const orphan = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { cwd: stand.root, detached: true, stdio: 'ignore' })
    const dead = spawn(process.execPath, ['-e', '0'])
    await new Promise((r) => dead.on('exit', r))
    const kept = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { cwd: stand.root, detached: true, stdio: 'ignore' })
    made.push('test-orphan', 'test-kept')
    stand.writePidFile('test-orphan', { pid: orphan.pid, parent: dead.pid, port: 1, kind: 'test' })
    stand.writePidFile('test-kept', { pid: kept.pid, parent: process.pid, port: 2, kind: 'test' })
    await new Promise((r) => setTimeout(r, 200))
    const reaped = await stand.reapOrphans()
    expect(reaped.map((f: { name: string }) => f.name)).toContain('test-orphan')
    expect(stand.pidAlive(orphan.pid)).toBe(false)
    expect(stand.pidAlive(kept.pid)).toBe(true)
    expect(stand.readPidFile('test-kept')).not.toBeNull()
    await stand.stopGroup(kept.pid)
  })
})

describe('the lock', () => {
  it('refuses while a live process holds it and takes over from a dead one', async () => {
    const file = path.join(stand.root, '.local/locks/test-lock.lock')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const holder = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
    fs.writeFileSync(file, JSON.stringify({ pid: holder.pid, what: 'another verify', at: 'now' }))
    expect(() => stand.acquireLock('test-lock')).toThrow(/another test-lock run holds .*another verify/)
    holder.kill('SIGKILL')
    await new Promise((r) => holder.on('exit', r))
    const release = stand.acquireLock('test-lock')
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).pid).toBe(process.pid)
    release()
    expect(fs.existsSync(file)).toBe(false)
  })
})

describe('the stale-build guard', () => {
  it("tells a server on another build than .next's apart from one on the same build", async () => {
    expect(stand.sameBuild('1.9.0-mxg5lbez', '1-9-0-mxg5lbez')).toBe(true)
    expect(stand.sameBuild('1.9.0-mxg5lbez', '1.9.0-mxg63l6v')).toBe(false)
    expect(stand.sameBuild('', '')).toBe(false)
    const local = stand.localBuild()
    const serve = (build: string) => new Promise<{ url: string; close: () => void }>((resolve) => {
      const s = http.createServer((_, res) => res.end(JSON.stringify({ build, protocol: 2, state: 'ready' })))
      s.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${(s.address() as net.AddressInfo).port}`, close: () => s.close() }))
    })
    const old = await serve('0.0.1-old')
    const r = await stand.staleBuildCheck(old.url)
    old.close()
    if (!local) { expect(r.ok).toBeNull(); return }
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/STALE SERVER.*review:restart/)
    const same = await serve(local.build)
    expect((await stand.staleBuildCheck(same.url)).ok).toBe(true)
    same.close()
    expect((await stand.staleBuildCheck('http://127.0.0.1:9')).ok).toBeNull()
  })
})

describe('browser checks and the change map', () => {
  it('every check has a unique name, and every name the map uses exists', () => {
    const names = CHECKS.map((c: { name: string }) => c.name)
    expect(new Set(names).size).toBe(names.length)
    expect(() => checksFor([], CHECKS)).not.toThrow()
  })

  it('picks by exact name before part of a file name', () => {
    expect(pickChecks(['layout']).map((c: { name: string }) => c.name)).toEqual(['layout'])
    expect(pickChecks(['family-overview']).length).toBe(3)
    expect(pickChecks(['pages-']).map((c: { name: string }) => c.name).sort()).toEqual(['pages-layout', 'pages-root', 'pages-ux'])
  })

  it('maps changed files to checks: docs to none, the kit to every check, a component to its checks', () => {
    expect(glob('components/ui/**').test('components/ui/button.tsx')).toBe(true)
    expect(glob('components/page-*').test('components/page-tree.tsx')).toBe(true)
    expect(glob('components/page-*').test('components/page/x.tsx')).toBe(false)
    expect(checksFor(['docs/TESTING.md', 'CHANGELOG.md', 'tests/api.test.ts'], CHECKS)).toMatchObject({ all: false, names: [] })
    expect(checksFor(['components/ui/button.tsx'], CHECKS).all).toBe(true)
    const pages = checksFor(['components/page-tree.tsx'], CHECKS)
    expect(pages.names).toEqual(expect.arrayContaining(['person-pages', 'pages-root', 'sync-collab']))
    expect(checksFor(['tests/ui/toast.mjs'], CHECKS).names).toEqual(['toast'])
    // A component no rule names still gets the basic layout checks.
    expect(checksFor(['components/some-new-thing.tsx'], CHECKS).names).toEqual(expect.arrayContaining(['layout', 'kit-gallery']))
  })
})

it.skipIf(process.platform === 'win32')('install cache cleanup refuses an unrelated directory before invoking Docker', ({ onTestFinished }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'install cache '))
  onTestFinished(() => fs.rmSync(dir, { recursive: true, force: true }))
  const cache = path.join(dir, 'archive')
  fs.mkdirSync(cache)
  const photo = path.join(cache, 'family.jpg')
  fs.writeFileSync(photo, 'keep')
  fs.writeFileSync(path.join(dir, 'docker'), '#!/bin/sh\ntouch "$FB_INSTALL_CACHE/../called"\n', { mode: 0o755 })
  const result = spawnSync(process.execPath, ['scripts/verify-install.mjs', '--clean-cache', '--old-ref', 'HEAD'], {
    encoding: 'utf8', env: { ...process.env, FB_INSTALL_CACHE: cache, PATH: dir + path.delimiter + process.env.PATH },
  })
  expect(result.stderr).toContain('Not an install cache')
  expect(result.status).toBe(2)
  expect(fs.existsSync(path.join(dir, 'called'))).toBe(false)
  expect(fs.readFileSync(photo, 'utf8')).toBe('keep')
})
