import { commitMediaUploadMetadata, validateMediaUploadTarget } from '../ops/media-metadata'
import { getMedia } from '../ops/media-read'
import { eq, sql } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { DEMO_PHOTO_MAX_PIXELS, DEMO_PHOTO_MAX_RESERVATION, DEMO_PHOTO_STORAGE_BYTES, checkDemoPhotoBytes, inspectPhotoHeader } from '../ops/photo-upload-contract'
import { OpError } from '../op-error'
import { newId, type Actor } from '../ops/core'
import { seedMediaIdExists } from './media-pack'
import { discardUserMedia, stageUserMedia, userMediaAvailableBytes, userMediaIdExists, userMediaUsedBytes } from './user-media'

async function webp(bitmap: ImageBitmap, maximum: number, quality: number) {
  const factor = Math.min(1, maximum / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * factor))
  const height = Math.max(1, Math.round(bitmap.height * factor))
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { alpha: true })
  if (!context) throw new OpError(400, 'This photo could not be processed in the browser.')
  context.drawImage(bitmap, 0, 0, width, height)
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality })
  if (blob.type !== 'image/webp' || !blob.size) throw new OpError(400, 'This browser could not create a local photo preview.')
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height }
}

function safeOriginalName(name: string) {
  const clean = name.split(/[\\/]/).pop()?.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 255)
  return clean || 'photo'
}

export async function commitStagedPhoto(actor: Actor, row: Parameters<typeof commitMediaUploadMetadata>[1], personId: string, staged: string[]) {
  try { commitMediaUploadMetadata(actor, row, personId) }
  catch (error) {
    // mutate() announces after SQLite commits; an exception there does not
    // prove rollback. Only discard when no row or history/proposal reference exists.
    let rowExists = false
    let referenced = true
    try {
      const db = getDb()
      rowExists = !!db.select({ id: schema.media.id }).from(schema.media).where(eq(schema.media.id, row.id!)).get()
      referenced = rowExists
        || !!db.select({ id: schema.history.id }).from(schema.history).where(sql`instr(${schema.history.changes}, ${row.id!}) > 0`).limit(1).get()
        || !!db.select({ id: schema.proposals.id }).from(schema.proposals).where(sql`instr(${schema.proposals.ops}, ${row.id!}) > 0`).limit(1).get()
    } catch { /* Preserve files and report an unknown outcome when DB state cannot be read. */ }
    if (rowExists) {
      try { return await getMedia(actor, row.id!) }
      catch {
        throw new OpError(503, 'A photo may have been saved, but confirmation failed. Check the gallery before trying again.')
      }
    }
    if (!referenced) await discardUserMedia(staged)
    else throw new OpError(503, 'A photo may have been saved, but its result could not be confirmed. Check the gallery before trying again.')
    throw error
  }
  // Readback happens after the commit boundary. If it ever fails, retain the
  // files because metadata may already be durable and undo must still work.
  try { return await getMedia(actor, row.id!) }
  catch {
    throw new OpError(503, 'A photo may have been saved, but confirmation failed. Check the gallery before trying again.')
  }
}

export async function assertDemoMediaIdAvailable(id: string) {
  if (!/^user_[A-Za-z0-9_-]{12}$/.test(id)) throw new OpError(400, 'Invalid local photo id.')
  const db = getDb()
  const occupied = !!db.select({ id: schema.media.id }).from(schema.media).where(eq(schema.media.id, id)).get()
    || !!db.select({ id: schema.mediaTags.id }).from(schema.mediaTags).where(eq(schema.mediaTags.mediaId, id)).limit(1).get()
    || !!db.select({ id: schema.history.id }).from(schema.history).where(sql`instr(${schema.history.changes}, ${id}) > 0`).limit(1).get()
    || !!db.select({ id: schema.proposals.id }).from(schema.proposals).where(sql`instr(${schema.proposals.ops}, ${id}) > 0`).limit(1).get()
    || await seedMediaIdExists(id)
    || await userMediaIdExists(id)
  if (occupied) throw new OpError(409, 'A local photo id already exists.')
}

/** Decode and stage a bounded local raster photo, then commit its shared metadata/history. */
export async function uploadDemoPhoto(actor: Actor, file: File, personId: string) {
  if (!(file instanceof File)) throw new OpError(400, 'Choose a photo file.')
  checkDemoPhotoBytes(file.size)
  validateMediaUploadTarget(actor, personId)
  const used = await userMediaUsedBytes()
  if (used + DEMO_PHOTO_MAX_RESERVATION > DEMO_PHOTO_STORAGE_BYTES) throw new OpError(413, 'The browser demo photo storage is full.')
  await userMediaAvailableBytes(DEMO_PHOTO_MAX_RESERVATION)

  const input = new Uint8Array(await file.arrayBuffer())
  if (input.byteLength !== file.size) throw new OpError(400, 'The selected photo could not be read completely.')
  const header = inspectPhotoHeader(input)
  if (!header) throw new OpError(400, 'Choose a valid JPEG, PNG, or WebP photo.')

  let bitmap: ImageBitmap
  try { bitmap = await createImageBitmap(new Blob([input], { type: header.mime })) }
  catch { throw new OpError(400, 'The selected file is not a decodable JPEG, PNG, or WebP photo.') }
  let medium: Awaited<ReturnType<typeof webp>>
  let thumb: Awaited<ReturnType<typeof webp>>
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > DEMO_PHOTO_MAX_PIXELS) throw new OpError(413, 'This photo has too many pixels for the browser demo.')
    medium = await webp(bitmap, 1600, 0.82)
    thumb = await webp(bitmap, 360, 0.76)
  } finally { bitmap.close() }

  const actual = input.byteLength + medium.bytes.byteLength + thumb.bytes.byteLength
  if (actual > DEMO_PHOTO_MAX_RESERVATION || used + actual > DEMO_PHOTO_STORAGE_BYTES) throw new OpError(413, 'The browser demo photo storage is full.')

  const id = `user_${newId()}`
  await assertDemoMediaIdAvailable(id)
  const files = [
    { name: `orig.${header.extension}`, bytes: input, type: header.mime },
    { name: 'medium.webp', bytes: medium.bytes, type: 'image/webp' },
    { name: 'thumb.webp', bytes: thumb.bytes, type: 'image/webp' },
  ]
  const staged = await stageUserMedia(id, files)
  return commitStagedPhoto(actor, {
      id, kind: 'image', filename: `${id}.orig.${header.extension}`, originalName: safeOriginalName(file.name),
      mime: header.mime, width: medium.width, height: medium.height, size: input.byteLength,
      caption: '', date: '', place: '', uploadedBy: actor.userId, createdAt: Date.now(),
    }, personId, staged)
}
