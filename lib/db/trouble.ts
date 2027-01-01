// Which reason is behind an error of opening the archive (the words for it: lib/archive-trouble.ts), and the one check that
// must come before opening: an empty database beside existing photos is not a new archive.
import fs from 'node:fs'
import path from 'node:path'
import type { Database } from 'better-sqlite3'
import type { ArchiveTrouble } from '../archive-trouble'

/** Told apart by its field, not by its class: the server's bundles each hold a copy of this file, and the error is shared. */
export class ArchiveError extends Error {
  readonly archiveTrouble: ArchiveTrouble
  constructor(archiveTrouble: ArchiveTrouble, message: string) { super(message); this.archiveTrouble = archiveTrouble }
}

/** The reason behind an error of opening, however deeply it was wrapped. */
export function troubleOf(error: unknown): ArchiveTrouble {
  for (let e = error, depth = 0; e && depth < 5; e = (e as { cause?: unknown }).cause, depth++) {
    const known = (e as { archiveTrouble?: ArchiveTrouble }).archiveTrouble
    if (known) return known
    const code = String((e as { code?: unknown }).code ?? '')
    if (code === 'ENOSPC' || code === 'EDQUOT' || code.startsWith('SQLITE_FULL')) return 'disk-full'
    if (code === 'SQLITE_NOTADB' || code.startsWith('SQLITE_CORRUPT')) return 'damaged'
    if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS' || code.startsWith('SQLITE_CANTOPEN') || code.startsWith('SQLITE_READONLY')) return 'no-access'
  }
  return 'unknown'
}

/** Another process held the database for longer than SQLite waits. Nothing was written; the database is well. */
export function isBusy(error: unknown) {
  for (let e = error, depth = 0; e && depth < 5; e = (e as { cause?: unknown }).cause, depth++) {
    if (String((e as { code?: unknown }).code ?? '').startsWith('SQLITE_BUSY')) return true
  }
  return false
}

/** The names this app gives the files of a photo, a document or a recording (lib/ops/media.ts). */
const STORED = /\.(orig|medium|thumb|file|voice)(\.[a-z0-9]+)?$/

function holdsPhotos(dir: string) {
  return ['media', 'media-orphans'].some((name) => {
    try {
      return fs.readdirSync(path.join(/*turbopackIgnore: true*/ dir, name)).some((f) => STORED.test(f))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false
      throw e
    }
  })
}

const emptied = () => new ArchiveError('empty-database', 'The database is empty or missing, but the data folder holds photos. An empty archive was not created over them.')

/** Before the database file is opened, so that none is created. */
export function refuseMissingDatabase(dir: string) {
  let size = 0
  try {
    size = fs.statSync(path.join(/*turbopackIgnore: true*/ dir, 'family.db')).size
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
  }
  if (!size && holdsPhotos(dir)) throw emptied()
}

/** A database with no account, no person and no photo record: new, or put there in place of the family's own. */
export function refuseEmptyDatabase(sqlite: Database, dir: string) {
  const tables = new Set(sqlite.prepare("select name from sqlite_master where type = 'table'").pluck().all())
  const empty = ['user', 'persons', 'media'].every((t) => !tables.has(t) || !sqlite.prepare(`select 1 from "${t}" limit 1`).get())
  if (empty && holdsPhotos(dir)) throw emptied()
}
