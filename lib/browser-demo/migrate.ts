import type { Database as WasmDatabase } from '@sqlite.org/sqlite-wasm'
import type { MigrationMeta } from 'drizzle-orm/migrator'

/** Apply the same ordered migration bundle and journal format as Drizzle's SQLite migrator. */
export function migrateBrowserDatabase(db: WasmDatabase, migrations: MigrationMeta[]) {
  db.exec('CREATE TABLE IF NOT EXISTS __drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)')
  const last = db.selectValue('SELECT created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 1')
  const stamp = last == null ? null : Number(last)
  db.exec('BEGIN')
  try {
    for (const migration of migrations) {
      // Drizzle compares every entry with the last applied timestamp as it was
      // before the transaction, including historically out-of-order entries.
      if (stamp !== null && stamp >= migration.folderMillis) continue
      for (const statement of migration.sql) db.exec(statement)
      const insert = db.prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)')
      try { insert.bind([migration.hash, migration.folderMillis]).step() } finally { insert.finalize() }
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
