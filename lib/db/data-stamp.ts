import type { DB } from './index'

/** A stamp changes after local or other-connection writes; a transaction may still roll back. */
export function databaseStamp(sqlite: DB['$client']) {
  if (sqlite.inTransaction) return null
  return `${sqlite.pragma('data_version', { simple: true })}.${sqlite.prepare('select total_changes()').pluck().get()}`
}
