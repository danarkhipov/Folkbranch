import initSqlite from '@sqlite.org/sqlite-wasm'
import type { MigrationMeta } from 'drizzle-orm/migrator'
import { browserDatabase } from './database'
import { migrateBrowserDatabase } from './migrate'
import { saveSeedMedia } from './media-pack'

/** Open one persistent demo database inside a dedicated browser worker. */
export async function openBrowserDatabase(migrations: MigrationMeta[], seed?: () => Promise<{ database: ArrayBuffer; media: ArrayBuffer }>) {
  const sqlite = await initSqlite()
  // Never clear a pool on startup or on an initialization error: a second tab
  // must not be able to remove the first tab's data.
  const pool = await sqlite.installOpfsSAHPoolVfs({
    name: 'folkbranch-demo',
    directory: '.folkbranch-demo',
    preserveOnInitFailure: true,
  })
  const filename = '/family.sqlite3'
  // Import only into a new pool. Never overwrite a visitor's existing archive.
  if (seed && !pool.getFileNames().includes(filename)) {
    const initial = await seed()
    await saveSeedMedia(initial.media)
    await pool.importDb(filename, initial.database)
  }
  const engine = new pool.OpfsSAHPoolDb(filename)
  try {
    engine.exec('PRAGMA foreign_keys = ON')
    migrateBrowserDatabase(engine, migrations)
    return { db: browserDatabase(engine), close: () => engine.close() }
  } catch (error) {
    engine.close()
    throw error
  }
}
