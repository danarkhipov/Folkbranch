import { databaseStamp } from '../db/data-stamp'
import type { DB } from '../db'
import * as schema from '../db/schema'

let current: DB | undefined
export function installBrowserDatabase(db: DB) { current = db }
export function getDb(): DB {
  if (!current) throw new Error('The demo database is not open')
  return current
}
export function dataStamp() { return databaseStamp(getDb().$client) }
export const searchStamp = dataStamp
export { schema }
