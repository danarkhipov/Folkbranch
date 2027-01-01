import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { say } from './app-config'
import { checkFields } from './check-fields'
import { newId, mutate, requireAccess, type Actor } from './core'
import { getPersonRow } from './people-read'
import { getMedia, mediaRow } from './media-read'
import { getDb, schema } from '../db'

/** Shared authorization and target check used before staging and again at commit. */
export function validateMediaUploadTarget(actor: Actor, personId?: string | null) {
  requireAccess(actor, 'photo.edit')
  if (personId) getPersonRow(personId)
}

/** The metadata, optional person tag, and undo history always commit together. */
export function commitMediaUploadMetadata(actor: Actor, row: typeof schema.media.$inferInsert, personId?: string | null, summary = `Upload photo: ${row.originalName}`) {
  validateMediaUploadTarget(actor, personId)
  mutate(actor, { summary, personIds: personId ? [personId] : [] }, (c) => {
    c.insert('media', row as never)
    if (personId) c.insert('mediaTags', { id: newId(), mediaId: row.id!, personId })
  })
}

export function commitMediaUpload(actor: Actor, row: typeof schema.media.$inferInsert, personId?: string | null, summary = `Upload photo: ${row.originalName}`) {
  commitMediaUploadMetadata(actor, row, personId, summary)
  return getMedia(actor, row.id!)
}

export const photoFields = z.object({ caption: z.string().optional(), date: z.string().optional(), place: z.string().optional() })

export function updateMedia(actor: Actor, id: string, patch: z.infer<typeof photoFields>, seen?: unknown) {
  requireAccess(actor, 'photo.edit')
  const db = getDb()
  const r = mediaRow(id)
  checkFields(r, patch, seen)
  const tags = db.select({ id: schema.mediaTags.personId }).from(schema.mediaTags).where(eq(schema.mediaTags.mediaId, id)).all()
  const personIds = [...new Set(tags.flatMap(tag => tag.id ?? []))]
  mutate(actor, { summary: `${say('Photos_short')}: ${r.originalName}`, personIds, key: `media:${id}` }, c => c.update('media', id, patch))
}
