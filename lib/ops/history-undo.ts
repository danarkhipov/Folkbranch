// Taking changes back: one entry, one person's part of it, or everything since; and what points at what, so nothing is left
// pointing at something gone.
import { and, desc, eq, gte, sql } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { normalizeIcon } from '../icons'
import { announceChange } from '../live'
import type { ChangeKind } from '../live-kinds'
import { isPointer, pointerBack } from './pointers'
import { settleRoot } from './page-root'
import { type Actor, may, OpError, requireAccess } from './actor'
import { type Change, changedFields, Changes, pick, type Row, TRACKED, type Tracked } from './changes'
import { writeHistory } from './history-journal'
import { repeatedLine } from './history-told'

export { repeatedLine }

/** Two people can be linked once, so a link cannot return when it was made again meanwhile. */
function pairTaken(table: Tracked, row: Row) {
  const db = getDb()
  if (table === 'parentChild') return !!db.select({ id: schema.parentChild.id }).from(schema.parentChild).where(and(eq(schema.parentChild.parentId, row.parentId as string), eq(schema.parentChild.childId, row.childId as string))).get()
  if (table === 'unions') return !!db.select({ id: schema.unions.id }).from(schema.unions).where(and(eq(schema.unions.aId, row.aId as string), eq(schema.unions.bId, row.bId as string))).get()
  return false
}

/**
 * What points at what. The tracked tables have no foreign keys, on purpose: undo re-creates rows in any order.
 * A new table that refers to someone must be listed here; a test fails if it is not.
 */
export const REFERENCES: { table: Tracked; column: string; to: 'persons' | 'media' }[] = [
  { table: 'parentChild', column: 'parentId', to: 'persons' },
  { table: 'parentChild', column: 'childId', to: 'persons' },
  { table: 'unions', column: 'aId', to: 'persons' },
  { table: 'unions', column: 'bId', to: 'persons' },
  { table: 'ties', column: 'aId', to: 'persons' },
  { table: 'ties', column: 'bId', to: 'persons' },
  { table: 'pages', column: 'personId', to: 'persons' },
  { table: 'mediaTags', column: 'personId', to: 'persons' },
  { table: 'mediaTags', column: 'mediaId', to: 'media' },
  { table: 'storyPeople', column: 'personId', to: 'persons' },
  { table: 'contacts', column: 'personId', to: 'persons' },
]

/** A story is reached through the people it is about. With none left it could never be read or removed. */
export function dropStoriesAboutNobody(c: Changes) {
  const db = getDb()
  const about = new Set(db.select({ id: schema.storyPeople.storyId }).from(schema.storyPeople).where(eq(schema.storyPeople.role, 'about')).all().map((r) => r.id))
  for (const s of db.select({ id: schema.stories.id, mediaId: schema.stories.mediaId }).from(schema.stories).all()) {
    if (about.has(s.id)) continue
    for (const r of db.select({ id: schema.storyPeople.id }).from(schema.storyPeople).where(eq(schema.storyPeople.storyId, s.id)).all()) c.remove('storyPeople', r.id)
    if (s.mediaId) c.remove('media', s.mediaId)
    c.remove('stories', s.id)
  }
}

/** Removes rows that point at deleted people or photos. */
export function purgeOrphans(c: Changes) {
  const db = getDb()
  const known = {
    persons: new Set(db.select({ id: schema.persons.id }).from(schema.persons).all().map((r) => r.id)),
    media: new Set(db.select({ id: schema.media.id }).from(schema.media).all().map((r) => r.id)),
  }
  for (const [table, refs] of Map.groupBy(REFERENCES, (r) => r.table)) {
    const t = TRACKED[table] as unknown as Record<string, never>
    // Only the columns compared: this runs on every undo, and pages hold whole texts.
    const columns = Object.fromEntries(['id', ...refs.map((r) => r.column)].map((k) => [k, t[k]]))
    const rows = db.select(columns).from(TRACKED[table] as typeof schema.persons).all() as unknown as Record<string, string>[]
    for (const r of rows) if (refs.some((ref) => r[ref.column] !== null && !known[ref.to].has(r[ref.column]))) c.remove(table, r.id)
  }
  dropStoriesAboutNobody(c)
  // A missing portrait clears the field; the person stays.
  for (const r of db.select({ id: schema.persons.id, avatarMediaId: schema.persons.avatarMediaId }).from(schema.persons).all())
    if (r.avatarMediaId && !known.media.has(r.avatarMediaId)) c.update('persons', r.id, { avatarMediaId: null, avatarCrop: null })
}

const withIcon = <T extends Record<string, unknown> | null>(r: T): T => (r && typeof r.icon === 'string' ? ({ ...r, icon: normalizeIcon(r.icon) } as T) : r)

type HistoryRow = typeof schema.history.$inferSelect

/** Puts back only what a change touched, and refuses when somebody has changed it since. */
function revertChanges(db: ReturnType<typeof getDb>, changes: Change[], c: Changes) {
  // An entry made before page icons became Lucide holds an emoji: it is compared and put back in the current form.
  changes = changes.map((ch) => (ch.table === 'pages' ? { ...ch, before: withIcon(ch.before), after: withIcon(ch.after) } : ch))
  // Pages this entry removes. A child written after them, and not removed itself, goes to the top
  // level rather than pointing at a page that is no longer there.
  const removedPages = new Set(changes.filter((ch) => ch.table === 'pages' && !ch.before).map((ch) => ch.id))
  // Pointers follow the cards of a larger change. An entry about a view alone is that view's own change, checked like any other.
  const follows = changes.some((ch) => !isPointer(ch.table))
  for (const ch of [...changes].reverse()) {
    if (!ch.before) {
      c.remove(ch.table, ch.id)
      if (ch.table === 'pages') {
        // Removed first, so a child left behind goes inside the root that is still there (or becomes it).
        for (const child of db.select({ id: schema.pages.id }).from(schema.pages).where(eq(schema.pages.parentPageId, ch.id)).all())
          if (!removedPages.has(child.id)) c.update('pages', child.id, { parentPageId: null })
      }
    } else if (!ch.after) {
      const exists = db.select({ id: TRACKED[ch.table].id }).from(TRACKED[ch.table]).where(eq(TRACKED[ch.table].id, ch.id)).get()
      if (!exists && !pairTaken(ch.table, ch.before)) c.insert(ch.table, ch.before)
    } else {
      const now = db.select().from(TRACKED[ch.table]).where(eq(TRACKED[ch.table].id, ch.id)).get() as Row | undefined
      // An account the owner closed since stays closed: an undo never brings back someone's access.
      if (!now && (ch.table === 'user' || ch.table === 'invites')) continue
      if (follows && isPointer(ch.table)) {
        const patch = now && pointerBack(ch.table, now, ch.before, ch.after)
        if (patch) c.update(ch.table, ch.id, patch)
        continue
      }
      if (!now) throw new OpError(409, 'changed later: undo the newer edit first')
      // Only what this entry changed goes back, and only if nobody has changed it since.
      // A value already back at its old one was taken back by an earlier partial undo: leave it.
      const fields = changedFields(ch.before, ch.after).filter((k) => k !== 'updatedAt')
      const atAfter = fields.every((k) => now[k] === ch.after![k])
      const atBefore = fields.every((k) => now[k] === ch.before![k])
      if (!atAfter && !atBefore) throw new OpError(409, 'changed later: undo the newer edit first')
      if (atAfter && fields.length) c.update(ch.table, ch.id, { ...pick(ch.before, fields), ...('updatedAt' in now && typeof now.updatedAt === 'number' ? { updatedAt: Math.max(Date.now(), now.updatedAt + 1) } : {}) })
    }
  }
}

/** The refusal quotes the entry's line; where that line may not be told, the sentence is one phrase of its own, so it is read whole in any language. */
function alreadyUndone(actor: Actor, entry: HistoryRow) {
  const summary = repeatedLine(may(actor, 'story.read'), entry.summary, entry.changes, '')
  return summary ? new OpError(409, 'already undone: {summary}', { summary }) : new OpError(409, 'already undone: Story')
}

/** Takes back one stored entry and says which kinds of row it wrote. Runs inside the caller's transaction. */
function undoEntry(actor: Actor, entry: HistoryRow, summary: string) {
  const db = getDb()
  if (entry.undoneAt) throw alreadyUndone(actor, entry)
  // A token may take back its own changes, never a person's.
  if (actor.tokenId && entry.tokenId !== actor.tokenId) throw new OpError(403, 'a token can undo only its own changes')
  const c = new Changes()
  const changes = JSON.parse(entry.changes) as Change[]
  revertChanges(db, changes, c)
  purgeOrphans(c)
  // Pages an old entry put back at the top level, next to the root that is there now, go inside it.
  if (changes.some((ch) => ch.table === 'pages')) for (const personId of JSON.parse(entry.personIds) as string[]) settleRoot(c, db, personId)
  db.update(schema.history).set({ undoneAt: Date.now() }).where(eq(schema.history.id, entry.id)).run()
  // Undoing a rollback puts the entry it took back into effect again.
  if (entry.undoOf) db.update(schema.history).set({ undoneAt: null }).where(eq(schema.history.id, entry.undoOf)).run()
  writeHistory(actor, { summary, personIds: JSON.parse(entry.personIds) }, c.list, entry.id)
  return c.kinds
}

export function undo(actor: Actor, historyId: string, summary: string) {
  const db = getDb()
  const kinds = db.transaction(() => {
    const entry = db.select().from(schema.history).where(eq(schema.history.id, historyId)).get()
    if (!entry) throw new OpError(404, 'not found')
    return undoEntry(actor, entry, summary)
  })
  announceChange([...kinds])
}

/** Takes the archive back to just before the chosen entry, newest first. */
export function rollbackTo(actor: Actor, historyId: string, summary: string) {
  const db = getDb()
  const h = schema.history
  let count = 0
  const kinds = new Set<ChangeKind>()
  db.transaction(() => {
    // It takes back everyone's later changes, not only the caller's: the owner's call.
    requireAccess(actor, 'history.rollback')
    const target = db.select().from(h).where(eq(h.id, historyId)).get()
    if (!target) throw new OpError(404, 'not found')
    if (target.undoneAt) throw alreadyUndone(actor, target)
    if (target.undoOf) throw new OpError(409, 'a rollback is not a change to roll back to')
    // Same millisecond entries are ordered by when they were written.
    const rows = db.select().from(h).where(gte(h.at, target.at)).orderBy(desc(h.at), desc(sql`rowid`)).all()
    const at = rows.findIndex((r) => r.id === target.id)
    if (at < 0) throw new OpError(500, 'the chosen change is not in the history')
    for (const entry of rows.slice(0, at + 1)) {
      // Already undone changes and their rollback lines have no effect left to take back.
      if (entry.undoneAt || entry.undoOf) continue
      undoEntry(actor, entry, summary).forEach((k) => kinds.add(k))
      count++
    }
  })
  announceChange([...kinds])
  return { count }
}

function endsOf(row: Row | null) {
  if (!row) return []
  if ('parentId' in row) return [row.parentId, row.childId].filter((v): v is string => typeof v === 'string')
  if ('aId' in row) return [row.aId, row.bId].filter((v): v is string => typeof v === 'string')
  return []
}

/** Whether taking this change back also means touching that person's card or links. */
function touchesPerson(db: ReturnType<typeof getDb>, ch: Change, personId: string) {
  if (ch.table === 'persons') return ch.id === personId
  const row = (ch.after ?? ch.before) as Row | null
  if (!row) return false
  if (ch.table === 'parentChild' || ch.table === 'unions' || ch.table === 'ties') {
    const ends = endsOf(row)
    if (ends.length) return ends.includes(personId)
    const now = db.select().from(TRACKED[ch.table]).where(eq(TRACKED[ch.table].id, ch.id)).get() as Row | undefined
    return endsOf(now ?? null).includes(personId)
  }
  if ('personId' in row) return row.personId === personId
  return false
}

/** Takes back one person's part of a larger entry, such as one card of an import. */
export function undoPart(actor: Actor, historyId: string, personId: string, summary: string) {
  const db = getDb()
  const h = schema.history
  let left = 0
  let kinds: ChangeKind[] = []
  db.transaction(() => {
    const rid = db.select({ id: sql<number>`rowid` }).from(h).where(eq(h.id, historyId)).get()?.id
    const entry = db.select().from(h).where(eq(h.id, historyId)).get()
    if (!entry || rid === undefined) throw new OpError(404, 'not found')
    if (entry.undoneAt) throw alreadyUndone(actor, entry)
    if (actor.tokenId && entry.tokenId !== actor.tokenId) throw new OpError(403, 'a token can undo only its own changes')
    const changes = JSON.parse(entry.changes) as Change[]
    const part = changes.filter((ch) => touchesPerson(db, ch, personId))
    if (!part.length) throw new OpError(404, 'this change does not touch that person')
    // A newer change to the same person depends on this one still being there.
    const newer = db.select({ id: h.id, at: h.at, rid: sql<number>`rowid`, personIds: h.personIds, undoneAt: h.undoneAt, undoOf: h.undoOf }).from(h).where(gte(h.at, entry.at)).all()
      .some((e) => e.id !== entry.id && !e.undoneAt && !e.undoOf && (e.at > entry.at || e.rid > rid) && JSON.parse(e.personIds).includes(personId))
    if (newer) throw new OpError(409, 'changed later: undo the newer edit first')
    const c = new Changes()
    revertChanges(db, part, c)
    purgeOrphans(c)
    // What is left of the entry: changes about nobody taken back yet, by this part or an earlier one.
    const done = new Set([personId, ...db.select({ personIds: h.personIds }).from(h).where(eq(h.undoOf, historyId)).all().flatMap((e) => JSON.parse(e.personIds) as string[])])
    left = changes.filter((ch) => ![...done].some((id) => touchesPerson(db, ch, id))).length
    if (!left) db.update(h).set({ undoneAt: Date.now() }).where(eq(h.id, historyId)).run()
    writeHistory(actor, { summary, personIds: [personId] }, c.list, historyId)
    kinds = [...c.kinds]
  })
  announceChange(kinds)
  return { undone: !left, left }
}
