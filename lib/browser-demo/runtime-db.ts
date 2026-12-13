import type { DB } from '../db'
import * as schema from '../db/schema'

let current: DB | undefined
export function installBrowserDatabase(db: DB) { current = db }
export function getDb(): DB {
  if (!current) throw new Error('The demo database is not open')
  return current
}
export function dataStamp() {
  const sqlite = getDb().$client
  if (sqlite.inTransaction) return null
  return `${sqlite.pragma('data_version', { simple: true })}.${sqlite.prepare('select total_changes()').pluck().get()}`
}
export { schema }
