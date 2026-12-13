import { newId, mutate, requireRole, type Actor } from './core'
import { getPersonRow } from './people'
import { getMedia } from './media-read'
import { schema } from '../db'

/** Shared authorization and target check used before staging and again at commit. */
export function validateMediaUploadTarget(actor: Actor, personId?: string | null) {
  requireRole(actor, 'editor')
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
