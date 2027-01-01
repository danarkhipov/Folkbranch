// The scheduled full copy end to end on a synthetic archive: nine days of changes and new photos, copies plain and
// with a password, the seven-date rule, then every kept date restored into its own empty folder and compared with the
// archive as it was on that day: the rows of every table that holds the family, and the hash of every photo.
// FOLKBRANCH_BIG_BACKUP=1 adds a photo larger than one split part (1 GiB), written sparse, to prove the rejoin.
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { DATA_DIR, getDb, MEDIA_DIR, openAt } from '../lib/db'
import { PENDING } from '../lib/db/restore'
import * as archive from '../lib/ops/archive'
import type { Actor } from '../lib/ops/core'
import { runFullBackup } from '../lib/ops/offsite'
import { createPerson, updatePerson } from '../lib/ops/people'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const TABLES = ['persons', 'parent_child', 'unions', 'media', 'history']
let root: string
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')
const rows = (db: ReturnType<typeof getDb>['$client']) => Object.fromEntries(TABLES.map(t => [t, db.prepare(`select * from ${t} order by rowid`).all()]))
const photos = async (dir: string) => Object.fromEntries(await Promise.all((await fs.readdir(dir)).sort().map(async n => [n, sha(await fs.readFile(path.join(dir, n)))])))

beforeAll(async () => { root = await fs.mkdtemp(path.resolve('..', 'backup-e2e-')); vi.stubEnv('FOLKBRANCH_BACKUP_ROOT', root) })
afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); if (root) await fs.rm(root, { recursive: true, force: true }) })

describe.each([['plain', undefined], ['password', 'пароль 密码 🔐']] as const)('%s', (variant, password) => {
  it('restores each of the seven kept dates into a new folder exactly as that day was', async () => {
    const target = path.join(root, variant)
    await fs.mkdir(target)
    const first = createPerson(owner, { givenName: 'Анна', surname: variant })
    const base = Date.now()
    const seen: { date: string; rows: ReturnType<typeof rows>; photos: Record<string, string> }[] = []
    let dir = ''
    for (let day = 0; day < 9; day++) {
      // A new person and a new photo each day; the first photo is rewritten on day 4.
      createPerson(owner, { givenName: 'Родич ' + day, surname: variant })
      updatePerson(owner, first.id, { givenName: 'Анна ' + day })
      const name = `${variant}-d${day}.jpg`
      await fs.writeFile(path.join(MEDIA_DIR, name), randomBytes(1000 + day * 313))
      getDb().$client.prepare('insert into media (id,filename,mime) values (?,?,?)').run(variant + day, name, 'image/jpeg')
      if (day === 4) await fs.writeFile(path.join(MEDIA_DIR, `${variant}-d0.jpg`), randomBytes(777))
      vi.spyOn(Date, 'now').mockReturnValue(base + day * 86400000 + 1)
      try {
        if (day === 0) await runFullBackup(owner, 'save', target, password)
        else await runFullBackup()
      } finally { vi.restoreAllMocks() }
      dir ||= path.join(target, (await fs.readdir(target))[0])
      const dates = (await fs.readdir(dir)).filter(n => /^\d{4}-/.test(n) && !n.endsWith('.part')).sort()
      seen.push({ date: dates.at(-1)!, rows: rows(getDb().$client), photos: await photos(MEDIA_DIR) })
      expect(dates).toHaveLength(Math.min(day + 1, 7))
    }
    const kept = (await fs.readdir(dir)).filter(n => /^\d{4}-/.test(n)).sort()
    expect(kept).toEqual(seen.slice(2).map(s => s.date))
    // No object lives on that no kept date names.
    const needed = new Set<string>()
    for (const date of kept) for (const n of (await fs.readFile(path.join(dir, date, 'refs'), 'utf8')).split('\n')) needed.add(n)
    const onDisk = (await fs.readdir(path.join(dir, 'objects'), { recursive: true })).filter(n => n.includes(path.sep)).map(n => path.basename(n))
    expect(new Set(onDisk)).toEqual(needed)
    for (const date of kept) {
      const day = seen.find(s => s.date === date)!
      const file = path.join(dir, date, password ? 'index.fbk' : 'index.zip')
      await archive.stageRestore(file, password, path.join(dir, 'objects'))
      const clean = path.join(root, `${variant}-${date}`)
      await fs.mkdir(clean)
      await fs.cp(path.join(DATA_DIR, PENDING), path.join(clean, PENDING), { recursive: true })
      const restored = openAt(clean).$client
      try { expect(rows(restored)).toEqual(day.rows) } finally { restored.close() }
      expect(await photos(path.join(clean, 'media'))).toEqual(day.photos)
    }
  }, 60_000)
})

it.skipIf(!process.env.FOLKBRANCH_BIG_BACKUP)('splits a photo larger than one part and joins it back byte for byte, plain and sealed', async () => {
  const name = 'big.mp4'
  const size = 1024 ** 3 + 12345
  const handle = await fs.open(path.join(MEDIA_DIR, name), 'w')
  await handle.write(Buffer.from('head'), 0, 4, 0)
  await handle.write(Buffer.from('tail'), 0, 4, size - 4)
  await handle.close()
  getDb().$client.prepare('insert into media (id,filename,mime) values (?,?,?)').run('big', name, 'video/mp4')
  const hash = createHash('sha256')
  for await (const c of (await import('node:fs')).createReadStream(path.join(MEDIA_DIR, name))) hash.update(c)
  for (const password of [undefined, 'big password']) {
    const target = path.join(root, 'big-' + (password ? 'sealed' : 'plain'))
    await fs.mkdir(target)
    await runFullBackup(owner, 'save', target, password)
    const dir = path.join(target, (await fs.readdir(target))[0])
    const objects = (await fs.readdir(path.join(dir, 'objects'), { recursive: true })).filter(n => n.includes(path.sep))
    // 1 GiB + 12345 bytes: two parts, each below FAT32's 4 GiB, besides the small photos.
    const sizes = await Promise.all(objects.map(async n => (await fs.stat(path.join(dir, 'objects', n))).size))
    expect(sizes.filter(s => s > 1024 ** 3 - 1).length).toBe(1)
    expect(Math.max(...sizes)).toBeLessThan(4 * 1024 ** 3)
    const date = (await fs.readdir(dir)).find(n => /^\d{4}-/.test(n))!
    await archive.stageRestore(path.join(dir, date, password ? 'index.fbk' : 'index.zip'), password, path.join(dir, 'objects'))
    const out = hash.copy()
    const joined = createHash('sha256')
    for await (const c of (await import('node:fs')).createReadStream(path.join(DATA_DIR, PENDING, 'media', name))) joined.update(c)
    expect(joined.digest('hex')).toBe(out.digest('hex'))
    await runFullBackup(owner, 'stop')
  }
}, 600_000)
