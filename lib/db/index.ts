import { databaseStamp } from './data-stamp'
import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { runDataMigrations, type MigrationHooks } from './data-migrations'
import { applyPendingRestore } from './restore'
import { migrateWithCopy } from './safe-migrate'
import * as schema from './schema'
import { perProcess } from '../util/per-process'
import { ArchiveError, isBusy, refuseEmptyDatabase, refuseMissingDatabase, troubleOf } from './trouble'
import type { ArchiveTrouble } from '../archive-trouble'

// Never traced into the build: that would copy the archive into the build output.
export const DATA_DIR = path.resolve(/*turbopackIgnore: true*/ process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.DATA_DIR || './data')
export const MEDIA_DIR = path.join(/*turbopackIgnore: true*/ DATA_DIR, 'media')

function open() {
  // Tests write freely, so they must never reach the real archive.
  if (process.env.VITEST && DATA_DIR === path.resolve(/*turbopackIgnore: true*/ './data')) throw new Error('tests must not open ./data')
  // A container's own disk is wiped on every deploy: without a volume the archive would vanish with the next update.
  if (process.env.RAILWAY_PROJECT_ID && !process.env.RAILWAY_VOLUME_MOUNT_PATH) throw new ArchiveError('no-volume', 'No volume is attached, so nothing would survive a deploy. In Railway, add a volume to this service with the mount path /data.')
  return openAt(DATA_DIR)
}

/** A read-only file opens all the same and fails at the first write, long after the start. */
function refuseUnwritable(dir: string) {
  for (const p of [dir, path.join(/*turbopackIgnore: true*/ dir, 'family.db')]) {
    try {
      fs.accessSync(p, fs.constants.R_OK | fs.constants.W_OK)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    }
  }
}

/** Opens the archive in a folder the way the app starts: a pending restore, schema migrations, then data migrations, each with its copy. */
export function openAt(dir: string, hooks?: MigrationHooks) {
  applyPendingRestore(dir)
  refuseUnwritable(dir)
  // Never an empty archive over existing photos, and no database file is made to find that out.
  refuseMissingDatabase(dir)
  fs.mkdirSync(path.join(/*turbopackIgnore: true*/ dir, 'media'), { recursive: true })
  const sqlite = new Database(path.join(/*turbopackIgnore: true*/ dir, 'family.db'))
  // A failed start is tried again while the server runs, so it leaves no open handle behind.
  try {
    refuseEmptyDatabase(sqlite, dir)
    return prepare(sqlite, dir, hooks)
  } catch (e) {
    sqlite.close()
    throw e
  }
}

function prepare(sqlite: Database.Database, dir: string, hooks?: MigrationHooks) {
  sqlite.pragma('journal_mode = WAL')
  // Each answered save survives a power cut, not only a crash. Writes here are few, so the cost is small.
  sqlite.pragma('synchronous = FULL')
  sqlite.pragma('foreign_keys = ON')
  sqlite.pragma('busy_timeout = 5000')
  // The write-ahead file shrinks back after a big import instead of staying at its largest.
  sqlite.pragma('journal_size_limit = 4194304')
  const db = drizzle(sqlite, { schema })
  const folder = path.resolve(/*turbopackIgnore: true*/ 'drizzle')
  migrateWithCopy(sqlite, db, dir, folder)
  // What stored values mean (an old page icon) is changed here, once, with a copy first: lib/db/data-migrations.ts.
  runDataMigrations(sqlite, dir, folder, hooks)
  // A demo copy's database cannot grow past a size: text has no other limit, and the disk is shared by every copy.
  if (process.env.FOLKBRANCH_DEMO === '1') sqlite.pragma(`max_page_count = ${Math.max(1, Math.floor(((Number(process.env.DEMO_DB_MB) > 0 ? Number(process.env.DEMO_DB_MB) : 100) * 1024 * 1024) / (sqlite.pragma('page_size', { simple: true }) as number)))}`)
  return db
}

export type DB = ReturnType<typeof open>

const g = globalThis as unknown as { __familyDb?: DB; __familyDbFailure?: { at: number; error: unknown }; __familyJournalAppends?: number }
/** A start that failed is not repeated by every request that follows: opening may run migrations. */
const RETRY_AFTER = 3000

/**
 * Where opening the archive stands: not yet opened, migrating, open, or failed (the server answers 503 with Retry-After).
 * One for the process: what starts the server opens the archive, and the routes that are asked are built apart from it.
 */
const opening = perProcess('archive-opening', () => ({ state: 'starting' as 'starting' | 'migrating' | 'ready' | 'failed' }))
export const dbState = () => (g.__familyDb ? 'ready' : opening.state)

export function getDb(): DB {
  if (g.__familyDb) return g.__familyDb
  if (g.__familyDbFailure && Date.now() - g.__familyDbFailure.at < RETRY_AFTER) throw g.__familyDbFailure.error
  opening.state = 'migrating'
  try {
    g.__familyDb = open()
  } catch (e) {
    opening.state = 'failed'
    g.__familyDbFailure = { at: Date.now(), error: e }
    throw e
  }
  opening.state = 'ready'
  return g.__familyDb
}

/** Null when the archive answers; otherwise why it does not. */
export function archiveTrouble(): ArchiveTrouble | null {
  try {
    getDb().$client.prepare('select (select count(*) from settings), (select count(*) from user)').get()
    return null
  } catch (e) {
    // Another process holding the database for a moment is not a broken archive.
    return isBusy(e) ? null : troubleOf(e)
  }
}

/**
 * A statement for this text, made once for the open database and kept. For the statements an import or another long run
 * makes by the thousand: one made anew each time is memory outside the heap that nothing hurries to free. Only for
 * statements whose way of answering is never switched (`raw`, `pluck`) and that are never iterated.
 */
const statements = new WeakMap<object, Map<string, Database.Statement>>()
export function statement(sql: string) {
  const db = getDb().$client
  const known = statements.get(db) ?? statements.set(db, new Map()).get(db)!
  return known.get(sql) ?? known.set(sql, db.prepare(sql)).get(sql)!
}

/** Moves with every write by anyone, so what was read at one stamp is still true at the same stamp. Null inside a transaction, which can still be rolled back. */
export function dataStamp() { return databaseStamp(getDb().$client) }

// Only successful single-row journal inserts can be discounted. Persisting the JSON,
// changing permissions and writes from other connections still invalidate both indexes.
export function appendPageEdit(values: typeof schema.pageYupdates.$inferInsert) {
  const row = getDb().insert(schema.pageYupdates).values(values).returning({ id: schema.pageYupdates.id }).get()
  g.__familyJournalAppends = (g.__familyJournalAppends ?? 0) + 1
  return row
}

export function searchStamp() { return databaseStamp(getDb().$client, g.__familyJournalAppends ?? 0) }

/** Clears what has expired and lets SQLite refresh its plans. Cheap, and rare enough not to matter. */
export function tidyDatabase() {
  // It runs from a timer, where an error nobody catches would stop the server: a busy or full database waits for the next round.
  try {
    const sqlite = getDb().$client
    const now = Date.now()
    sqlite.prepare('delete from session where expires_at < ?').run(now)
    sqlite.prepare('delete from verification where expires_at < ?').run(now)
    // Receipts of the sync engine (lib/sync-server/push.ts): a month is far longer than any page keeps a change unsent.
    sqlite.prepare('delete from sync_receipts where at < ?').run(now - 30 * 24 * 3600 * 1000)
    sqlite.pragma('optimize')
  } catch (e) {
    console.error('Tidying the database failed:', e)
  }
}

export { schema }
