import type { Database as WasmDatabase } from '@sqlite.org/sqlite-wasm'
import type { MigrationMeta } from 'drizzle-orm/migrator'

/** Apply the same ordered migration bundle and journal format as Drizzle's SQLite migrator. */
export function migrateBrowserDatabase(db: WasmDatabase, migrations: MigrationMeta[]) {
  db.exec('CREATE TABLE IF NOT EXISTS __drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)')
  // An older or different build must never operate on an archive whose schema
  // it does not understand, even when the newest timestamp happens to match.
  const applied = db.exec({ sql: 'SELECT hash, created_at FROM __drizzle_migrations', rowMode: 'array', returnValue: 'resultRows' })
  const known = new Map(migrations.map((migration) => [migration.hash, migration.folderMillis]))
  const seen = new Set<string>()
  if (applied.some(([hash, timestamp]) => {
    if (typeof hash !== 'string' || !known.has(hash) || seen.has(hash) || Number(timestamp) !== known.get(hash)) return true
    seen.add(hash)
    return false
  })) throw new Error('This demo was created by a newer or incompatible version. Open it in that version to recover your data.')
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
