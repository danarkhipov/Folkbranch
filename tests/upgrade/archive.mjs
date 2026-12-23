// Runs INSIDE a release: `export <zip>` writes this release's own "archive copy" (Settings → Data), `restore <zip>` stages a copy
// the way the app does (it is put in place at the next start). Env: TAG_DIR, DATA_DIR.
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'

const load = (p) => import(path.join(process.env.TAG_DIR, p))
const [mode, zip] = process.argv.slice(2)
const { getDb } = await load('lib/db/index.ts')
if (mode === 'export') {
  const archive = await load('lib/ops/archive.ts')
  getDb()
  const { stream } = await archive.archiveStream({ userId: 'u-owner', name: 'Ольга', role: 'owner', personId: null })
  await pipeline(stream, fs.createWriteStream(zip))
  console.log('\nARCHIVE ' + JSON.stringify({ bytes: fs.statSync(zip).size }))
} else if (mode === 'restore') {
  const archive = await load('lib/ops/archive.ts')
  const report = await archive.stageRestore(zip)
  console.log('\nARCHIVE ' + JSON.stringify({ staged: true, report }))
}
else if (mode === 'gedcom-import') {
  // the file an OLD release exported, imported by this one: into an empty folder ('add') or over the same family ('merge')
  const g = await load('lib/ops/gedcom.ts')
  const sqlite = getDb().$client
  const n = (t) => sqlite.prepare(`select count(*) c from ${t}`).get().c
  const before = { persons: n('persons'), unions: n('unions'), parentChild: n('parent_child'), pages: n('pages') }
  let error = null
  try { g.importGedcom({ userId: 'u-owner', name: 'Ольга', role: 'owner', personId: null }, fs.readFileSync(zip, 'utf8'), process.argv[5] ?? 'add') } catch (e) { error = String(e?.message ?? e).slice(0, 200) }
  console.log('\nARCHIVE ' + JSON.stringify({ before, after: { persons: n('persons'), unions: n('unions'), parentChild: n('parent_child'), pages: n('pages') }, error }))
}
process.exit(0)
