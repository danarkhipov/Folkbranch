// Changes to what stored values MEAN, as opposed to the shape of the tables (those are the drizzle migrations in /drizzle).
// Each runs once, in one transaction, after the schema is current; is recorded in `data_migrations` with a short summary; makes
// the same kind of copy before it as a schema migration does (backups/before-migration-<stamp>/family.db, kept by safe-migrate);
// and does nothing when run again. A restore, an import of an old archive and a first start on an old data folder all open the
// database through here, so an archive from any released version arrives in the current form. See docs/MIGRATIONS.md.
import fs from 'node:fs'
import path from 'node:path'
import type { Database } from 'better-sqlite3'
import { iconFellBack, isStoredIcon, normalizeIcon } from '../icons'
import { singleRootPlan, topLevel } from '../page-root'
import { copyDatabase, dropOldCopies } from './safe-migrate'

export type IconSummary = { pages: number; converted: number; fallback: number; history: number; proposals: number }
export interface DataMigration {
  id: string
  /** The schema migration (its file name in /drizzle) that creates what this one needs; its date names the copy. */
  after: string
  /** What would change: nothing means no copy is made, and the migration is only recorded. */
  scan: (sqlite: Database) => number
  run: (sqlite: Database, hooks?: MigrationHooks) => Record<string, number>
}
/** For tests: throw from `step` to see that a migration stopped halfway leaves nothing behind. */
export interface MigrationHooks { step?: (name: string, done: number) => void }

const has = (sqlite: Database, table: string) => !!sqlite.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(table)

/** A page's icon from before Lucide: an emoji (or any text). Every table that could hold one is handled here. */
function iconsToLucide(sqlite: Database, hooks?: MigrationHooks): IconSummary {
  const out: IconSummary = { pages: 0, converted: 0, fallback: 0, history: 0, proposals: 0 }
  // pages.icon: the only column that ever held a page icon.
  const setIcon = sqlite.prepare('update pages set icon = ? where id = ?')
  for (const r of sqlite.prepare("select id, icon from pages where icon != ''").all() as { id: string; icon: string }[]) {
    out.pages++
    if (isStoredIcon(r.icon)) continue
    if (iconFellBack(r.icon)) out.fallback++
    setIcon.run(normalizeIcon(r.icon), r.id)
    out.converted++
    if (out.converted % 100 === 0) hooks?.step?.('pages', out.converted)
  }
  hooks?.step?.('pages', out.converted)
  // history.changes: the rows a change put back or took away, so an undo finds the icon it compares with.
  const setChanges = sqlite.prepare('update history set changes = ? where id = ?')
  for (const r of sqlite.prepare(`select id, changes from history where changes like '%"pages"%' and changes like '%"icon"%'`).all() as { id: string; changes: string }[]) {
    let list: { table?: string; before?: Record<string, unknown> | null; after?: Record<string, unknown> | null }[]
    try { list = JSON.parse(r.changes) } catch { continue }
    let touched = false
    for (const ch of Array.isArray(list) ? list : []) {
      if (ch?.table !== 'pages') continue
      for (const side of [ch.before, ch.after]) {
        if (side && typeof side.icon === 'string' && !isStoredIcon(side.icon)) { side.icon = normalizeIcon(side.icon); touched = true }
      }
    }
    if (touched) { setChanges.run(JSON.stringify(list), r.id); out.history++ }
  }
  hooks?.step?.('history', out.history)
  // proposals.ops: a draft still waiting for a person, with a page an agent asked for.
  if (has(sqlite, 'proposals')) {
    const setOps = sqlite.prepare('update proposals set ops = ? where id = ?')
    const walk = (node: unknown): boolean => {
      if (Array.isArray(node)) return node.map(walk).some(Boolean)
      if (!node || typeof node !== 'object') return false
      const o = node as { op?: unknown; args?: { icon?: unknown } } & Record<string, unknown>
      let touched = false
      if ((o.op === 'create_page' || o.op === 'update_page') && o.args && typeof o.args.icon === 'string' && !isStoredIcon(o.args.icon)) { o.args.icon = normalizeIcon(o.args.icon); touched = true }
      for (const v of Object.values(o)) if (walk(v)) touched = true
      return touched
    }
    for (const r of sqlite.prepare(`select id, ops from proposals where status = 'pending' and ops like '%"icon"%'`).all() as { id: string; ops: string }[]) {
      let ops: unknown
      try { ops = JSON.parse(r.ops) } catch { continue }
      if (walk(ops)) { setOps.run(JSON.stringify(ops), r.id); out.proposals++ }
    }
  }
  hooks?.step?.('proposals', out.proposals)
  return out
}

function iconsToScan(sqlite: Database): number {
  let n = 0
  for (const r of sqlite.prepare("select icon from pages where icon != ''").all() as { icon: string }[]) if (!isStoredIcon(r.icon)) n++
  return n
}

interface PageRow { id: string; person_id: string; parent_page_id: string | null; position: number }
/** Every person's pages, grouped; only the columns the tree is made of (the documents are never read). */
function pagesByPerson(sqlite: Database) {
  const rows = sqlite.prepare('select id, person_id, parent_page_id, position from pages order by person_id, id').all() as PageRow[]
  return Map.groupBy(rows, (r) => r.person_id)
}
const asRoot = (r: PageRow) => ({ id: r.id, parentPageId: r.parent_page_id, position: r.position })

/**
 * One main page per person. Released versions let a person have several pages at the top level next to the biography page; now the
 * first of them (by position, then id) is the root and every other top-level page goes inside it, after the root's own pages and in
 * the order they had. Only `parent_page_id` and `position` of those pages change: ids, titles, icons, documents, stamps and the
 * pages under them stay exactly as they were. A page whose parent is not one of the person's pages counts as top-level, as the
 * tree has always shown it. A person with one top-level page, or none, is not touched.
 */
function pagesSingleRoot(sqlite: Database, hooks?: MigrationHooks): Record<string, number> {
  const out = { people: 0, withSeveral: 0, moved: 0 }
  const set = sqlite.prepare('update pages set parent_page_id = ?, position = ? where id = ?')
  for (const rows of pagesByPerson(sqlite).values()) {
    out.people++
    const { moves } = singleRootPlan(rows.map(asRoot))
    if (!moves.length) continue
    out.withSeveral++
    for (const m of moves) { set.run(m.parentPageId, m.position, m.id); out.moved++ }
    hooks?.step?.('reparent', out.moved)
  }
  hooks?.step?.('reparent', out.moved)
  return out
}

function pagesSingleRootScan(sqlite: Database): number {
  let n = 0
  for (const rows of pagesByPerson(sqlite).values()) n += Math.max(0, topLevel(rows.map(asRoot)).length - 1)
  return n
}

export const DATA_MIGRATIONS: DataMigration[] = [
  { id: 'page-icons-lucide', after: '0022_data_migrations', scan: iconsToScan, run: iconsToLucide },
  { id: 'pages-single-root', after: '0022_data_migrations', scan: pagesSingleRootScan, run: pagesSingleRoot },
]

function stampOf(folder: string, tag: string): number {
  const journal = JSON.parse(fs.readFileSync(path.join(/*turbopackIgnore: true*/ folder, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string; when: number }[] }
  const e = journal.entries.find((x) => x.tag === tag)
  if (!e) throw new Error(`No schema migration ${tag} in ${folder}`)
  return e.when
}

/**
 * Runs the data migrations this database has not had. Nothing to change: only recorded. Something to change: a copy first
 * (and no change at all if the copy cannot be made), then everything in one transaction together with its record, so a stop
 * halfway leaves the database exactly as it was and the next start tries again.
 */
export function runDataMigrations(sqlite: Database, dataDir: string, folder: string, hooks?: MigrationHooks, list: DataMigration[] = DATA_MIGRATIONS) {
  if (!has(sqlite, 'data_migrations')) return []
  const done = new Set((sqlite.prepare('select id from data_migrations').all() as { id: string }[]).map((r) => r.id))
  const ran: { id: string; summary: Record<string, number> }[] = []
  for (const m of list) {
    if (done.has(m.id)) continue
    if (m.scan(sqlite) > 0) {
      try {
        const copy = copyDatabase(sqlite, dataDir, stampOf(folder, m.after))
        console.log(`Data migration ${m.id}: the database as it was before is in ${copy}.`)
      } catch (e) {
        throw new Error(`The stored data needs the change "${m.id}", and no copy could be made first, so it was left as it is. Free some disk space and start again. ${e instanceof Error ? e.message : e}`)
      }
    }
    const summary = sqlite.transaction(() => {
      const s = m.run(sqlite, hooks)
      sqlite.prepare('insert into data_migrations (id, applied_at, summary) values (?, ?, ?)').run(m.id, Date.now(), JSON.stringify(s))
      return s
    }).immediate()
    ran.push({ id: m.id, summary })
    console.log(`Data migration ${m.id} applied: ${JSON.stringify(summary)}`)
  }
  if (ran.length) { try { dropOldCopies(dataDir) } catch { /* no copies folder when nothing needed one */ } }
  return ran
}
