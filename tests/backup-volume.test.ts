// The scheduled full copy on a real FAT32, exFAT or other mounted volume, including a disk that fills up part way.
// Skipped unless FOLKBRANCH_TEST_VOLUME names a mounted, empty, writable volume (a small disk image will do):
//   hdiutil create -size 64m -fs "MS-DOS FAT32" -volname FBFAT -type UDIF fat.dmg && hdiutil attach fat.dmg -nobrowse
//   FOLKBRANCH_TEST_VOLUME=/Volumes/FBFAT npx vitest run tests/backup-volume.test.ts   (then hdiutil detach /Volumes/FBFAT)
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { DATA_DIR, getDb, MEDIA_DIR, openAt } from '../lib/db'
import { PENDING } from '../lib/db/restore'
import * as archive from '../lib/ops/archive'
import type { Actor } from '../lib/ops/core'
import { fullStatus, runFullBackup } from '../lib/ops/offsite'
import { createPerson } from '../lib/ops/people'

const volume = process.env.FOLKBRANCH_TEST_VOLUME
const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')
const photos = async (dir: string) => Object.fromEntries(await Promise.all((await fs.readdir(dir)).sort().map(async n => [n, sha(await fs.readFile(path.join(dir, n)))])))
let target = ''

beforeAll(async () => {
  if (!volume) return
  vi.stubEnv('FOLKBRANCH_BACKUP_ROOT', volume)
  target = path.join(volume, 'copies-' + process.pid)
  await fs.mkdir(target)
  createPerson(owner, { givenName: 'Диск', surname: 'Проверочный' })
})
afterAll(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  if (target) await fs.rm(target, { recursive: true, force: true })
})

const addPhoto = async (name: string, bytes: number) => {
  await fs.writeFile(path.join(MEDIA_DIR, name), randomBytes(bytes))
  getDb().$client.prepare('insert into media (id,filename,mime) values (?,?,?)').run(name, name, 'image/jpeg')
}
const day = (n: number, base: number) => vi.spyOn(Date, 'now').mockReturnValue(base + n * 86400000 + 1)

it.skipIf(!volume).each([['plain', undefined], ['password', 'длинный пароль 🔐']] as const)('%s: dates restore from the volume and a full disk keeps the earlier dates', async (name, password) => {
  const folder = path.join(target, name)
  await fs.mkdir(folder)
  const base = Date.now()
  const states: { date: string; photos: Record<string, string> }[] = []
  let dir = ''
  for (let n = 0; n < 3; n++) {
    await addPhoto(`${name}-p${n}.jpg`, 2_000_000 + n)
    day(n, base)
    try { if (n) await runFullBackup(); else await runFullBackup(owner, 'save', folder, password) } finally { vi.restoreAllMocks() }
    dir ||= path.join(folder, (await fs.readdir(folder))[0])
    const dates = (await fs.readdir(dir)).filter(f => /^\d{4}-/.test(f) && !f.endsWith('.part')).sort()
    states.push({ date: dates.at(-1)!, photos: await photos(MEDIA_DIR) })
    expect(dates, JSON.stringify(await fullStatus(owner))).toHaveLength(n + 1)
    expect(await fullStatus(owner)).toMatchObject({ same: false })
  }
  for (const s of states) {
    await archive.stageRestore(path.join(dir, s.date, password ? 'index.fbk' : 'index.zip'), password, path.join(dir, 'objects'))
    expect(await photos(path.join(DATA_DIR, PENDING, 'media'))).toEqual(s.photos)
    const clean = path.join(DATA_DIR, '..', `vol-${name}-${s.date.slice(0, 23).replace(/\W/g, '')}`)
    await fs.rm(clean, { recursive: true, force: true })
    await fs.mkdir(clean)
    await fs.cp(path.join(DATA_DIR, PENDING), path.join(clean, PENDING), { recursive: true })
    const restored = openAt(clean).$client
    try { expect(restored.prepare('select count(*) from persons').pluck().get()).toBe(1) } finally { restored.close(); await fs.rm(clean, { recursive: true, force: true }) }
  }
  // Fill the volume so that the next copy starts (the spare-room check passes) and runs out of space part way.
  const before = (await fs.readdir(dir)).filter(f => /^\d{4}-/.test(f)).sort()
  for (let i = 0; i < 3; i++) await addPhoto(`${name}-big${i}.jpg`, 9_000_000)
  const filler = path.join(volume!, 'filler-' + process.pid)
  const free = async () => { const s = await fs.statfs(volume!); return s.bavail * s.bsize }
  const fill = await free() - 20 * 1024 * 1024
  const handle = await fs.open(filler, 'w')
  for (let left = fill; left > 0;) { const n = Math.min(left, 1024 * 1024); await handle.write(Buffer.alloc(n)); left -= n }
  await handle.close()
  try {
    day(3, base)
    try { await runFullBackup() } finally { vi.restoreAllMocks() }
    expect(await fullStatus(owner)).toMatchObject({ problem: 'disk' })
    expect((await fs.readdir(dir)).filter(f => /^\d{4}-/.test(f)).sort()).toEqual(before)
    expect((await fs.readdir(dir)).filter(f => f.endsWith('.part'))).toEqual([])
    // The earlier dates still restore after the failure.
    await archive.stageRestore(path.join(dir, before[0], password ? 'index.fbk' : 'index.zip'), password, path.join(dir, 'objects'))
  } finally { await fs.rm(filler, { force: true }) }
  // With room again the next run succeeds, and the objects the failed run wrote are reused, not duplicated.
  day(3, base)
  try { await runFullBackup() } finally { vi.restoreAllMocks() }
  const left = await free()
  const used = async (d: string): Promise<number> => (await Promise.all((await fs.readdir(d, { withFileTypes: true })).map(async e => e.isDirectory() ? used(path.join(d, e.name)) : (await fs.stat(path.join(d, e.name))).size))).reduce((a, b) => a + b, 0)
  expect(await fullStatus(owner), `free ${left} used ${await used(dir)} entries ${(await fs.readdir(dir)).join(',')}`).not.toHaveProperty('problem')
  expect((await fs.readdir(dir)).filter(f => /^\d{4}-/.test(f))).toHaveLength(4)
  await runFullBackup(owner, 'stop')
  // The next variant needs the room: neither its copies nor these photos stay.
  await fs.rm(folder, { recursive: true, force: true })
  for (const f of await fs.readdir(MEDIA_DIR)) await fs.rm(path.join(MEDIA_DIR, f))
  getDb().$client.prepare('delete from media').run()
}, 120_000)
