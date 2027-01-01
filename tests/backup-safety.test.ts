// Safety of the scheduled full copy that tests/offsite.test.ts does not reach: the cipher on its own, an interrupted
// copy, a password changed or removed, two copies at once, the day boundary and a database with unmerged WAL pages.
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { DATA_DIR, getDb, MEDIA_DIR, openAt } from '../lib/db'
import { PENDING } from '../lib/db/restore'
import * as archive from '../lib/ops/archive'
import { decryptTo, encryptBackup, protect, unlock } from '../lib/ops/backup-cipher'
import type { Actor } from '../lib/ops/core'
import { fullStatus, runFullBackup } from '../lib/ops/offsite'
import { createPerson } from '../lib/ops/people'
import { seal, unseal } from '../lib/sealed'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const MIB = 1024 * 1024
let root: string
const datesIn = async (dir: string) => (await fs.readdir(dir)).filter(n => /^\d{4}-/.test(n) && !n.endsWith('.part')).sort()
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex')
const encrypted = async (data: Buffer, box: string) => {
  const chunks: Buffer[] = []
  for await (const c of encryptBackup(Readable.from([data]), box)) chunks.push(c)
  return Buffer.concat(chunks)
}
const photo = (name: string, bytes: Buffer | string) => fs.writeFile(path.join(MEDIA_DIR, name), bytes)
const dayLater = (days: number, base = Date.now()) => vi.spyOn(Date, 'now').mockReturnValue(base + days * 86400000 + 1)

beforeAll(async () => {
  root = await fs.mkdtemp(path.resolve('..', 'backup-safety-'))
  vi.stubEnv('FOLKBRANCH_BACKUP_ROOT', root)
  createPerson(owner, { givenName: 'Мария', surname: 'Копина' })
  await photo('a.jpg', 'photo a')
  getDb().$client.prepare('insert into media (id,filename,mime) values (?,?,?)').run('a', 'a.jpg', 'image/jpeg')
})
afterAll(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  if (root) await fs.rm(root, { recursive: true, force: true })
})

it('round-trips a unicode password and rejects a wrong password, a flipped bit, a cut, a tail and swapped records', async () => {
  const password = 'пароль-密码-🔐'
  const box = await protect(password)
  // Two and a half records, so records can be swapped.
  const data = randomBytes(2 * MIB + 500_000)
  const file = path.join(root, 'plain.fbk')
  const good = await encrypted(data, box)
  await fs.writeFile(file, good)
  const out = path.join(root, 'out.bin')
  await decryptTo(file, out, { password })
  expect(sha(await fs.readFile(out))).toBe(sha(data))
  await fs.rm(out)
  // The key sealed on the server and the password give the same plaintext.
  await decryptTo(file, out, { box })
  expect(sha(await fs.readFile(out))).toBe(sha(data))
  await fs.rm(out)

  const cases: Record<string, Buffer> = {
    'flipped bit in the first record': Buffer.from(good),
    'flipped bit in the header': Buffer.from(good),
    'flipped bit in the last tag': Buffer.from(good),
    'cut inside a record': good.subarray(0, 40 + 4 + 1000),
    'cut after the last data record (end mark missing)': good.subarray(0, good.length - 4 - 16),
    'empty file': Buffer.alloc(0),
    'only the header': good.subarray(0, 40),
    'bytes appended': Buffer.concat([good, Buffer.from('x')]),
    'second record dropped': Buffer.concat([good.subarray(0, 40 + 4 + MIB + 16), good.subarray(40 + 2 * (4 + MIB + 16))]),
    'first two records swapped': Buffer.concat([good.subarray(0, 40), good.subarray(40 + 4 + MIB + 16, 40 + 2 * (4 + MIB + 16)), good.subarray(40, 40 + 4 + MIB + 16), good.subarray(40 + 2 * (4 + MIB + 16))]),
  }
  cases['flipped bit in the first record'][60] ^= 1
  cases['flipped bit in the header'][30] ^= 1
  cases['flipped bit in the last tag'][good.length - 1] ^= 1
  for (const [name, bytes] of Object.entries(cases)) {
    await fs.writeFile(file, bytes)
    await expect(decryptTo(file, out, { password }), name).rejects.toThrow()
    await fs.rm(out, { force: true })
  }
  await fs.writeFile(file, good)
  await expect(decryptTo(file, out, { password: 'пароль-密码-🔑' })).rejects.toThrow()
  // A wrong password hands out no plaintext at all.
  expect((await fs.stat(out)).size).toBe(0)
  await fs.rm(out)
  await expect(decryptTo(file, out, { password: '' })).rejects.toThrow()
})

it('uses a fresh file key, nonce space and header for every file, and an AEAD with a 16-byte tag', async () => {
  const box = await protect('x')
  const a = await encrypted(Buffer.from('same bytes'), box)
  const b = await encrypted(Buffer.from('same bytes'), box)
  expect(a.subarray(0, 8)).toEqual(Buffer.from([70, 66, 75, 80, 1, 16, 8, 1]))
  // The per-file salt differs, so equal plaintext never gives equal bytes.
  expect(a.subarray(24, 40)).not.toEqual(b.subarray(24, 40))
  expect(a.subarray(40).equals(b.subarray(40))).toBe(false)
  // 40 header + (4 + 10 + 16) data record + (4 + 0 + 16) end record
  expect(a.length).toBe(40 + 30 + 20)
  // The schedule salt is the same for every file under one password and different between passwords.
  expect(unlock(box).salt).toEqual(a.subarray(8, 24))
  expect(unlock(await protect('x')).salt).not.toEqual(unlock(box).salt)
})

it('keeps no password and no readable key in settings, and the sealed key opens only with this server\'s secret', async () => {
  const target = path.join(root, 'sealed')
  await fs.mkdir(target)
  const password = 'вымышленный-секрет-77'
  await runFullBackup(owner, 'save', target, password)
  const raw = await fs.readFile(path.join(DATA_DIR, 'full-backup.json'), 'utf8')
  const { box } = JSON.parse(raw)
  expect(raw).not.toContain(password)
  expect(raw).not.toContain(Buffer.from(password).toString('base64'))
  expect((await fs.stat(path.join(DATA_DIR, 'full-backup.json'))).mode & 0o077).toBe(0)
  const keys = unlock(box)
  expect(raw).not.toContain(keys.key.toString('base64'))
  expect(raw).not.toContain(keys.key.toString('hex'))
  // The status the page gets never carries the key or the folder id.
  expect(JSON.stringify(await fullStatus(owner))).not.toMatch(/box|"id"/)
  vi.stubEnv('BETTER_AUTH_SECRET', 'another-invented-secret')
  expect(unseal(box, 'full-backup-v1')).toBeNull()
  vi.unstubAllEnvs()
  vi.stubEnv('FOLKBRANCH_BACKUP_ROOT', root)
  expect(unseal(box, 'full-backup-v1')).not.toBeNull()
  // A box made for another purpose is not a backup key.
  expect(unseal(seal('x', 'ai-key'), 'full-backup-v1')).toBeNull()
  await runFullBackup(owner, 'stop')
})

it('counts an interrupted copy as nothing: the folder it left is swept and the last good date still restores', async () => {
  const target = path.join(root, 'interrupted')
  await fs.mkdir(target)
  await runFullBackup(owner, 'save', target)
  const dir = path.join(target, (await fs.readdir(target))[0])
  const [good] = await datesIn(dir)
  const pool = path.join(dir, 'objects')
  // What a killed process leaves: a half index and half objects under a .part folder, named like a real one.
  const stamp = new Date(Date.now() + 5000).toISOString().replaceAll(':', '-') + '-00000000-0000-4000-8000-000000000000'
  await fs.mkdir(path.join(dir, stamp + '.part'))
  await fs.writeFile(path.join(dir, stamp + '.part', 'index.zip'), 'PK\u0003\u0004 half')
  await fs.writeFile(path.join(dir, stamp + '.part', 'ab.part'), 'half an object')
  // A kill during pruning: an old date already renamed, not yet removed.
  await fs.mkdir(path.join(dir, good.replace(/^\d{4}/, '2001') + '.part'))
  expect(await datesIn(dir)).toEqual([good])
  await expect(archive.stageRestore(path.join(dir, good, 'index.zip'), undefined, pool)).resolves.toMatchObject({ people: 1 })
  dayLater(1)
  try { await runFullBackup() } finally { vi.restoreAllMocks() }
  expect(await fullStatus(owner)).not.toHaveProperty('problem')
  const left = await fs.readdir(dir)
  expect(left.filter(n => n.endsWith('.part'))).toEqual([])
  expect(await datesIn(dir)).toHaveLength(2)
  for (const date of await datesIn(dir)) await expect(archive.stageRestore(path.join(dir, date, 'index.zip'), undefined, pool)).resolves.toMatchObject({ people: 1 })
  await runFullBackup(owner, 'stop')
})

it('after a password change or removal every date still opens with the password it was made with', async () => {
  const target = path.join(root, 'rekey')
  await fs.mkdir(target)
  await photo('b.jpg', 'photo b')
  getDb().$client.prepare('insert or ignore into media (id,filename,mime) values (?,?,?)').run('b', 'b.jpg', 'image/jpeg')
  await runFullBackup(owner, 'save', target, 'first password')
  const dir = path.join(target, (await fs.readdir(target))[0])
  const pool = path.join(dir, 'objects')
  await runFullBackup(owner, 'save', target, 'second password')
  await runFullBackup(owner, 'save', target, null)
  const dates = await datesIn(dir)
  expect(dates).toHaveLength(3)
  const index = async (n: number) => path.join(dir, dates[n], (await fs.readdir(path.join(dir, dates[n]))).find(f => f.startsWith('index'))!)
  expect(path.basename(await index(0))).toBe('index.fbk')
  expect(path.basename(await index(2))).toBe('index.zip')
  await expect(archive.stageRestore(await index(0), 'first password', pool)).resolves.toMatchObject({ people: 1, photos: 2 })
  await expect(archive.stageRestore(await index(0), 'second password', pool)).rejects.toMatchObject({ status: 400 })
  await expect(archive.stageRestore(await index(1), 'second password', pool)).resolves.toMatchObject({ people: 1, photos: 2 })
  await expect(archive.stageRestore(await index(1), 'first password', pool)).rejects.toMatchObject({ status: 400 })
  await expect(archive.stageRestore(await index(2), undefined, pool)).resolves.toMatchObject({ people: 1, photos: 2 })
  expect(await fullStatus(owner)).toMatchObject({ encrypted: false })
  // Removing the password left no key behind.
  expect(await fs.readFile(path.join(DATA_DIR, 'full-backup.json'), 'utf8')).not.toContain('"box"')
  await runFullBackup(owner, 'stop')
})

it('keeps exactly seven dates over many days, never drops an object a kept date uses, and removes one nobody uses', async () => {
  const target = path.join(root, 'week')
  await fs.mkdir(target)
  await runFullBackup(owner, 'save', target)
  const dir = path.join(target, (await fs.readdir(target))[0])
  const pool = path.join(dir, 'objects')
  const base = Date.now()
  const objectCount = async () => (await fs.readdir(pool, { recursive: true })).filter(n => n.includes(path.sep)).length
  // Each day adds one photo and the first photo is replaced on day 9, so its old object is used by the dates before it only: while those are kept it must stay.
  const seen: string[] = []
  const expected = new Map<string, Record<string, string>>()
  const mediaHashes = async () => Object.fromEntries(await Promise.all((await fs.readdir(MEDIA_DIR)).sort().map(async n => [n, sha(await fs.readFile(path.join(MEDIA_DIR, n)))])))
  for (let day = 1; day <= 12; day++) {
    await photo(`day${day}.jpg`, 'photo of day ' + day)
    getDb().$client.prepare('insert into media (id,filename,mime) values (?,?,?)').run('d' + day, `day${day}.jpg`, 'image/jpeg')
    if (day === 9) await photo('a.jpg', 'photo a, replaced')
    dayLater(day, base)
    try { await runFullBackup() } finally { vi.restoreAllMocks() }
    const newest = (await datesIn(dir)).at(-1)!
    seen.push(newest)
    expected.set(newest, await mediaHashes())
    expect(await datesIn(dir)).toHaveLength(Math.min(day + 1, 7))
  }
  const kept = await datesIn(dir)
  expect(kept).toEqual(seen.slice(-7))
  // Objects on disk are exactly the distinct photo contents the seven kept dates use: the replaced first photo
  // (used by the kept dates before day 9 only) is still there until the last of them is pruned.
  const used = new Set<string>()
  for (const date of kept) for (const h of Object.values(expected.get(date)!)) used.add(h)
  expect(await objectCount()).toBe(used.size)
  // Every kept date restores whole and byte for byte as it was on its day.
  for (const date of kept) {
    const report = await archive.stageRestore(path.join(dir, date, 'index.zip'), undefined, pool)
    const names = (await fs.readdir(path.join(DATA_DIR, PENDING, 'media'))).sort()
    const got = Object.fromEntries(await Promise.all(names.map(async n => [n, sha(await fs.readFile(path.join(DATA_DIR, PENDING, 'media', n)))])))
    expect(report.photos).toBe(names.length)
    expect(got).toEqual(expected.get(date))
  }
  await runFullBackup(owner, 'stop')
}, 60_000)

it('names a date by its UTC day and never reorders across midnight or a changed zone', async () => {
  const target = path.join(root, 'midnight')
  await fs.mkdir(target)
  const before = Date.UTC(2031, 5, 30, 23, 59, 59, 999)
  vi.spyOn(Date, 'now').mockReturnValue(before)
  try { await runFullBackup(owner, 'save', target) } finally { vi.restoreAllMocks() }
  const dir = path.join(target, (await fs.readdir(target))[0])
  vi.spyOn(Date, 'now').mockReturnValue(before + 1 + 86400000)
  const zone = process.env.TZ
  process.env.TZ = 'Pacific/Kiritimati'
  try { await runFullBackup() } finally { vi.restoreAllMocks(); if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone }
  const dates = await datesIn(dir)
  expect(dates.map(d => d.slice(0, 24))).toEqual(['2031-06-30T23-59-59.999Z', '2031-07-02T00-00-00.000Z'])
  await runFullBackup(owner, 'stop')
})

it('runs one copy at a time and never leaves a second half-made copy', async () => {
  const target = path.join(root, 'twice')
  await fs.mkdir(target)
  const results = await Promise.allSettled([runFullBackup(owner, 'save', target), runFullBackup(owner, 'save', target), runFullBackup()])
  expect(results.filter(r => r.status === 'fulfilled').length).toBeGreaterThanOrEqual(1)
  for (const r of results) if (r.status === 'rejected') expect(r.reason).toMatchObject({ status: 409 })
  const dir = path.join(target, (await fs.readdir(target))[0])
  expect((await fs.readdir(dir)).filter(n => n.endsWith('.part'))).toEqual([])
  expect(await datesIn(dir)).toHaveLength(1)
  await runFullBackup(owner, 'stop')
})

it('copies pages that are only in the write-ahead log', async () => {
  const target = path.join(root, 'wal')
  await fs.mkdir(target)
  const db = getDb().$client
  expect(db.pragma('journal_mode', { simple: true })).toBe('wal')
  db.pragma('wal_autocheckpoint = 0')
  try {
    createPerson(owner, { givenName: 'Журнал', surname: 'Записи' })
    expect((await fs.stat(path.join(DATA_DIR, 'family.db-wal'))).size).toBeGreaterThan(0)
    // The main file has not seen the new person yet: a plain file copy would lose it.
    const raw = await fs.readFile(path.join(DATA_DIR, 'family.db'))
    expect(raw.includes(Buffer.from('Журнал'))).toBe(false)
    await runFullBackup(owner, 'save', target)
  } finally { db.pragma('wal_autocheckpoint = 1000') }
  const dir = path.join(target, (await fs.readdir(target))[0])
  const [date] = await datesIn(dir)
  const report = await archive.stageRestore(path.join(dir, date, 'index.zip'), undefined, path.join(dir, 'objects'))
  const names = (await fs.readdir(path.join(DATA_DIR, PENDING, 'media')))
  expect(names.length).toBe(report.photos)
  const restored = openAt(await (async () => { const d = path.join(root, 'wal-restored'); await fs.mkdir(d); await fs.cp(path.join(DATA_DIR, PENDING), path.join(d, PENDING), { recursive: true }); return d })()).$client
  try { expect(restored.prepare("select count(*) from persons where given_name = 'Журнал'").pluck().get()).toBe(1) } finally { restored.close() }
  await runFullBackup(owner, 'stop')
})
