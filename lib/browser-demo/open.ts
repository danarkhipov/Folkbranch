import initSqlite from '@sqlite.org/sqlite-wasm'
import type { MigrationMeta } from 'drizzle-orm/migrator'
import { browserDatabase } from './database'
import { migrateBrowserDatabase } from './migrate'
import { activateTemporaryUploads } from './user-media'
import { activateTemporaryMedia, saveSeedMedia } from './media-pack'
import { acquireDemoLock } from './lock'

/** Open one temporary or persistent demo database inside a dedicated browser worker. */
export async function openBrowserDatabase(migrations: MigrationMeta[], seed?: () => Promise<{ database: ArrayBuffer; media: ArrayBuffer }>, temporary?: string) {
  if (temporary && seed) {
    // This worker owns only an in-memory demo. Avoid booting both OPFS proxy
    // workers, which otherwise require two more network requests even offline.
    Object.assign(globalThis, { sqlite3ApiConfig: { disable: { vfs: { opfs: true, 'opfs-wl': true, 'opfs-sahpool': true } } } })
    const [sqlite, initial] = await Promise.all([initSqlite(), seed()])
    const engine = new sqlite.oo1.DB(':memory:')
    try {
      // The seed is a standalone backup. An in-memory database cannot open a WAL file.
      const bytes = new Uint8Array(initial.database)
      bytes[18] = bytes[19] = 1
      const ptr = sqlite.wasm.allocFromTypedArray(bytes)
      const { capi } = sqlite
      const result = capi.sqlite3_deserialize(engine.pointer!, 'main', ptr, bytes.length, bytes.length,
        capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE)
      if (result !== 0) throw new Error('Could not load the demo archive')
      engine.exec('PRAGMA foreign_keys = ON')
      migrateBrowserDatabase(engine, migrations)
      activateTemporaryMedia(initial.media, temporary)
      activateTemporaryUploads()
      return { db: browserDatabase(engine), close: () => engine.close() }
    } catch (error) {
      engine.close()
      throw error
    }
  }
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
