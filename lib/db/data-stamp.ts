import type Database from 'better-sqlite3'

/** A stamp changes after local or other-connection writes; a transaction may still roll back. */
export function databaseStamp(sqlite: Database.Database) {
  if (sqlite.inTransaction) return null
  return `${sqlite.pragma('data_version', { simple: true })}.${sqlite.prepare('select total_changes()').pluck().get()}`
}
