// Runs INSIDE a release: tries to undo, one at a time, the oldest and newest undoable entries of the history the folder holds, each
// inside a transaction that is rolled back, and prints what each answered. Run in the OLD release on the old data and in the NEW one
// on the updated copy: whatever the old release could take back, the new one must too (a "restore this point" works the same way).
import path from 'node:path'
const load = (p) => import(path.join(process.env.TAG_DIR, p))
const { getDb } = await load('lib/db/index.ts')
const core = await load('lib/ops/core.ts')
const sqlite = getDb().$client
const owner = { userId: 'u-owner', name: 'Ольга Соколова', role: 'owner', personId: null }
const rows = sqlite.prepare('select id from history where undone_at is null and undo_of is null order by at asc, rowid asc').all().map((r) => r.id)
const pickIds = [...new Set([...rows.slice(0, 20), ...rows.slice(-20)])]
const result = {}
for (const id of pickIds) {
  sqlite.exec('begin')
  try { core.undo(owner, id, 'probe'); result[id] = 'ok' } catch (e) { result[id] = `err:${e?.status ?? ''}:${String(e?.message ?? e).slice(0, 60)}` }
  sqlite.exec('rollback')
}
console.log('\nUNDO ' + JSON.stringify(result))
process.exit(0)
