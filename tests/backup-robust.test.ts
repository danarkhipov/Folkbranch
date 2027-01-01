// Copies that do not disturb each other, and a housekeeping timer that never takes the server down.
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import yazl from 'yazl'
import { DATA_DIR, getDb, MEDIA_DIR, tidyDatabase } from '../lib/db'
import { archiveStream } from '../lib/ops/archive'
import { tell } from '../lib/ops/app-config'
import { backupStatus, runAutoBackup } from '../lib/ops/auto-backup'
import type { Actor } from '../lib/ops/core'
import { systemFolder } from '../lib/ops/offsite'
import { objectWriter } from '../lib/ops/snapshot'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }

describe('two daily copies in one minute', () => {
  it('the second failing leaves the first whole', async () => {
    const now = Date.UTC(2026, 4, 5, 6, 7)
    const name = await runAutoBackup({ force: true, now })
    const file = path.join(DATA_DIR, 'backups', 'daily', name!, 'family.db')
    const size = fs.statSync(file).size
    const spy = vi.spyOn(getDb().$client, 'backup').mockRejectedValueOnce(new Error('disk I/O error'))
    await expect(runAutoBackup({ force: true, now })).rejects.toThrow('disk I/O error')
    spy.mockRestore()
    expect(fs.statSync(file).size).toBe(size)
    expect(await backupStatus(owner)).toMatchObject({ problem: 'failed', low: false })
  })
})

describe('a copy asked for while a change is open on the connection', () => {
  it('is reported as failed and not as made, and leaves the earlier one as it was', async () => {
    const now = Date.UTC(2026, 4, 6, 6, 7)
    const name = await runAutoBackup({ force: true, now })
    const folder = path.join(DATA_DIR, 'backups', 'daily')
    const before = [fs.readdirSync(folder), fs.statSync(path.join(folder, name!, 'family.db')).size]
    const sqlite = getDb().$client
    sqlite.exec('BEGIN')
    sqlite.prepare("insert into settings (key, value) values ('open-change', '1')").run()
    try {
      // SQLite copies nothing then, and says it is done.
      expect(await runAutoBackup({ force: true, now })).toBeNull()
      expect(await runAutoBackup({ force: true, now: now + 3600_000 })).toBeNull()
      expect(await backupStatus(owner)).toMatchObject({ problem: 'failed' })
    } finally { sqlite.exec('ROLLBACK') }
    expect([fs.readdirSync(folder), fs.statSync(path.join(folder, name!, 'family.db')).size]).toEqual(before)
  })
})

describe('a download', () => {
  it('asked for while a change is open on the connection is refused in words, and the next one is made', async () => {
    const sqlite = getDb().$client
    sqlite.exec('BEGIN')
    sqlite.prepare("insert or replace into settings (key, value) values ('open-change', '1')").run()
    try {
      // SQLite copies nothing then, and says it is done.
      await expect(archiveStream(owner)).rejects.toMatchObject({ status: 409, message: tell('Could not make the copy, so nothing was changed. Try again.') })
    } finally { sqlite.exec('ROLLBACK') }
    const { stream } = await archiveStream(owner)
    await new Promise((done) => stream.on('close', done).on('error', done).resume())
    // The database copy is removed just after the stream closes.
    await new Promise((done) => setTimeout(done, 100))
    expect(fs.readdirSync(DATA_DIR).filter((f) => f.startsWith('.archive-'))).toEqual([])
  })

  /** Every file handed to the zip, to see that none stays open. */
  const watched = () => {
    const given: import('node:stream').Readable[] = []
    const real = yazl.ZipFile.prototype.addReadStream
    const spy = vi.spyOn(yazl.ZipFile.prototype, 'addReadStream').mockImplementation(function (this: yazl.ZipFile, ...args) { given.push(args[0] as never); return real.apply(this, args) })
    return { given, restore: () => spy.mockRestore() }
  }
  const settled = () => new Promise((done) => setTimeout(done, 100))

  it('cancelled between two files opens nothing more', async () => {
    fs.writeFileSync(path.join(MEDIA_DIR, 'between.jpg'), Buffer.alloc(1000, 1))
    const real = fsp.stat
    let asked = 0, release = () => {}, reached = () => {}
    const waiting = new Promise<void>((done) => { reached = done })
    // The first question is how large the copy will be; the second is the file's turn.
    const stat = vi.spyOn(fsp, 'stat').mockImplementation((async (file: string) => {
      if (String(file).endsWith('between.jpg') && ++asked === 2) { reached(); await new Promise<void>((done) => { release = done }) }
      return real(file)
    }) as never)
    const { given, restore } = watched()
    try {
      const { stream } = await archiveStream(owner)
      stream.resume()
      await waiting
      stream.destroy()
      await settled()
      release()
      await settled()
      expect(given).toHaveLength(1)
      expect(given.every((s) => s.destroyed)).toBe(true)
    } finally { stat.mockRestore(); restore() }
  })

  it('cancelled in the middle of a file closes it, and the next one may start', async () => {
    fs.writeFileSync(path.join(MEDIA_DIR, 'large.jpg'), randomBytes(8 * 1024 * 1024))
    const { given, restore } = watched()
    try {
      const { stream } = await archiveStream(owner)
      // Read until the large file is on its way.
      await new Promise<void>((done) => stream.on('data', () => { if (given.length > 2) { stream.destroy(); done() } }))
      await settled()
      expect(given.map((s) => s.destroyed)).toEqual(given.map(() => true))
    } finally { restore() }
    const again = await archiveStream(owner)
    await new Promise((done) => again.stream.on('close', done).on('error', done).resume())
  })
})

describe('a download and the scheduled full copy', () => {
  it('run side by side, and only two downloads wait for each other', async () => {
    const dir = fs.mkdtempSync(path.join(DATA_DIR, 'objects-'))
    const download = await archiveStream(owner)
    await expect(archiveStream(owner)).rejects.toThrow()
    const scheduled = await archiveStream(owner, objectWriter(dir, dir, new Set()))
    for (const { stream } of [download, scheduled]) await new Promise((done) => stream.on('close', done).on('error', done).resume())
  })
})

it('the housekeeping of a timer says what went wrong and goes on', () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => {})
  getDb().$client.exec('drop table sync_receipts')
  expect(() => tidyDatabase()).not.toThrow()
  expect(said).toHaveBeenCalled()
  said.mockRestore()
})

it('a USB disk may be chosen, the system\'s own folders may not', () => {
  for (const dir of ['/run/media/ann/disk', '/var/run/media/ann/disk', '/var/mnt/disk', '/mnt/disk', '/media/disk', '/backups']) expect(systemFolder(dir)).toBe(false)
  for (const dir of ['/run/user/1000', '/var/lib/x', '/var/tmp', '/etc', '/usr/local', '/boot']) expect(systemFolder(dir)).toBe(true)
})
