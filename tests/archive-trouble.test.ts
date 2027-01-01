// An archive that cannot be opened: the server still answers and says why, and an empty database is never started over photos.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { openAt } from '../lib/db'
import { troubleOf } from '../lib/db/trouble'

const temps: string[] = []
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-trouble-')); temps.push(d); return d }
afterAll(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }) })
const db = (dir: string) => path.join(dir, 'family.db')
const put = (dir: string, name: string, text = 'x') => { fs.mkdirSync(path.join(dir, path.dirname(name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), text) }
const reason = (dir: string) => { try { openAt(dir).$client.close(); return null } catch (e) { return troubleOf(e) } }

describe('an empty database beside photos', () => {
  it('stops instead of creating one: a missing file, an empty file, a new database put in its place', () => {
    const missing = temp()
    put(missing, 'media/onePhoto01.orig.jpg')
    expect(reason(missing)).toBe('empty-database')
    expect(fs.existsSync(db(missing))).toBe(false)

    const zero = temp()
    put(zero, 'media-orphans/onePhoto01.thumb.webp')
    put(zero, 'family.db', '')
    expect(reason(zero)).toBe('empty-database')
    expect(fs.statSync(db(zero)).size).toBe(0)

    const fresh = temp()
    openAt(fresh).$client.close()
    put(fresh, 'media/oneVoice01.voice.webm')
    expect(reason(fresh)).toBe('empty-database')
  })

  it('opens a new install, and an archive that has someone in it', () => {
    const fresh = temp()
    put(fresh, 'media/.DS_Store')
    expect(reason(fresh)).toBeNull()

    const family = temp()
    const first = openAt(family)
    first.$client.prepare("insert into persons (id, given_name) values ('p1', 'Test')").run()
    first.$client.close()
    put(family, 'media/onePhoto01.orig.jpg')
    expect(reason(family)).toBeNull()
  })
})

describe('the reason', () => {
  it('is read from the error itself: each bundle of the server holds its own copy of the class', async () => {
    const dir = temp()
    put(dir, 'media/onePhoto01.orig.jpg')
    let error: unknown
    try { openAt(dir) } catch (e) { error = e }
    vi.resetModules()
    expect((await import('../lib/db/trouble')).troubleOf(error)).toBe('empty-database')
  })

  it('a file that is not a database', () => {
    const dir = temp()
    put(dir, 'family.db', 'not a database, '.repeat(100))
    expect(reason(dir)).toBe('damaged')
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('a data folder the app may not write', () => {
    const dir = temp()
    openAt(dir).$client.close()
    fs.chmodSync(db(dir), 0o400)
    expect(reason(dir)).toBe('no-access')
  })

  it('reaches /api/health as 503, and the start of the server does not fail', async () => {
    const dir = temp()
    put(dir, 'family.db', 'not a database, '.repeat(100))
    const g = globalThis as { __familyDb?: unknown; __familyDbFailure?: unknown }
    const before = { open: g.__familyDb, dir: process.env.DATA_DIR }
    g.__familyDb = undefined
    process.env.DATA_DIR = dir
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    vi.useFakeTimers()
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      vi.resetModules()
      await (await import('../instrumentation')).register()
      expect(said.mock.calls.join()).toContain('cannot open the archive (damaged)')
      const res = await (await import('../app/api/health/route')).GET()
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ ok: false, state: 'failed', reason: 'damaged' })
    } finally {
      said.mockRestore()
      vi.useRealTimers()
      vi.unstubAllEnvs()
      process.env.DATA_DIR = before.dir
      g.__familyDb = before.open
      g.__familyDbFailure = undefined
    }
  })
})
