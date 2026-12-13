import { desc, eq, inArray, ne, sql } from 'drizzle-orm'
import { getDb, schema } from '../db'
import type { Media } from '../types'
import { type Actor, OpError, seesOnlyPublic } from './core'
import { hiddenPeople, hiddenFor } from './people'

function row(id: string) {
  const r = getDb().select().from(schema.media).where(eq(schema.media.id, id)).get()
  if (!r) throw new OpError(404, 'not found')
  return r
}

const isModel = (a: Actor) => !!(a.assistant || a.tokenId)

/** Readers lose access to any photo that shows a relative hidden from them. */
export function canSeeMedia(actor: Actor, mediaId: string) {
  // A voice is reached through its story, which has its own rules, and never by a model.
  if ((seesOnlyPublic(actor) || isModel(actor)) && getDb().select({ kind: schema.media.kind }).from(schema.media).where(eq(schema.media.id, mediaId)).get()?.kind === 'audio') return false
  if (!seesOnlyPublic(actor) && !actor.guest?.only) return true
  // Check only the people in this picture. The media index avoids masking a whole tree per thumbnail.
  const { mediaTags, persons } = schema
  const tags = getDb().select({ id: persons.id, living: persons.living, keepPrivate: persons.keepPrivate })
    .from(mediaTags).innerJoin(persons, eq(persons.id, mediaTags.personId)).where(eq(mediaTags.mediaId, mediaId)).all()
  return (!actor.guest?.only || tags.length > 0) && !tags.some((p) => hiddenFor(actor, p))
}

export function withTags(rows: (typeof schema.media.$inferSelect)[], actor: Actor): Media[] {
  if (!rows.length) return []
  // A JSON array binds one parameter even when the gallery exceeds SQLite's variable limit.
  const ids = rows.map((r) => r.id)
  const tags = Map.groupBy(getDb().select().from(schema.mediaTags).where(
    inArray(schema.mediaTags.mediaId, ids.length > 500 ? sql`(select value from json_each(${JSON.stringify(ids)}))` : ids),
  ).all(), (t) => t.mediaId)
  return rows.map((r) => ({
    id: r.id, kind: r.kind as Media['kind'], originalName: r.originalName, mime: r.mime, width: r.width, height: r.height,
    caption: r.caption, date: r.date, place: r.place, createdAt: r.createdAt,
    // A caption can name a living person, and a reader has no way to be told apart from one.
    tags: (tags.get(r.id) ?? []).map((t) => (!seesOnlyPublic(actor) ? t : { ...t, label: t.label && '' })),
  }))
}

export function visible(actor: Actor, list: Media[]) {
  const hidden = hiddenPeople(actor)
  // A link to one branch shows photos of that branch, not the untagged rest of the archive.
  return hidden.size || actor.guest?.only ? list.filter((m) => !m.tags.some((t) => t.personId && hidden.has(t.personId)) && (!actor.guest?.only || m.tags.some((t) => t.personId))) : list
}

export function listPersonMedia(actor: Actor, personId: string): Media[] {
  const db = getDb()
  const ids = db.select({ id: schema.mediaTags.mediaId }).from(schema.mediaTags).where(eq(schema.mediaTags.personId, personId))
  return visible(actor, withTags(db.select().from(schema.media).where(inArray(schema.media.id, ids)).all(), actor))
}

export function getMedia(actor: Actor, id: string): Media {
  if (!canSeeMedia(actor, id)) throw new OpError(404, 'not found')
  return withTags([row(id)], actor)[0]
}

export function listAllMedia(actor: Actor, limit = 200): Media[] {
  return visible(actor, withTags(getDb().select().from(schema.media).where(ne(schema.media.kind, 'audio')).orderBy(desc(schema.media.createdAt)).limit(limit).all(), actor))
}

/** Only searchable fields. Stream one photo at a time, including every tag for the privacy check. */
export function* searchableMedia(actor: Actor) {
  const hidden = hiddenPeople(actor)
  const rows = getDb().$client.prepare(`
    select m.id, m.original_name as originalName, m.caption, m.date, m.place,
      (select json_group_array(t.person_id) from media_tags t where t.media_id = m.id) as tags
    from media m where m.kind <> 'audio' order by m.created_at desc
  `).iterate() as Iterable<{ id: string; originalName: string; caption: string; date: string; place: string; tags: string }>
  for (const { tags, ...photo } of rows) {
    const personIds: (string | null)[] = JSON.parse(tags)
    if (actor.guest?.only && !personIds.some(Boolean)) continue
    if (!personIds.some((id) => id && hidden.has(id))) yield { ...photo, personIds }
  }
}
