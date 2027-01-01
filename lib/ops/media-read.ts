import { desc, eq, inArray, ne, sql } from 'drizzle-orm'
import { getDb, schema } from '../db'
import type { Graph, Media, Person } from '../types'
import { type Actor, isAgent, OpError, seesOnlyPublic } from './core'
import { getGraph, hiddenPeople, hiddenFor } from './people'

export function mediaRow(id: string) {
  const r = getDb().select().from(schema.media).where(eq(schema.media.id, id)).get()
  if (!r) throw new OpError(404, 'not found')
  return r
}


const everyone: Actor = { userId: '', name: '', role: 'owner', personId: null }
const known = new WeakMap<Graph, Map<string, Person[]>>()
/** Whose cards show each photo as their portrait. That says who is on it as surely as a mark does, so the photo follows the card. Worked out once per state of the family. */
function portraits(): Map<string, Person[]> {
  const g = getGraph(everyone)
  let map = known.get(g)
  if (!map) known.set(g, map = Map.groupBy(g.persons.filter((p) => p.avatarMediaId), (p) => p.avatarMediaId!))
  return map
}

/** Readers lose access to any photo that shows a relative hidden from them. One nobody is marked on, and on no card, is shown to all: that is deliberate. */
export function canSeeMedia(actor: Actor, mediaId: string) {
  // A voice is reached through its story, which has its own rules, and never by a model.
  if ((seesOnlyPublic(actor) || isAgent(actor)) && getDb().select({ kind: schema.media.kind }).from(schema.media).where(eq(schema.media.id, mediaId)).get()?.kind === 'audio') return false
  if (!seesOnlyPublic(actor) && !actor.guest?.only) return true
  // Check only the people in this picture. The media index avoids masking a whole tree per thumbnail.
  const { mediaTags, persons } = schema
  const tags = [...getDb().select({ id: persons.id, living: persons.living, keepPrivate: persons.keepPrivate })
    .from(mediaTags).innerJoin(persons, eq(persons.id, mediaTags.personId)).where(eq(mediaTags.mediaId, mediaId)).all(), ...(portraits().get(mediaId) ?? [])]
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

/** The rule of canSeeMedia for a list already read, with its marks: nobody hidden on it, and for a link to one branch someone of that branch. */
function whatShows(actor: Actor, hidden: Set<string>) {
  const cards = portraits()
  return (mediaId: string, marked: (string | null)[]) => {
    const who = [...marked, ...(cards.get(mediaId) ?? []).map((p) => p.id)].filter((id) => id !== null)
    return !who.some((id) => hidden.has(id)) && (!actor.guest?.only || who.length > 0)
  }
}

export function visible(actor: Actor, list: Media[]) {
  const hidden = hiddenPeople(actor)
  // A link to one branch shows photos of that branch, not the untagged rest of the archive.
  if (!hidden.size && !actor.guest?.only) return list
  const shows = whatShows(actor, hidden)
  return list.filter((m) => shows(m.id, m.tags.map((t) => t.personId)))
}

export function listPersonMedia(actor: Actor, personId: string): Media[] {
  const db = getDb()
  const ids = db.select({ id: schema.mediaTags.mediaId }).from(schema.mediaTags).where(eq(schema.mediaTags.personId, personId))
  return visible(actor, withTags(db.select().from(schema.media).where(inArray(schema.media.id, ids)).all(), actor))
}

export function getMedia(actor: Actor, id: string): Media {
  if (!canSeeMedia(actor, id)) throw new OpError(404, 'not found')
  return withTags([mediaRow(id)], actor)[0]
}

export function listAllMedia(actor: Actor, limit = 200): Media[] {
  return visible(actor, withTags(getDb().select().from(schema.media).where(ne(schema.media.kind, 'audio')).orderBy(desc(schema.media.createdAt)).limit(limit).all(), actor))
}

/** Only searchable fields. Stream one photo at a time, including every tag for the privacy check. */
export function* searchableMedia(actor: Actor) {
  // Before the rows: the database answers one question at a time while it is being read through.
  const shows = whatShows(actor, hiddenPeople(actor))
  const rows = getDb().$client.prepare(`
    select m.id, m.original_name as originalName, m.caption, m.date, m.place,
      (select json_group_array(t.person_id) from media_tags t where t.media_id = m.id) as tags
    from media m where m.kind <> 'audio' order by m.created_at desc
  `).iterate() as Iterable<{ id: string; originalName: string; caption: string; date: string; place: string; tags: string }>
  for (const { tags, ...photo } of rows) {
    const personIds: (string | null)[] = JSON.parse(tags)
    if (shows(photo.id, personIds)) yield { ...photo, personIds }
  }
}
