// Runs INSIDE a release: opens DATA_DIR the way a start does (pending restore, schema migrations, data migrations) and closes it.
import path from 'node:path'
const { openAt } = await import(path.join(process.env.TAG_DIR, 'lib/db/index.ts'))
const t = Date.now()
const db = openAt(process.env.DATA_DIR)
db.$client.pragma('wal_checkpoint(TRUNCATE)')
db.$client.close()
console.log('\nOPEN ' + JSON.stringify({ ms: Date.now() - t }))
process.exit(0)
