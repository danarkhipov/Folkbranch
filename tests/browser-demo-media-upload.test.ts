import { afterEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import * as mediaMetadata from '../lib/ops/media-metadata'
import * as mediaRead from '../lib/ops/media-read'
import * as db from '../lib/db'
import * as mediaPack from '../lib/browser-demo/media-pack'
import { assertDemoMediaIdAvailable, commitStagedPhoto } from '../lib/browser-demo/photo-upload'
import { stageUserMedia } from '../lib/browser-demo/user-media'
import type { Actor } from '../lib/ops/core'

const actor: Actor = { userId: 'demo', name: 'Demo', role: 'owner', personId: null }
const files = new Map<string, Uint8Array>()
const directory = {
  async getFileHandle(name: string, options?: { create?: boolean }) {
    if (!files.has(name) && !options?.create) throw Object.assign(new Error('missing'), { name: 'NotFoundError' })
    if (!files.has(name)) files.set(name, new Uint8Array())
    return {
      async createWritable() {
        return {
          async write(blob: Blob) { files.set(name, new Uint8Array(await blob.arrayBuffer())) },
          async close() {},
          async abort() {},
        }
      },
      async getFile() { const bytes = files.get(name)!; return new Blob([bytes.slice().buffer as ArrayBuffer]) },
    }
  },
  async removeEntry(name: string) {
    if (!files.delete(name)) throw Object.assign(new Error('missing'), { name: 'NotFoundError' })
  },
  async *entries() {
    for (const name of files.keys()) yield [name, { kind: 'file' }] as const
  },
}
const root = { async getDirectoryHandle() { return directory } }

afterEach(() => {
  files.clear()
  vi.restoreAllMocks()
  for (const id of ['abcdefghijkl', 'postcommit12']) db.getDb().delete(db.schema.media).where(eq(db.schema.media.id, id)).run()
  vi.unstubAllGlobals()
})

describe('browser demo user media staging', () => {
  it('refuses an existing per-media filename and preserves it while cleaning this attempt', async () => {
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => root } })
    const id = 'user_abcdefghijkl'
    files.set(`${id}.medium.webp`, Uint8Array.of(9, 8, 7))

    await expect(stageUserMedia(id, [
      { name: 'thumb.webp', bytes: Uint8Array.of(1), type: 'image/webp' },
      { name: 'medium.webp', bytes: Uint8Array.of(2), type: 'image/webp' },
    ])).rejects.toMatchObject({ status: 409 })

    expect([...files.keys()]).toEqual([`${id}.medium.webp`])
    expect([...files.get(`${id}.medium.webp`)!]).toEqual([9, 8, 7])
  })

  it('rejects a DB-only id collision before writing any user files', async () => {
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => root } })
    const id = 'user_abcdefghijkl'
    db.getDb().insert(db.schema.media).values({ id, kind: 'image', filename: `${id}.orig.png`, mime: 'image/png' }).run()
    const seedCheck = vi.spyOn(mediaPack, 'seedMediaIdExists').mockResolvedValue(false)

    await expect(assertDemoMediaIdAvailable(id)).rejects.toMatchObject({ status: 409 })
    expect(seedCheck).not.toHaveBeenCalled()
    expect(files.size).toBe(0)
  })

  it('rejects a seed-pack filename collision before writing any user files', async () => {
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => root } })
    const id = 'user_seedcollide1'
    vi.spyOn(mediaPack, 'seedMediaIdExists').mockResolvedValue(true)

    await expect(assertDemoMediaIdAvailable(id)).rejects.toMatchObject({ status: 409 })
    expect(files.size).toBe(0)
  })

  it('reports an unknown result when successful metadata commit is followed by a readback failure', async () => {
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => root } })
    const id = 'abcdefghijkl'
    files.set(`${id}.thumb.webp`, Uint8Array.of(1, 2, 3))
    const row = { id, kind: 'image', filename: `${id}.orig.png`, originalName: 'photo.png', mime: 'image/png', width: 2, height: 2, size: 12, caption: '', date: '', place: '', uploadedBy: 'demo', createdAt: 1 }
    vi.spyOn(mediaMetadata, 'commitMediaUploadMetadata').mockImplementation(() => {
      db.getDb().insert(db.schema.media).values(row as never).run()
    })
    vi.spyOn(mediaRead, 'getMedia').mockImplementation(() => { throw new Error('readback failed') })

    await expect(commitStagedPhoto(actor, row, 'person-id', [`${id}.thumb.webp`]))
      .rejects.toMatchObject({ status: 503, message: expect.stringContaining('Check the gallery before trying again.') })
    expect(files.has(`${id}.thumb.webp`)).toBe(true)
    expect(db.getDb().select({ id: db.schema.media.id }).from(db.schema.media).where(eq(db.schema.media.id, id)).all()).toEqual([{ id }])
  })

  it('returns the committed row when notification throws after SQLite commit, without creating a duplicate', async () => {
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => root } })
    const id = 'postcommit12'
    files.set(`${id}.thumb.webp`, Uint8Array.of(1, 2, 3))
    const row = { id, kind: 'image', filename: `${id}.orig.png`, originalName: 'photo.png', mime: 'image/png', width: 2, height: 2, size: 12, caption: '', date: '', place: '', uploadedBy: 'demo', createdAt: 1 }
    vi.spyOn(mediaMetadata, 'commitMediaUploadMetadata').mockImplementation(() => {
      db.getDb().insert(db.schema.media).values(row as never).run()
      throw new Error('notification failed after commit')
    })
    const visible = { ...row, tags: [] }
    vi.spyOn(mediaRead, 'getMedia').mockReturnValue(visible as never)

    await expect(commitStagedPhoto(actor, row, 'person-id', [`${id}.thumb.webp`])).resolves.toEqual(visible)
    expect(files.has(`${id}.thumb.webp`)).toBe(true)
    expect(db.getDb().select({ id: db.schema.media.id }).from(db.schema.media).where(eq(db.schema.media.id, id)).all()).toEqual([{ id }])
    expect(mediaRead.getMedia).toHaveBeenCalledTimes(1)
  })

  it('reports an unknown result when the committed row cannot be read back', async () => {
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => root } })
    const id = 'postcommit12'
    files.set(`${id}.thumb.webp`, Uint8Array.of(1, 2, 3))
    const row = { id, kind: 'image', filename: `${id}.orig.png`, originalName: 'photo.png', mime: 'image/png', width: 2, height: 2, size: 12, caption: '', date: '', place: '', uploadedBy: 'demo', createdAt: 1 }
    vi.spyOn(mediaMetadata, 'commitMediaUploadMetadata').mockImplementation(() => {
      db.getDb().insert(db.schema.media).values(row as never).run()
      throw new Error('notification failed after commit')
    })
    vi.spyOn(mediaRead, 'getMedia').mockImplementation(() => { throw new Error('readback failed') })

    await expect(commitStagedPhoto(actor, row, 'person-id', [`${id}.thumb.webp`]))
      .rejects.toMatchObject({ status: 503, message: expect.stringContaining('Check the gallery before trying again.') })
    expect(files.has(`${id}.thumb.webp`)).toBe(true)
    expect(db.getDb().select({ id: db.schema.media.id }).from(db.schema.media).where(eq(db.schema.media.id, id)).all()).toEqual([{ id }])
  })

  it('retains staged files when a failed commit cannot be checked in SQLite', async () => {
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => root } })
    const id = 'unknownstate12'
    files.set(`${id}.thumb.webp`, Uint8Array.of(1, 2, 3))
    const row = { id, kind: 'image', filename: `${id}.orig.png`, originalName: 'photo.png', mime: 'image/png', width: 2, height: 2, size: 12, caption: '', date: '', place: '', uploadedBy: 'demo', createdAt: 1 }
    vi.spyOn(mediaMetadata, 'commitMediaUploadMetadata').mockImplementation(() => { throw new Error('transaction failed') })
    vi.spyOn(db, 'getDb').mockImplementation(() => { throw new Error('database unavailable') })

    await expect(commitStagedPhoto(actor, row, 'person-id', [`${id}.thumb.webp`]))
      .rejects.toMatchObject({ status: 503, message: expect.stringContaining('Check the gallery before trying again.') })
    expect(files.has(`${id}.thumb.webp`)).toBe(true)
  })

  it('cleans only staged files when the metadata transaction fails', async () => {
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => root } })
    files.set('abcdefghijkl.thumb.webp', Uint8Array.of(1, 2, 3))
    files.set('unrelated.thumb.webp', Uint8Array.of(7, 8, 9))
    const row = { id: 'abcdefghijkl', kind: 'image', filename: 'abcdefghijkl.orig.png', originalName: 'photo.png', mime: 'image/png', width: 2, height: 2, size: 12, caption: '', date: '', place: '', uploadedBy: 'demo', createdAt: 1 }
    vi.spyOn(mediaMetadata, 'commitMediaUploadMetadata').mockImplementation(() => { throw new Error('transaction failed') })

    await expect(commitStagedPhoto(actor, row, 'person-id', ['abcdefghijkl.thumb.webp'])).rejects.toThrow('transaction failed')
    expect([...files.keys()]).toEqual(['unrelated.thumb.webp'])
  })
})
