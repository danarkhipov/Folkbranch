import fs from 'node:fs/promises'
import http from 'node:http'
import https from 'node:https'
import path from 'node:path'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import sharp from 'sharp'
import { eq, sql } from 'drizzle-orm'
import { AVATAR_SIZES, type AvatarSize } from '../avatar-sizes'
import { PAST } from '../avatar-tone'
import { getDb, schema } from '../db'
import { listMediaFiles, mediaFile, removeMediaFiles, writeAtomic } from '../storage'
import type { Box } from '../types'
import { Actor, Changes, mutate, newId, OpError, requireRole, seesOnlyPublic } from './core'
import { getPersonRow } from './people'
import { say, tell } from './settings'
import { checkDemoUpload, refuseInDemo } from '../demo-mode'
import { canSeeMedia } from './media-read'
import { commitMediaUpload } from './media-metadata'

export { canSeeMedia, getMedia, listAllMedia, listPersonMedia, searchableMedia } from './media-read'

const MAX_SIZE = 40 * 1024 * 1024
/** About three hours of speech as a browser records it. */
export const MAX_AUDIO = 50 * 1024 * 1024
/** Voices are the one thing that can fill a small volume unnoticed. */
export const audioLimit = () => Number(process.env.MAX_AUDIO_MB || 5000) * 1024 * 1024
const SIZES = { thumb: 360, medium: 1600 } as const
export type MediaSize = keyof typeof SIZES | 'orig'

function row(id: string) {
  const r = getDb().select().from(schema.media).where(eq(schema.media.id, id)).get()
  if (!r) throw new OpError(404, 'not found')
  return r
}

// A big photo takes hundreds of megabytes to decode, so a batch on a small server waits its turn.
sharp.cache(false)
sharp.concurrency(1)
let decoding: Promise<unknown>[] = []
async function inTurn<T>(job: () => Promise<T>): Promise<T> {
  while (decoding.length >= 1) await Promise.race(decoding).catch(() => {})
  const run = job()
  const done = run.finally(() => { decoding = decoding.filter((d) => d !== done) })
  decoding.push(done)
  return run
}

/** The copies the app shows. Null when this server cannot decode the picture, such as some HEIC files. */
async function makeCopies(id: string, buf: Buffer) {
  try {
    const rotated = sharp(buf, { failOn: 'none' }).rotate()
    const info = await rotated.clone().webp({ quality: 82 }).resize({ width: SIZES.medium, height: SIZES.medium, fit: 'inside', withoutEnlargement: true }).toFile(mediaFile(`${id}.medium.webp`))
    await rotated.clone().webp({ quality: 76 }).resize({ width: SIZES.thumb, height: SIZES.thumb, fit: 'inside', withoutEnlargement: true }).toFile(mediaFile(`${id}.thumb.webp`))
    return info
  } catch {
    await discardUpload(id)
    return null
  }
}

/** Stores the bytes and returns a row; the caller records it in a mutation. Whatever cannot be shown is still kept, as a download. */
export async function storeUpload(buf: Buffer, originalName: string, uploadedBy: string) {
  if (buf.length > MAX_SIZE) throw new OpError(413, 'file too large')
  if (!buf.length) throw new OpError(400, 'the file is empty')
  const id = newId()
  const meta = await sharp(buf, { failOn: 'none' }).metadata().catch(() => null)
  // Only raster photos become images. SVG is served as a download, since it can carry scripts.
  const raster = !!meta?.format && ['jpeg', 'png', 'webp', 'gif', 'heif', 'tiff', 'avif'].includes(meta.format)
  checkDemoUpload(buf.length, raster)
  const copies = raster ? await inTurn(() => makeCopies(id, buf)) : null
  const ext = path.extname(originalName).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 8)
  const filename = copies ? `${id}.orig${ext || '.' + meta!.format}` : `${id}.file${ext}`
  try {
    await writeAtomic(mediaFile(filename), buf)
  } catch (e) {
    await discardUpload(id)
    throw e
  }
  return {
    id, kind: copies ? 'image' : 'file', filename, originalName, mime: copies ? `image/${meta!.format}` : 'application/octet-stream',
    width: copies?.width ?? 0, height: copies?.height ?? 0, size: buf.length, uploadedBy, createdAt: Date.now(),
  }
}

/** What a sound file says it is, from its first bytes: a browser's recording, a phone's, or an old tape turned into a file. */
function soundType(b: Buffer): { mime: string; ext: string } | null {
  const ascii = (from: number, to: number) => b.subarray(from, to).toString('latin1')
  if (b.length < 12) return null
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { mime: 'audio/webm', ext: '.webm' }
  if (ascii(0, 4) === 'OggS') return { mime: 'audio/ogg', ext: '.ogg' }
  if (ascii(4, 8) === 'ftyp') return { mime: 'audio/mp4', ext: '.m4a' }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return { mime: 'audio/wav', ext: '.wav' }
  if (ascii(0, 4) === 'fLaC') return { mime: 'audio/flac', ext: '.flac' }
  if (ascii(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return { mime: 'audio/mpeg', ext: '.mp3' }
  return null
}

export function audioUsed() {
  return getDb().select({ n: sql<number>`coalesce(sum(${schema.media.size}), 0)` }).from(schema.media).where(eq(schema.media.kind, 'audio')).get()!.n
}

/** Kept exactly as recorded. Nothing here plays it or converts it. */
export async function storeAudio(buf: Buffer, originalName: string, uploadedBy: string) {
  if (buf.length > MAX_AUDIO) throw new OpError(413, tell('The recording is too large: up to 50 MB'))
  const type = soundType(buf)
  if (!type) throw new OpError(400, tell('This file does not look like a sound recording'))
  checkDemoUpload(buf.length, true)
  if (audioUsed() + buf.length > audioLimit()) throw new OpError(507, tell('The room for voice recordings has run out'))
  const id = newId()
  const filename = `${id}.voice${type.ext}`
  await writeAtomic(mediaFile(filename), buf)
  return { id, kind: 'audio', filename, originalName, mime: type.mime, width: 0, height: 0, size: buf.length, uploadedBy, createdAt: Date.now() }
}

export type StoredUpload = Awaited<ReturnType<typeof storeUpload>>

export function commitUpload(actor: Actor, row: StoredUpload, personId?: string | null) {
  return commitMediaUpload(actor, row, personId, `${say('Upload photo')}: ${row.originalName}`)
}

export async function uploadMedia(actor: Actor, buf: Buffer, name: string, personId?: string | null) {
  requireRole(actor, 'editor')
  return commitUpload(actor, await storeUpload(buf, name, actor.userId), personId)
}

const OLD_ENOUGH = 60 * 60 * 1000

/**
 * A crash during an upload leaves files no row points at. They are removed on start, unless history
 * or a draft can still bring the photo back: deleting a photo keeps its files for undo.
 */
export async function sweepOrphanFiles(now = Date.now()) {
  const db = getDb()
  const known = new Set(db.select({ id: schema.media.id }).from(schema.media).all().map((r) => r.id))
  const mentioned = (id: string) => {
    const like = (t: typeof schema.history.changes | typeof schema.proposals.ops) => sql`instr(${t}, ${id}) > 0`
    return !!db.select({ id: schema.history.id }).from(schema.history).where(like(schema.history.changes)).limit(1).get()
      || !!db.select({ id: schema.proposals.id }).from(schema.proposals).where(like(schema.proposals.ops)).limit(1).get()
  }
  const orphans = new Map<string, string[]>()
  for (const f of await listMediaFiles()) {
    const id = f.slice(0, f.indexOf('.'))
    if (id && !known.has(id)) orphans.set(id, [...(orphans.get(id) ?? []), f])
  }
  let removed = 0
  for (const [id, files] of orphans) {
    const stats = await Promise.all(files.map((f) => fs.stat(mediaFile(f))))
    if (stats.some((s) => now - s.mtimeMs < OLD_ENOUGH) || mentioned(id)) continue
    await Promise.all(files.map((f) => fs.unlink(mediaFile(f))))
    removed += files.length
  }
  return removed
}

/** Removes the files of an upload that was never accepted. */
export const discardUpload = removeMediaFiles

/** Fetches a photo for an upload-by-link, refusing addresses inside our own network. */
export async function fetchRemote(url: string): Promise<{ buf: Buffer; name: string }> {
  refuseInDemo()
  const u = new URL(url)
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new OpError(400, 'only http and https links')
  const literal = u.hostname.replace(/^\[|\]$/g, '')
  if (isIP(literal) && isPrivateAddress(literal)) throw new OpError(400, 'address not allowed')
  const buf = await new Promise<Buffer>((resolve, reject) => {
    const failed = (e: unknown) => reject(e instanceof OpError ? e : new OpError(400, 'could not download'))
    // The check runs at the moment of connecting, so a name cannot answer differently the second time.
    const checked = ((host: string, opts: object, done: (e: Error | null, a?: unknown, f?: number) => void) => lookup(host, { all: true }).then((all) => {
      if (!all.length || all.some((h) => isPrivateAddress(h.address))) return done(new OpError(400, 'address not allowed'))
      ;(opts as { all?: boolean }).all ? done(null, all) : done(null, all[0].address, all[0].family)
    }, () => done(new OpError(400, 'host not found')))) as never
    const req = (u.protocol === 'https:' ? https : http).get(u, { lookup: checked, timeout: 20_000 }, (res) => {
      // Redirects could lead to an internal address, so they are not followed.
      if (res.statusCode !== 200) { res.destroy(); return reject(new OpError(400, `download failed: ${res.statusCode}`)) }
      const parts: Buffer[] = []
      let size = 0
      res.on('data', (c: Buffer) => { size += c.length; if (size > MAX_SIZE) { res.destroy(); reject(new OpError(413, 'file too large')) } else parts.push(c) })
      res.on('end', () => resolve(Buffer.concat(parts)))
      res.on('error', failed)
    })
    req.on('timeout', () => req.destroy(new OpError(400, 'could not download')))
    req.on('error', failed)
  })
  return { buf, name: decodeURIComponent(path.basename(u.pathname)) || 'photo' }
}

export function isPrivateAddress(ip: string) {
  const mapped = ip.toLowerCase().startsWith('::ffff:') ? ip.slice(7) : ip
  // ::ffff:7f00:1 is 127.0.0.1 written in hex.
  const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(mapped)
  const v4 = hex ? [parseInt(hex[1], 16) >> 8, parseInt(hex[1], 16) & 255, parseInt(hex[2], 16) >> 8, parseInt(hex[2], 16) & 255].join('.') : mapped
  if (isIP(v4) === 4) {
    const [a, b] = v4.split('.').map(Number)
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224
  }
  const low = ip.toLowerCase()
  return low === '::' || low === '::1' || low.startsWith('fc') || low.startsWith('fd') || /^fe[89ab]/.test(low) || low.startsWith('ff')
}

/**
 * Which bytes this person would get, as a short tag, after the same permission check as the file itself. A cached copy
 * is confirmed only for the variant it holds: an editor's original keeps the camera's record, a reader's does not.
 */
export function prepareMediaFile(actor: Actor, id: string, size: MediaSize) {
  if (!canSeeMedia(actor, id)) throw new OpError(404, 'not found')
  const r = row(id)
  const variant = r.kind === 'image' && size === 'orig' && seesOnlyPublic(actor) ? 'public' : 'full'
  return { variant, read: () => readFileVariant(r, size, variant === 'public') }
}

export async function readMediaFile(actor: Actor, id: string, size: MediaSize) {
  return prepareMediaFile(actor, id, size).read()
}

async function readFileVariant(r: typeof schema.media.$inferSelect, size: MediaSize, stripMetadata: boolean) {
  const file = r.kind === 'image' && size !== 'orig' ? `${r.id}.${size}.webp` : r.filename
  return {
    // The camera's record of where a picture was taken stays with those who may edit the archive.
    data: await fs.readFile(mediaFile(file)).then((b) => (stripMetadata ? sharp(b, { failOn: 'none' }).rotate().jpeg({ quality: 92 }).toBuffer() : b)).catch(() => { throw new OpError(404, 'the file is missing') }),
    mime: stripMetadata ? 'image/jpeg' : file.endsWith('.webp') ? 'image/webp' : r.mime,
    name: r.originalName,
    download: r.kind !== 'image',
  }
}

/** A stored crop, or the whole picture when it makes no sense. */
function cropBox(crop: string | null): Box {
  try {
    const c = JSON.parse(crop ?? '')
    if ([c.x, c.y, c.w, c.h].every(Number.isFinite) && c.x >= 0 && c.x < 1 && c.y >= 0 && c.y < 1 && c.w > 0 && c.h > 0) return c
  } catch {}
  return { x: 0, y: 0, w: 1, h: 1 }
}

/** The one size there was before the pyramid: lists, cards and old addresses still ask for it. */
const AVATAR = 192
export type AvatarFormat = 'webp' | 'jpeg'
/** Cuts under way, so that ten people asking for one face at once make it once. */
const cutting = new Map<string, Promise<Map<number, Buffer>>>()

/**
 * Cuts a portrait out of the medium copy and keeps it on disk, beside the photo. The big copy is the costly part to decode,
 * so all the sizes of the pyramid (lib/avatar-sizes.ts) are cut in one go, one photo at a time on the whole server. A photo
 * smaller than a size is not blown up: that size then holds as much as there is.
 */
async function cutAvatar(mediaId: string, c: Box, sizes: readonly number[], past: boolean, name: (size: number) => string) {
  const src = mediaFile(`${mediaId}.medium.webp`)
  const m = await sharp(src).metadata().catch(() => { throw new OpError(404, 'the file is missing') })
  const W = m.width!, H = m.height!
  const left = Math.min(W - 1, Math.round(c.x * W)), top = Math.min(H - 1, Math.round(c.y * H))
  const width = Math.max(1, Math.min(W - left, Math.round(c.w * W))), height = Math.max(1, Math.min(H - top, Math.round(c.h * H)))
  const most = Math.max(...sizes)
  const side = sizes.length === 1 ? most : Math.min(most, Math.max(width, height))
  // One colour space and no transparency, so what is cut from it is the same for every kind of photo.
  let cut = sharp(src).extract({ left, top, width, height }).resize(side, side, { fit: 'cover' }).toColourspace('srgb')
  if (past) cut = cut.removeAlpha().recomb(PAST)
  const { data, info } = await cut.raw().toBuffer({ resolveWithObject: true })
  const out = new Map<number, Buffer>()
  for (const size of sizes) {
    const px = Math.min(size, side)
    const face = sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
    // The chart draws its faces small and many at once: 128 at quality 70 is 1.8 KB against 2.6 at 82, with nothing to see at that
    // size (prototypes/portrait-frames/REPORT.md); the larger ones are for a face looked at.
    const buf = await (px < side ? face.resize(px, px) : face).webp({ quality: size < 128 ? 76 : size === 128 ? 70 : 82 }).toBuffer()
    await writeAtomic(mediaFile(name(size)), buf)
    out.set(size, buf)
  }
  return out
}

/**
 * A square portrait, cached on disk. `size` is one of AVATAR_SIZES (the chart asks by its zoom), or nothing for the usual one.
 * WebP, or JPEG for a browser that does not read it. File names are made of the photo's id, the numbers of the crop and a size
 * from the list: nothing of the request itself. `past`: in the colours of those who have died (lib/avatar-tone.ts).
 */
export async function readAvatar(mediaId: string, crop: string | null, size?: AvatarSize, format: AvatarFormat = 'webp', past = false): Promise<Buffer> {
  const c = cropBox(crop)
  const key = [c.x, c.y, c.w, c.h].map((n) => Math.round(n * 1000)).join('_')
  const base = `${mediaId}.avatar.${key}${past ? '.past' : ''}`
  // `.q70`: the 128 is cut lighter since (cutAvatar); an older copy of it is cut again once.
  const name = (s: number) => (s === AVATAR ? `${base}.webp` : s === 128 ? `${base}.128.q70.webp` : `${base}.${s}.webp`)
  const want = size ?? AVATAR
  if (format === 'jpeg') {
    const file = mediaFile(`${base}.${want}.jpg`)
    const hit = await fs.readFile(file).catch(() => null)
    if (hit) return hit
    const out = await sharp(await readAvatar(mediaId, crop, size, 'webp', past)).flatten({ background: '#e7dfcd' }).jpeg({ quality: 82 }).toBuffer()
    await writeAtomic(file, out)
    return out
  }
  const hit = await fs.readFile(mediaFile(name(want))).catch(() => null)
  if (hit) return hit
  const job = size ? base : `${base}.${AVATAR}`
  let cut = cutting.get(job)
  if (!cut) {
    cut = inTurn(() => cutAvatar(mediaId, c, size ? AVATAR_SIZES : [AVATAR], past, name)).finally(() => cutting.delete(job))
    cutting.set(job, cut)
  }
  return (await cut).get(want)!
}

export function updateMedia(actor: Actor, id: string, patch: { caption?: string; date?: string; place?: string }) {
  requireRole(actor, 'editor')
  const r = row(id)
  mutate(actor, { summary: `${say('Caption')}: ${r.originalName}`, key: `media:${id}` }, (c) => c.update('media', id, patch))
}

export function deleteMedia(actor: Actor, id: string) {
  requireRole(actor, 'editor')
  const db = getDb()
  const r = row(id)
  if (r.kind === 'audio') throw new OpError(400, 'a voice is removed with its story')
  // A biography that still shows this photo would be left with a broken picture.
  const shown = db.select({ id: schema.pages.id }).from(schema.pages).where(sql`instr(${schema.pages.content}, ${`/media/${id}/`}) > 0`).limit(1).get()
  if (shown) throw new OpError(409, tell('This photo is used on a page. Remove it from there first'))
  // Files stay on disk so the deletion can be rolled back.
  const tags = db.select().from(schema.mediaTags).where(eq(schema.mediaTags.mediaId, id)).all()
  mutate(actor, { summary: `${say('Delete')}: ${r.originalName}`, personIds: tags.flatMap((t) => t.personId ?? []) }, (c: Changes) => {
    tags.forEach((t) => c.remove('mediaTags', t.id))
    db.select().from(schema.persons).where(eq(schema.persons.avatarMediaId, id)).all().forEach((p) => c.update('persons', p.id, { avatarMediaId: null, avatarCrop: null }))
    c.remove('media', id)
  })
}

/** Marks someone on a photo: a person with a card, or anyone else by a caption alone. */
export function addTag(actor: Actor, mediaId: string, who: { personId?: string | null; label?: string | null }, box: Box | null) {
  requireRole(actor, 'editor')
  const r = row(mediaId)
  const personId = who.personId || null
  const label = who.label?.trim() || null
  if (!personId && !label) throw new OpError(400, 'who is on the photo?')
  // A typo or a stale id would leave a mark that names nobody.
  if (personId) getPersonRow(personId)
  const db = getDb()
  return mutate(actor, { summary: `${say('Photos_short')}: ${r.originalName}`, personIds: personId ? [personId] : [] }, (c) => {
    // Replace the frameless tag from upload rather than listing the person twice.
    const loose = personId ? db.select().from(schema.mediaTags).where(eq(schema.mediaTags.mediaId, mediaId)).all().find((t) => t.personId === personId && t.x === null) : undefined
    if (loose && box) return c.update('mediaTags', loose.id, { ...box })
    return c.insert('mediaTags', { id: newId(), mediaId, personId, label: personId ? null : label, ...(box ?? {}) })
  })
}

export function removeTag(actor: Actor, id: string) {
  requireRole(actor, 'editor')
  const t = getDb().select().from(schema.mediaTags).where(eq(schema.mediaTags.id, id)).get()
  if (!t) throw new OpError(404, 'not found')
  mutate(actor, { summary: `${say('Delete')}: ${say('Photos_short')}`, personIds: t.personId ? [t.personId] : [] }, (c) => c.remove('mediaTags', id))
}
