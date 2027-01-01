// The rows an operation writes: which tables are tracked, and each change noted so that it can be taken back.
import { eq, sql } from 'drizzle-orm'
import { newId } from '../util/id'
import { getDb, schema, statement } from '../db'
import { normalizeIcon } from '../icons'
import { lastPosition, rootOf } from '../page-root'
import { intoRoot, rowsOf } from './page-root'
import type { ChangeKind } from '../live-kinds'
import { checkDemoPeople } from '../demo-mode'
import { OpError } from '../op-error'

export const TRACKED = {
  persons: schema.persons,
  parentChild: schema.parentChild,
  unions: schema.unions,
  ties: schema.ties,
  pages: schema.pages,
  media: schema.media,
  mediaTags: schema.mediaTags,
  stories: schema.stories,
  storyPeople: schema.storyPeople,
  places: schema.places,
  repositories: schema.repositories,
  contacts: schema.contacts,
  chronicle: schema.chronicle,
  markerKinds: schema.markerKinds,
  // What pointed at a card when the tree was replaced or two cards were merged: an undo puts these back too (pointers.ts).
  user: schema.user,
  invites: schema.invites,
  storyRequests: schema.storyRequests,
  views: schema.views,
  proposals: schema.proposals,
} as const

export type Tracked = keyof typeof TRACKED

/** The kind the live channel names for a change to each table. */
export const TABLE_KIND: Record<Tracked, ChangeKind> = {
  persons: 'family', parentChild: 'family', unions: 'family', ties: 'family', pages: 'pages', media: 'media', mediaTags: 'media',
  stories: 'stories', storyPeople: 'stories', places: 'places', repositories: 'places', contacts: 'contacts', chronicle: 'chronicle',
  markerKinds: 'markers', user: 'access', invites: 'access', storyRequests: 'stories', views: 'views', proposals: 'proposals',
}

export type Row = Record<string, unknown> & { id: string }

export interface Change {
  table: Tracked
  id: string
  before: Row | null
  after: Row | null
}

/** Every change reads its row back, so the query is built once per table. */
const rowQueries = new Map<Tracked, { db: unknown; query: { get: (args: { id: string }) => unknown } }>()

function rowQuery(db: ReturnType<typeof getDb>, table: Tracked) {
  const ready = rowQueries.get(table)
  if (ready?.db === db) return ready.query
  const query = db.select().from(TRACKED[table] as typeof schema.persons).where(eq(TRACKED[table].id, sql.placeholder('id'))).prepare()
  rowQueries.set(table, { db, query })
  return query
}

const write = (query: { toSQL: () => { sql: string; params: unknown[] } }) => { const { sql, params } = query.toSQL(); statement(sql).run(...params) }

/** Records each row change so that any operation can be rolled back generically. */
export class Changes {
  list: Change[] = []
  /** Every kind of row written, also where only the time of the change moved. */
  kinds = new Set<ChangeKind>()
  private db = getDb()

  insert(table: Tracked, row: Row) {
    // Every way a person appears passes here: adding, importing, and undoing a delete.
    if (table === 'persons') checkDemoPeople()
    // Whatever way a page arrives (an import, a merge, an undo of a delete), its icon is written in the current form.
    if (table === 'pages' && typeof row.icon === 'string') row = { ...row, icon: normalizeIcon(row.icon) }
    // A person has one root page: a page that asks for no parent (an import, a client of an older version, an undo) goes inside it.
    if (table === 'pages' && !row.parentPageId && typeof row.personId === 'string') {
      const to = intoRoot(this.db, row.personId)
      if (to) row = { ...row, ...to }
    }
    write(this.db.insert(TRACKED[table]).values(row as never))
    this.kinds.add(TABLE_KIND[table])
    const after = this.get(table, row.id)
    this.list.push({ table, id: row.id, before: null, after })
    return after as never
  }

  update(table: Tracked, id: string, patch: Record<string, unknown>) {
    const before = this.get(table, id)
    if (!before) throw new OpError(404, 'not found')
    if (table === 'pages' && typeof patch.icon === 'string') patch = { ...patch, icon: normalizeIcon(patch.icon) }
    // "To the top level" means inside the root (the root itself stays where it is).
    if (table === 'pages' && 'parentPageId' in patch && !patch.parentPageId) {
      const rows = rowsOf(this.db, before.personId as string)
      const root = rootOf(rows)
      if (root && root.id !== id) patch = { ...patch, parentPageId: root.id, position: lastPosition(rows.filter((r) => r.id !== id), root) }
    }
    write(this.db.update(TRACKED[table]).set(patch as never).where(eq(TRACKED[table].id, id)))
    this.kinds.add(TABLE_KIND[table])
    const after = this.get(table, id)!
    // History keeps only what changed: undo needs no more, and a page's text is not stored again for a new title.
    const fields = changedFields(before, after)
    // A save that left every value as it was moves the clock and nothing else: it is no step to take back (an Undo of it would do
    // nothing a person can see, and the press would have been spent on it instead of on their real last change).
    if (fields.some((k) => k !== 'updatedAt')) this.list.push({ table, id, before: pick(before, ['id', ...fields]), after: pick(after, ['id', ...fields]) })
    return after as never
  }

  remove(table: Tracked, id: string) {
    const before = this.get(table, id)
    if (!before) return
    write(this.db.delete(TRACKED[table]).where(eq(TRACKED[table].id, id)))
    this.kinds.add(TABLE_KIND[table])
    this.list.push({ table, id, before, after: null })
  }

  private get(table: Tracked, id: string) {
    return (rowQuery(this.db, table).get({ id }) as Row | undefined) ?? null
  }
}

export const pick = (row: Row, fields: string[]) => Object.fromEntries(fields.map((k) => [k, row[k]])) as Row

/** Two readings of one timestamp are two dates; only the moment they hold says whether the field changed. */
const sameValue = (a: unknown, b: unknown) => a === b || (a instanceof Date && b instanceof Date && a.getTime() === b.getTime())

export const changedFields = (before: Row, after: Row) => Object.keys(before).filter((k) => !sameValue(before[k], after[k]))

export { newId }
// Whether this is the public demo, for what else of this area keeps a smaller limit there.
export { demoOn } from '../demo-mode'
