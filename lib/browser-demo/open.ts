import initSqlite from '@sqlite.org/sqlite-wasm'
import type { MigrationMeta } from 'drizzle-orm/migrator'
import { browserDatabase } from './database'
import { migrateBrowserDatabase } from './migrate'
import { saveSeedMedia } from './media-pack'
import { acquireDemoLock } from './lock'

/** Open one persistent demo database inside a dedicated browser worker. */
export async function openBrowserDatabase(migrations: MigrationMeta[], seed?: () => Promise<{ database: ArrayBuffer; media: ArrayBuffer }>) {
  const release = await acquireDemoLock()
  try {
    return await openExclusive(migrations, seed, release)
  } catch (error) {
    release()
    throw error
  }
}

async function openExclusive(migrations: MigrationMeta[], seed: (() => Promise<{ database: ArrayBuffer; media: ArrayBuffer }>) | undefined, release: () => void) {
  const sqlite = await initSqlite()
  // Never clear a pool on startup or on an initialization error: a second tab
  // must not be able to remove the first tab's data.
  const pool = await sqlite.installOpfsSAHPoolVfs({
    name: 'folkbranch-demo',
    directory: '.folkbranch-demo',
    preserveOnInitFailure: true,
  })
  const filename = '/family.sqlite3'
  let engine: InstanceType<typeof pool.OpfsSAHPoolDb> | undefined
  try {
    // Import only into a new pool. Never overwrite a visitor's existing archive.
    if (seed && !pool.getFileNames().includes(filename)) {
      const initial = await seed()
      await saveSeedMedia(initial.media)
      await pool.importDb(filename, initial.database)
    }
    engine = new pool.OpfsSAHPoolDb(filename)
    engine.exec('PRAGMA foreign_keys = ON')
    migrateBrowserDatabase(engine, migrations)
    const opened = engine
    return { db: browserDatabase(opened), close: () => { try { opened.close(); pool.pauseVfs() } finally { release() } } }
  } catch (error) {
    engine?.close()
    // Release exclusive OPFS handles without deleting a visitor's files.
    try { pool.pauseVfs() } catch { /* The worker will release its handles when terminated. */ }
    throw error
  }
}
