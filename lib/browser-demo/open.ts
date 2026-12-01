import initSqlite from '@sqlite.org/sqlite-wasm'
import type { MigrationMeta } from 'drizzle-orm/migrator'
import { browserDatabase } from './database'
import { migrateBrowserDatabase } from './migrate'

/** Open one persistent demo database inside a dedicated browser worker. */
export async function openBrowserDatabase(migrations: MigrationMeta[]) {
  const sqlite = await initSqlite()
  // Never clear a pool on startup or on an initialization error: a second tab
  // must not be able to remove the first tab's data.
  const pool = await sqlite.installOpfsSAHPoolVfs({
    name: 'folkbranch-demo',
    directory: '.folkbranch-demo',
    preserveOnInitFailure: true,
  })
  const engine = new pool.OpfsSAHPoolDb('/family.sqlite3')
  try {
    engine.exec('PRAGMA foreign_keys = ON')
    migrateBrowserDatabase(engine, migrations)
    return { db: browserDatabase(engine), close: () => engine.close() }
  } catch (error) {
    engine.close()
    throw error
  }
}
