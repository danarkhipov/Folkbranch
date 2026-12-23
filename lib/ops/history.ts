import { desc, inArray, like, or, sql } from "drizzle-orm"
import { getDb, schema } from "../db"
import { personName, type HistoryEntry } from "../types"
import { type Actor, seesOnlyPublic } from "./core"
import { localDates, tell } from "./app-config"
import { changeDetails, changedPeople, changeKind, readableSummary } from "./history-text"
import { agentMarkerFilter } from "./marker-check"
import { getGraph, hiddenPeople } from "./people"

export function listHistory(actor: Actor, limit = 100, personId?: string): HistoryEntry[] {
  const db = getDb()
  const h = schema.history
  // A person's id is in the entry itself or, for older ones, in what the entry changed.
  const about = personId ? or(like(h.personIds, `%"${personId}"%`), like(h.changes, `%"${personId}"%`)) : undefined
  const rows = db.select({ id: h.id, at: h.at, actorName: h.actorName, userId: h.userId, tokenId: h.tokenId, summary: h.summary, personIds: h.personIds, changes: h.changes, undoOf: h.undoOf, undoneAt: h.undoneAt }).from(h).where(about).orderBy(desc(h.at), desc(sql`rowid`)).limit(limit).all()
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
  // A historical record cannot establish that a living-only restriction has ended.
  const allowed = actor.assistant || actor.tokenId ? agentMarkerFilter() : null
  const ownKinds = reader ? new Map<string, string>() : new Map(db.select({ id: schema.markerKinds.id, label: schema.markerKinds.label }).from(schema.markerKinds).all().map((k) => [k.id, k.label]))
  // Older relation entries named nobody; for those who may see them, the two people make the line clickable.
  const people = (stored: string, changes: { table: string; id: string }[]) => {
    const ids = JSON.parse(stored) as string[]
    if (ids.length || reader) return ids
    return relationEnds(changes.find((c) => c.table === 'parentChild' || c.table === 'unions')?.id ?? '')
  }
  const undone = rows.map((r) => r.undoOf).filter((id): id is string => !!id)
  // An undo names what it took back; undoing an undo brings that change back and says so with the change's own name.
  const firstOf = (ids: string[]) => (ids.length ? db.select({ id: h.id, summary: h.summary, changes: h.changes, undoOf: h.undoOf }).from(h).where(inArray(h.id, ids)).all() : [])
  const level1 = firstOf(undone)
  const level2 = new Map(firstOf(level1.map((o) => o.undoOf).filter((id): id is string => !!id)).map((o) => [o.id, readableSummary(o.summary, JSON.parse(o.changes), nameOf, undefined, relationEnds)]))
  const originals = new Map(level1.map((o) => [o.id, o.undoOf && level2.has(o.undoOf) ? { redo: level2.get(o.undoOf)! } : readableSummary(o.summary, JSON.parse(o.changes), nameOf, undefined, relationEnds)]))
  return rows
    .map((r) => {
      const changes = JSON.parse(r.changes)
      const original = r.undoOf ? originals.get(r.undoOf) : undefined
      const details = reader || r.undoOf ? undefined : changeDetails(changes, nameOf, relationEnds, (kind) => ownKinds.get(kind), allowed ? (m) => allowed(m, true) : undefined)
      const changed = reader || r.undoOf ? undefined : changedPeople(changes, nameOf)
      const summary = localDates(reader ? r.summary : typeof original === 'object' ? `${tell('Redone')}: ${original.redo}` : readableSummary(r.summary, changes, nameOf, original, relationEnds))
      // The lines below say which fields changed, so the first line need not list them too.
      const person = details?.length && changes.every((c: { table: string }) => c.table === 'persons') ? summary.split(': ')[0] : summary
      return {
        id: r.id, at: r.at, actorName: r.actorName, userId: r.userId, byAgent: !!r.tokenId, personIds: people(r.personIds, changes), undoOf: r.undoOf, undoneAt: r.undoneAt,
        // Readers get only the entries about people they can see, and never the values.
        summary: person,
        ...(!reader && changes.length === 1 && changes[0].table === 'pages' ? {
          ...(changes[0].after ? { pageId: changes[0].id } : {}),
          pageIcon: changes[0].after?.icon ?? changes[0].before?.icon,
        } : {}),
        ...(reader ? {} : { kind: r.undoOf ? (typeof original === 'object' ? 'redo' as const : 'undo' as const) : changeKind(changes) }),
        ...(details ? { details } : {}),
        ...(changed?.length ? { people: changed } : {}),
      }
    })
    // Summaries contain names, so a reader sees only entries about people visible to them
    // and never entries with no named subject, which could be about anyone.
    // Someone deleted since is in no list, so they count as unseen, not as visible.
    .filter((e) => !reader || (e.personIds.length > 0 && e.personIds.every((id) => names.has(id) && !hidden.has(id))))
    // In a person's card, not what merely passed through them, such as a whole family loaded at once.
    .filter((e) => !personId || e.personIds.includes(personId))
}
