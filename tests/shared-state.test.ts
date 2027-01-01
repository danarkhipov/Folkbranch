// The server is built as more than one bundle: what starts it (instrumentation.ts) gets its own copy of the modules the
// routes use. A copy is what a second import after a reset is, so here one registers and the other calls.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { DATA_DIR } from '../lib/db'

async function twice<T>(load: () => Promise<T>): Promise<[T, T]> {
  vi.resetModules()
  const first = await load()
  vi.resetModules()
  const second = await load()
  expect(second).not.toBe(first)
  return [first, second]
}

describe('one registry for the whole process', () => {
  it('writes out, revokes, forgets and tells what another copy of the module registered', async () => {
    const [routes, startup] = await twice(() => import('../lib/live'))
    const heard: unknown[] = []
    const off = [
      routes.onWriteOut(() => heard.push('written')),
      routes.onAccessRevoked((user) => heard.push(user)),
      routes.onPagesReplaced((pages) => heard.push(pages)),
      routes.onAnnounce(() => heard.push('announced')),
    ]
    startup.writeOut()
    startup.revokeLiveAccess('u1')
    startup.pagesReplaced(['p1'])
    startup.announceChange('pages')
    // Once for a burst, whichever copies it came through.
    routes.announceChange('pages')
    await Promise.resolve()
    expect(heard).toEqual(['written', 'u1', ['p1'], 'announced'])
    off.forEach((stop) => stop())
    heard.length = 0
    startup.writeOut()
    expect(heard).toEqual([])
  })

  it('says in Settings that the copy the timer tried has failed', async () => {
    const [timer, settings] = await twice(() => import('../lib/ops/auto-backup'))
    const daily = path.join(DATA_DIR, 'backups', 'daily')
    fs.mkdirSync(path.dirname(daily), { recursive: true })
    fs.rmSync(daily, { recursive: true, force: true })
    fs.writeFileSync(daily, 'not a folder')
    await expect(timer.runAutoBackup({ force: true })).rejects.toThrow()
    expect(await settings.backupStatus({ userId: 'o', name: 'O', role: 'owner', personId: null })).toMatchObject({ problem: 'failed' })
    fs.rmSync(daily)
  })

  it('tells the version route that the archive did not open, though what starts the server tried it', async () => {
    const [startup, routes] = await twice(async () => ({ db: await import('../lib/db'), version: await import('../app/api/version/route') }))
    const g = globalThis as { __familyDb?: unknown; __familyDbFailure?: unknown }
    const open = g.__familyDb
    delete g.__familyDb
    // A Railway service with no volume: opening is refused.
    vi.stubEnv('RAILWAY_PROJECT_ID', 'p')
    vi.stubEnv('RAILWAY_VOLUME_MOUNT_PATH', '')
    try {
      expect(() => startup.db.getDb()).toThrow('No volume')
      expect(routes.db.dbState()).toBe('failed')
      expect(await routes.version.GET().json()).toMatchObject({ state: 'failed' })
    } finally {
      vi.unstubAllEnvs()
      delete g.__familyDbFailure
      g.__familyDb = open
    }
  })
})
