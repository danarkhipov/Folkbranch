import { count } from 'drizzle-orm'
import { OpError } from '../op-error'
import { getDb, schema } from './runtime-db'

export function checkDemoPeople() {
  const maximum = 300
  const n = getDb().select({ n: count() }).from(schema.persons).get()?.n ?? 0
  if (n >= maximum) throw new OpError(403, 'The demo holds up to {n} people: install your own copy to add more.', { n: maximum })
}
