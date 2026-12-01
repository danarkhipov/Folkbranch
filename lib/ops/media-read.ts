import { desc, eq, inArray, ne } from 'drizzle-orm'
import { getDb, schema } from '../db'
import type { Media } from '../types'
import { type Actor, OpError, seesOnlyPublic } from './core'
import { hiddenPeople } from './people'

const isModel = (actor: Actor) => !!(actor.assistant || actor.tokenId)

/** Readers lose access to any photo that shows a relative hidden from them. */
export function canSeeMedia(actor: Actor, mediaId: string) {
  // A voice is reached through its story, which has its own rules, and never by a model.
  if ((seesOnlyPublic(actor) || isModel(actor)) && getDb().select({ kind: schema.media.kind }).from(schema.media).where(eq(schema.media.id, mediaId)).get()?.kind === 'audio') return false
  const hidden = hiddenPeople(actor)
  if (!hidden.size) return true
  const tags = getDb().select().from(schema.mediaTags).where(eq(schema.mediaTags.mediaId, mediaId)).all()
  return !tags.some((tag) => tag.personId && hidden.has(tag.personId)) && (!actor.guest?.only || tags.some((tag) => tag.personId))
}

export function withTags(rows: (typeof schema.media.$inferSelect)[], actor: Actor): Media[] {
  if (!rows.length) return []
  const tags = Map.groupBy(getDb().select().from(schema.mediaTags).where(inArray(schema.mediaTags.mediaId, rows.map((row) => row.id))).all(), (tag) => tag.mediaId)
  return rows.map((row) => ({
    id: row.id, kind: row.kind as Media['kind'], originalName: row.originalName, mime: row.mime, width: row.width, height: row.height,
    caption: row.caption, date: row.date, place: row.place, createdAt: row.createdAt,
    // A caption can name a living person, and a reader has no way to be told apart from one.
    tags: (tags.get(row.id) ?? []).map((tag) => (!seesOnlyPublic(actor) ? tag : { ...tag, label: tag.label && '' })),
  }))
}

export function visible(actor: Actor, list: Media[]) {
  const hidden = hiddenPeople(actor)
  // A link to one branch shows photos of that branch, not the untagged rest of the archive.
  return hidden.size ? list.filter((media) => !media.tags.some((tag) => tag.personId && hidden.has(tag.personId)) && (!actor.guest?.only || media.tags.some((tag) => tag.personId))) : list
}

export function listPersonMedia(actor: Actor, personId: string): Media[] {
  const db = getDb()
  const ids = db.select({ id: schema.mediaTags.mediaId }).from(schema.mediaTags).where(eq(schema.mediaTags.personId, personId)).all().map((row) => row.id)
  if (!ids.length) return []
  return visible(actor, withTags(db.select().from(schema.media).where(inArray(schema.media.id, ids)).all(), actor))
}

function row(id: string) {
  const media = getDb().select().from(schema.media).where(eq(schema.media.id, id)).get()
  if (!media) throw new OpError(404, 'not found')
  return media
}

export function getMedia(actor: Actor, id: string): Media {
  if (!canSeeMedia(actor, id)) throw new OpError(404, 'not found')
  return withTags([row(id)], actor)[0]
}

export function listAllMedia(actor: Actor, limit = 200): Media[] {
  const db = getDb()
  return visible(actor, withTags(db.select().from(schema.media).where(ne(schema.media.kind, 'audio')).orderBy(desc(schema.media.createdAt)).limit(limit).all(), actor))
}
