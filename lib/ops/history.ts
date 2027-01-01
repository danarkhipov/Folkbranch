import { and, desc, eq, like, or, sql } from "drizzle-orm"
import { getDb, schema } from "../db"
import { personName, type HistoryEntry } from "../types"
import { type Actor, isAgent, may, seesOnlyPublic } from "./core"
import { localDates, tell } from "./app-config"
import { changeDetails, changedPeople, changeKind, readableSummary } from "./history-text"
import { tieChangeForModel } from "./agent-view"
import { tieChangeForReaders } from "./ties"
import { agentMarkerFilter } from "./marker-check"
import { getGraph, hiddenPeople, seesStory } from "./people"
import { changesMention, privacyChanges, wholeChanges, type StoredChange } from "./history-rows"
import { accountName } from "./privacy"
import { namesAStory, onlyStories, storiesIn, storyLine } from "./history-told"

interface Told { summary: string; undoOf: string | null; changes: StoredChange[]; whole: boolean }

/** What an entry changed, read by itself, so a long list never holds them all at once. Not `whole`: too large, and left unread. */
function changeReader() {
  const h = schema.history
  const query = getDb().select({ summary: h.summary, undoOf: h.undoOf, changes: wholeChanges }).from(h).where(eq(h.id, sql.placeholder('id'))).prepare()
  return (id: string): Told => {
    const r = query.get({ id })
    return { summary: r?.summary ?? '', undoOf: r?.undoOf ?? null, changes: r?.changes ? JSON.parse(r.changes) : [], whole: !!r?.changes }
  }
}

export function listHistory(actor: Actor, limit = 100, personId?: string, offset = 0): HistoryEntry[] {
  const db = getDb()
  const h = schema.history
  // A person's id is in the entry itself or, for older ones that named nobody, in what the entry changed.
  const about = personId ? or(like(h.personIds, `%"${personId}"%`), sql`case when ${h.personIds} = '[]' then ${changesMention(personId)} else 0 end`) : undefined
  const changesOf = changeReader()
  let cursor: { at: number; order: number } | undefined
  const batch = (start: number, size: number) => db.select({ id: h.id, at: h.at, actorName: h.actorName, userId: h.userId, tokenId: h.tokenId, summary: h.summary, key: h.key, personIds: h.personIds, undoOf: h.undoOf, undoneAt: h.undoneAt, order: sql<number>`rowid` }).from(h)
    .where(and(about, cursor && sql`(${h.at}, rowid) < (${cursor.at}, ${cursor.order})`)).orderBy(desc(h.at), desc(sql`rowid`)).limit(size).offset(start).all()
  const hidden = hiddenPeople(actor)
  const reader = seesOnlyPublic(actor)
  // From the graph already in memory: a person this actor may not see has no name here either.
  const graph = getGraph(actor)
  const names = new Map(graph.persons.map((p) => [p.id, personName(p)]))
  const nameOf = (id: string) => names.get(id) || tell('Untitled')
  const relations = new Map([
    ...graph.parentChild.map((r): [string, string[]] => [r.id, [r.parentId, r.childId]]),
    ...graph.unions.map((r): [string, string[]] => [r.id, [r.aId, r.bId]]),
  ])
  const relationEnds = (id: string) => relations.get(id) ?? []
  const readsStories = may(actor, 'story.read')
  // A reader is told of a story only as it stands now: one they may read, under its present name, and never of a step taken
  // while it was kept private or named someone they may not see. A story that is gone, or hidden, leaves no line.
  const stories = new Map<string, { title: string } | null>()
  const storyNow = (id: string) => {
    if (!stories.has(id)) {
      const story = db.select({ title: schema.stories.title, keepPrivate: schema.stories.keepPrivate }).from(schema.stories).where(eq(schema.stories.id, id)).get()
      const linked = story ? db.select({ id: schema.storyPeople.personId }).from(schema.storyPeople).where(eq(schema.storyPeople.storyId, id)).all().map((l) => l.id) : []
      stories.set(id, story && seesStory(actor, story, linked, hidden) ? story : null)
    }
    return stories.get(id)!
  }
  const storyHidden = (changes: StoredChange[]) => onlyStories(changes) && (storiesIn(changes).some((id) => !storyNow(id)) || changes.some((c) =>
    [c.before, c.after].some((row) => !!row && ((c.table === 'stories' && !!row.keepPrivate) || (c.table === 'storyPeople' && (hidden.has(String(row.personId)) || !names.has(String(row.personId))))))))
  // An edit notes only the fields it changed. Whether the story was private then is what the next newer change of that found
  // there, looked for in the whole history: the entry that opened a story may be of other people than this card's.
  const opened = new Map<string, ReturnType<typeof privacyChanges>>()
  const madeInPrivate = (changes: StoredChange[], order: number) => onlyStories(changes) && storiesIn(changes).some((id) => {
    if (!opened.has(id)) opened.set(id, privacyChanges(id))
    return opened.get(id)!.find((c) => c.order > order)?.was
  })
  /** A story's own line without its old words: none for who reads no stories, the present title for a reader. */
  const retold = (stored: string, changes: StoredChange[]) => {
    if (!namesAStory(stored, changes) || (readsStories && !reader)) return null
    return storyLine(changes, nameOf, { story: tell('Story'), deleted: tell('Deleted') }, readsStories ? storyNow(storiesIn(changes)[0])?.title : undefined)
  }
  // A historical record cannot establish that a living-only restriction has ended.
  const allowed = isAgent(actor) ? agentMarkerFilter() : null
  const tieAllowed = isAgent(actor) ? tieChangeForModel(graph) : reader ? tieChangeForReaders(graph) : () => true
  const ownKinds = reader ? new Map<string, string>() : new Map(db.select({ id: schema.markerKinds.id, label: schema.markerKinds.label }).from(schema.markerKinds).all().map((k) => [k.id, k.label]))
  // Older relation entries named nobody; for those who may see them, the two people make the line clickable.
  const legacyPeople = (changes: StoredChange[]) => relationEnds(changes.find((c) => c.table === 'parentChild' || c.table === 'unions')?.id ?? '')
  /** A relationship line that a model, or a reader as things stand now, may not be told of is named by its two people only: the kind and the years come after the dot. */
  const forThem = (line: string, changes: StoredChange[]) => (changes.length && changes.every((c) => c.table === 'ties') && !changes.every(tieAllowed) ? line.split(' · ')[0].replace(' → ', ' — ') : line)
  const lineOf = (stored: string, changes: StoredChange[], original?: string) => (original === undefined && retold(stored, changes)) || forThem(readableSummary(stored, changes, nameOf, original, relationEnds), changes)
  /** The stored line for a reader: an accepted draft's begins with the account it came from ("Anna: 3 changes"). */
  const publicLine = (r: { summary: string; actorName: string }, changes: StoredChange[]) => {
    const story = retold(r.summary, changes)
    if (story) return story
    const author = `${r.actorName.split(' → ')[0]}: `
    return forThem(r.summary.startsWith(author) && /^\d/.test(r.summary.slice(author.length)) ? r.summary.slice(author.length) : r.summary, changes)
  }
  // An undo names what it took back; undoing an undo brings that change back and says so with the change's own name.
  const told = new Map<string, string | { redo: string }>()
  const originalOf = (id: string) => {
    const ready = told.get(id)
    if (ready !== undefined) return ready
    const o = changesOf(id)
    if (!o.summary && !o.whole) return undefined
    const first = o.undoOf ? changesOf(o.undoOf) : undefined
    const words = first?.whole || first?.summary ? { redo: lineOf(first.summary, first.changes) } : lineOf(o.summary, o.changes)
    told.set(id, words)
    return words
  }
  const repositories = schema.repositories
  let archives: Map<string, string> | undefined
  const archiveName = (id: string) => {
    archives ??= new Map(db.select({ id: repositories.id, name: repositories.name }).from(repositories).all().map(r => [r.id, r.name]))
    return archives.get(id) ?? tell('Deleted')
  }
  // Offset and limit count visible entries. Only the unrestricted list can skip rows directly in SQL.
  const start = Number.isSafeInteger(offset) && offset > 0 ? offset : 0
  let skip = reader || personId ? start : 0
  const result: HistoryEntry[] = []
  const size = reader || personId ? 100 : Math.min(500, limit)
  while (result.length < limit) {
    const rows = batch(cursor ? 0 : start - skip, size)
    cursor = rows.at(-1)
    for (const r of rows) {
      const ids = JSON.parse(r.personIds) as string[]
      // A deleted person counts as unseen. Nameless summaries could refer to anyone.
      if (reader && (!ids.length || ids.some(id => !names.has(id) || hidden.has(id)))) continue
      if (skip && !reader && personId && ids.includes(personId)) { skip--; continue }
      const { changes, whole } = changesOf(r.id)
      const personIds = ids.length ? ids : legacyPeople(changes)
      if (personId && !personIds.includes(personId)) continue
      if (reader && (madeInPrivate(changes, r.order) || storyHidden(changes))) continue
      if (skip) { skip--; continue }
      const original = r.undoOf ? originalOf(r.undoOf) : undefined
      // Who reads no stories is not told what an edit of one said either.
      const readable = changes.filter((c) => tieAllowed(c) && (readsStories || !(c.table === 'stories' && c.before && c.after)))
      const details = reader || r.undoOf ? undefined : changeDetails(readable, nameOf, relationEnds, (kind) => ownKinds.get(kind), allowed ? (m) => allowed(m, true) : undefined, archiveName)
      const changed = reader || r.undoOf ? undefined : changedPeople(changes, nameOf)
      const summary = localDates(reader ? publicLine(r, changes) : typeof original === 'object' ? `${tell('Redone')}: ${original.redo}` : lineOf(r.summary, changes, original))
      // The lines below say which fields changed, so the first line need not list them too.
      const person = details?.length && changes.every((c) => c.table === 'persons') ? summary.split(': ')[0] : summary
      result.push({
        id: r.id, at: r.at, actorName: accountName(actor, r.actorName), userId: accountName(actor, r.userId), byAgent: !!r.tokenId, personIds, undoOf: r.undoOf, undoneAt: r.undoneAt,
        // Readers get only the entries about people they can see, and never the values.
        summary: person,
        ...(!reader && !isAgent(actor) && changes.some((c) => c.table === 'pages' && !c.before) ? { addsPages: true } : {}),
        ...(!reader && changes.length === 1 && changes[0].table === 'pages' ? {
          ...(changes[0].after ? { pageId: changes[0].id } : {}),
          pageIcon: (changes[0].after?.icon ?? changes[0].before?.icon) as string | undefined,
        } : {}),
        ...(reader ? {} : { kind: r.undoOf ? (typeof original === 'object' ? 'redo' as const : 'undo' as const) : whole ? changeKind(changes) : r.key?.startsWith('page:') ? 'page' as const : 'people' as const }),
        ...(details ? { details } : {}),
        ...(changed?.length ? { people: changed } : {}),
      })
      if (result.length >= limit) return result
    }
    if (rows.length < size) break
  }
  return result
}
