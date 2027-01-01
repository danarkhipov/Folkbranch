import fs from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { DATA_DIR, getDb, MEDIA_DIR, openAt } from '../lib/db'
import { PENDING } from '../lib/db/restore'
import * as archive from '../lib/ops/archive'
import { protect } from '../lib/ops/backup-cipher'
import type { Actor } from '../lib/ops/core'
import { fullStatus, runFullBackup } from '../lib/ops/offsite'
import { createPerson } from '../lib/ops/people'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
let root: string
let folder: string
const objectsIn = async (pool: string) => (await fs.readdir(pool, { recursive: true })).filter(n => n.includes(path.sep))
const datesIn = async (dir: string) => (await fs.readdir(dir)).filter(n => /^\d{4}-/.test(n)).sort()
const files = { 'photo.jpg': 'family photo bytes', 'voice.webm': 'recording bytes' }
beforeAll(async () => {
  root = await fs.mkdtemp(path.resolve('..', 'backup-test-'))
  folder = path.join(root, 'copies')
  await fs.mkdir(folder)
  vi.stubEnv('FOLKBRANCH_BACKUP_ROOT', root)
  createPerson(owner, { givenName: 'Лена', surname: 'Тестова' })
  createPerson(owner, { givenName: 'Игорь', surname: 'Тестов' })
  for (const [name, data] of Object.entries(files)) {
    await fs.writeFile(path.join(MEDIA_DIR, name), data)
    getDb().$client.prepare('insert into media (id,filename,mime) values (?,?,?)').run(name, name, name.endsWith('jpg') ? 'image/jpeg' : 'audio/webm')
  }
})
afterAll(async () => {
  vi.unstubAllEnvs()
  if (root) await fs.rm(root, { recursive: true, force: true })
})

it('only lets an owner use the private mount, never the app, data, or a link outside', async () => {
  const reader = { ...owner, role: 'reader' as const }
  await expect(fullStatus(reader)).rejects.toMatchObject({ status: 403 })
  await expect(runFullBackup(reader, 'save', folder)).rejects.toMatchObject({ status: 403 })
  const link = path.join(root, 'link')
  await fs.symlink(DATA_DIR, link, 'dir')
  for (const target of [path.join(root, 'absent'), link, process.cwd(), DATA_DIR, path.dirname(root)]) {
    await expect(runFullBackup(owner, 'save', target)).rejects.toMatchObject({ status: 400 })
  }
  expect(await fullStatus(owner)).toMatchObject({ enabled: false })
})

it('restores the scheduled folder into an empty installation and verifies every record and file', async () => {
  const result = await runFullBackup(owner, 'save', folder)
  expect(result).toMatchObject({ enabled: true, same: (await fs.stat(folder)).dev === (await fs.stat(DATA_DIR)).dev, last: expect.any(Number) })
  const dir = path.join(folder, (await fs.readdir(folder))[0])
  const [first] = await datesIn(dir)
  await runFullBackup()
  expect(await datesIn(dir)).toEqual([first])
  await fs.rm(path.join(dir, first), { recursive: true })
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 86400001)
  try { await runFullBackup() } finally { vi.restoreAllMocks() }
  const [name] = await datesIn(dir)

  expect(name).not.toBe(first)
  const date = path.join(dir, name)
  const file = path.join(date, 'index.zip')
  const pool = path.join(dir, 'objects')
  await expect(fs.stat(path.join(DATA_DIR, PENDING))).rejects.toMatchObject({ code: 'ENOENT' })
  await archive.stageRestore(file, undefined, pool)
  await checkCleanInstall('clean')
  const [object] = await objectsIn(pool)
  await fs.truncate(path.join(pool, object), 1)
  await expect(archive.verifyArchive(file, pool)).rejects.toThrow()
  await expect(archive.stageRestore(file, undefined, pool)).rejects.toThrow()
})

it('retains seven verified copies and leaves them alone on low space or a missing mount', async () => {
  const target = path.join(root, 'daily')
  await fs.mkdir(target)
  const photo = path.join(MEDIA_DIR, 'photo.jpg')
  await runFullBackup(owner, 'save', target)
  await fs.writeFile(photo, 'new photo')
  for (let n = 0; n < 6; n++) await runFullBackup(owner, 'save', target)
  const dir = path.join(target, (await fs.readdir(target))[0])
  const dates = await datesIn(dir)
  const oldest = path.join(dir, dates[0])
  const pool = path.join(dir, 'objects')
  expect(await objectsIn(pool)).toHaveLength(3)
  await archive.stageRestore(path.join(oldest, 'index.zip'), undefined, pool)
  await checkCleanInstall('first-date')
  await runFullBackup(owner, 'save', target)
  const kept = await datesIn(dir)
  expect(kept).toHaveLength(7)
  expect(await objectsIn(pool)).toHaveLength(2)
  expect(kept).not.toContain(dates[0])
  for (const name of kept) {
    const date = path.join(dir, name)
    await archive.stageRestore(path.join(date, 'index.zip'), undefined, pool)
    expect(await fs.readFile(path.join(DATA_DIR, PENDING, 'media/photo.jpg'), 'utf8')).toBe('new photo')
  }
  // A drive returning different bytes on read-back must never cause a good copy to be rotated out.
  const verify = archive.verifyArchive
  vi.spyOn(archive, 'verifyArchive').mockImplementationOnce(async file => {
    await fs.truncate(file, 50)
    await verify(file)
  })
  try { expect(await runFullBackup(owner, 'save', target)).toMatchObject({ problem: 'failed' }) }
  finally { vi.restoreAllMocks() }
  expect(await datesIn(dir)).toEqual(kept)
  const disk = await fs.statfs(dir)
  vi.spyOn(fs, 'statfs').mockResolvedValue({ ...disk, bavail: 0 })
  try { expect(await runFullBackup(owner, 'save', target)).toMatchObject({ problem: 'disk' }) }
  finally { vi.restoreAllMocks() }
  expect(await datesIn(dir)).toEqual(kept)
  // A damaged reference list must never authorize deletion of an older date's only object.
  await fs.writeFile(path.join(dir, kept.at(-1)!, 'refs'), '')
  await fs.writeFile(photo, 'third photo')
  expect(await runFullBackup(owner, 'save', target)).toMatchObject({ problem: 'failed' })
  expect(await objectsIn(pool)).toHaveLength(3)
  expect(await datesIn(dir)).toHaveLength(8)
  await fs.writeFile(photo, files['photo.jpg'])
  await fs.rename(target, target + '-offline')
  await fs.mkdir(target)
  await runFullBackup()
  expect(await fullStatus(owner)).toMatchObject({ problem: 'folder' })
  expect(await fs.readdir(target)).toEqual([])
  expect(await runFullBackup(owner, 'later')).toMatchObject({ later: expect.any(Number) })
  expect(await runFullBackup(owner, 'stop')).toMatchObject({ enabled: false })
})

it('uses a sealed schedule key but restores with only the password on a new server', async () => {
  const target = path.join(root, 'protected')
  await fs.mkdir(target)
  const password = 'вымышленный пароль 🔐'
  const result = await runFullBackup(owner, 'save', target, password)
  expect(result).toMatchObject({ encrypted: true, last: expect.any(Number) })
  expect(result).not.toHaveProperty('box')
  expect(await fs.readFile(path.join(DATA_DIR, 'full-backup.json'), 'utf8')).not.toContain(password)
  const dir = path.join(target, (await fs.readdir(target))[0])
  const first = (await datesIn(dir))[0]
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 86400001)
  try { await runFullBackup() } finally { vi.restoreAllMocks() }
  const second = (await datesIn(dir)).find(n => n !== first)!
  const date = path.join(dir, second)
  const file = path.join(date, 'index.fbk')
  const pool = path.join(dir, 'objects')
  const objects = await objectsIn(pool)
  expect(objects).toHaveLength(2)
  for (const object of objects) {
    expect((await fs.readFile(path.join(pool, object))).includes(Buffer.from(files['photo.jpg']))).toBe(false)
  }
  const bytes = await fs.readFile(file)
  expect(bytes.includes(Buffer.from(files['photo.jpg']))).toBe(false)
  expect(bytes.subarray(24, 40)).not.toEqual((await fs.readFile(path.join(dir, first, 'index.fbk'))).subarray(24, 40))
  vi.stubEnv('BETTER_AUTH_SECRET', 'a-different-invented-server-secret')
  await fs.rm(path.join(DATA_DIR, PENDING), { recursive: true, force: true })
  await expect(archive.stageRestore(file, 'wrong', pool)).rejects.toMatchObject({ status: 400 })
  const bad = path.join(root, 'broken.fbk')
  await fs.writeFile(bad, bytes.subarray(0, bytes.length - 20))
  await expect(archive.stageRestore(bad, password)).rejects.toMatchObject({ status: 400 })
  bytes[60] ^= 1
  await fs.writeFile(bad, bytes)
  await expect(archive.stageRestore(bad, password)).rejects.toMatchObject({ status: 400 })
  await expect(fs.stat(path.join(DATA_DIR, PENDING))).rejects.toMatchObject({ code: 'ENOENT' })
  await expect(archive.stageRestore(file, password, pool)).resolves.toMatchObject({ people: 2, photos: 2 })
  await checkCleanInstall('fresh')
  await fs.truncate(path.join(pool, objects[0]), 10)
  await expect(archive.stageRestore(file, password, pool)).rejects.toMatchObject({ status: 400 })
  expect(await runFullBackup(owner, 'save', target)).toMatchObject({ encrypted: true, problem: 'failed' })
  expect(await datesIn(dir)).toHaveLength(2)
})

async function checkCleanInstall(name: string) {
  const clean = path.join(root, name)
  await fs.mkdir(clean)
  await fs.cp(path.join(DATA_DIR, PENDING), path.join(clean, PENDING), { recursive: true })
  const restored = openAt(clean).$client
  try {
    for (const table of ['persons', 'media', 'history']) {
      const sql = 'select * from ' + table + ' order by rowid'
      const rows = getDb().$client.prepare(sql).all()
      expect(rows.length).toBeGreaterThan(0)
      expect(restored.prepare(sql).all()).toEqual(rows)
    }
    for (const [key, value] of Object.entries(files)) expect(await fs.readFile(path.join(clean, 'media', key), 'utf8')).toBe(value)
  } finally { restored.close() }
}

it('asks ten characters of a new password, and goes on with a shorter one chosen before', async () => {
  const target = path.join(root, 'short')
  await fs.mkdir(target)
  await expect(runFullBackup(owner, 'save', target, 'девять ab')).rejects.toMatchObject({ status: 400, message: expect.stringContaining('10') })
  await expect(runFullBackup(owner, 'save', target, '🔐🔐🔐🔐🔐')).rejects.toMatchObject({ status: 400 })
  expect(await fs.readdir(target)).toEqual([])
  // A schedule an earlier version saved with a short password: its sealed key stays good.
  await runFullBackup(owner, 'save', target, 'десять abc')
  const config = path.join(DATA_DIR, 'full-backup.json')
  await fs.writeFile(config, JSON.stringify({ ...JSON.parse(await fs.readFile(config, 'utf8')), box: await protect('old'), last: undefined }))
  expect(await runFullBackup(owner, 'save', target)).toMatchObject({ encrypted: true, last: expect.any(Number) })
  const dir = path.join(target, (await fs.readdir(target))[0])
  await fs.rm(path.join(DATA_DIR, PENDING), { recursive: true, force: true })
  await expect(archive.stageRestore(path.join(dir, (await datesIn(dir)).at(-1)!, 'index.fbk'), 'old', path.join(dir, 'objects'))).resolves.toMatchObject({ people: 2 })
  await runFullBackup(owner, 'stop')
})
