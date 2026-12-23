// Runs INSIDE a release (old for a rollback, new after an update): opens the data folder the way the app does and reads it back
// through that release's own operations, as owner and as a reader. Prints one JSON object on the last line. Env: TAG_DIR, DATA_DIR.
// With --write it also makes a person and a page, to see that the release can still WRITE to the folder (a rolled-back app).
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

const load = (p) => import(path.join(process.env.TAG_DIR, p))
const out = { errors: [] }
const sha = (s) => createHash('sha256').update(s).digest('hex')
const tryit = async (name, fn) => { try { out[name] = await fn() } catch (e) { if (e?.code === 'ERR_MODULE_NOT_FOUND') out[name] = 'n/a (release has no such module)'; else out.errors.push(`${name}: ${e?.message ?? e}`) } }
const owner = { userId: 'u-owner', name: 'Ольга Соколова', role: 'owner', personId: null }
const reader = { userId: 'u-reader', name: 'Мика', role: 'reader', personId: null }

const { getDb } = await load('lib/db/index.ts')
const db = getDb()
const sqlite = db.$client
const people = await load('lib/ops/people.ts')
const pages = await load('lib/ops/pages.ts')

const markerCount = (g) => (g.persons ?? []).reduce((n, p) => n + (Array.isArray(p.markers) ? p.markers.length : 0), 0)
await tryit('graph', () => {
  const g = people.getGraph(owner)
  const r = people.getGraph(reader)
  const lens = (x) => Object.fromEntries(Object.entries(x).filter(([k, v]) => Array.isArray(v) && ['persons', 'parentChild', 'unions', 'ties'].includes(k)).map(([k, v]) => [k, v.length]))
  out.graphIds = (g.persons ?? g.people ?? []).map((p) => p.id).sort()
  out.markers = { owner: markerCount(g), reader: markerCount(r) }
  return { owner: lens(g), reader: lens(r) }
})
await tryit('pages', () => {
  const rows = []
  for (const id of out.graphIds ?? []) for (const m of pages.listPages(owner, id)) {
    const p = pages.getPage(owner, m.id)
    rows.push([m.id, p.title, JSON.stringify(p.content)])
  }
  rows.sort()
  return { count: rows.length, titles: sha(JSON.stringify(rows.map((r) => [r[0], r[1]]))), content: sha(JSON.stringify(rows.map((r) => [r[0], r[2]]))) }
})
await tryit('stories', async () => { const m = await load('lib/ops/stories.ts'); const seen = new Set(); for (const id of out.graphIds ?? []) for (const s of m.listStories(owner, id)) seen.add(s.id); return [...seen].sort() })
await tryit('media', () => ({ rows: sqlite.prepare('select count(*) c from media').get().c, files: fs.readdirSync(path.join(process.env.DATA_DIR, 'media')).length }))
await tryit('gedcom', async () => { const m = await load('lib/ops/gedcom.ts'); const text = m.exportGedcom(owner, false); if (process.env.GEDCOM_OUT) fs.writeFileSync(process.env.GEDCOM_OUT, text); return { bytes: text.length, indi: (text.match(/^0 @[^@]+@ INDI/gm) ?? []).length, fam: (text.match(/^0 @[^@]+@ FAM/gm) ?? []).length } })
await tryit('migrations', () => sqlite.prepare('select count(*) c from __drizzle_migrations').get().c)
await tryit('dataMigrations', () => (sqlite.prepare("select 1 from sqlite_master where name = 'data_migrations'").get() ? sqlite.prepare('select id, summary from data_migrations order by id').all() : null))
if (process.argv.includes('--write')) {
  await tryit('write', () => {
    const p = people.createPerson(owner, { givenName: 'Новый', surname: 'Человек', birthDate: '2001' })
    const pg = pages.createPage(owner, { personId: p.id, title: 'Страница после отката', icon: '📖', content: [{ id: 'z', type: 'paragraph', props: {}, content: [{ type: 'text', text: 'ok', styles: {} }], children: [] }] })
    pages.updatePage(owner, pg.id, { title: 'Страница после отката 2' })
    const first = sqlite.prepare('select id, person_id from pages where person_id != ? order by id limit 1').get(p.id)
    pages.updatePage(owner, first.id, { title: 'Правка старой страницы после отката' })
    return { person: p.id, page: pg.id }
  })
}
sqlite.pragma('wal_checkpoint(TRUNCATE)')
sqlite.close()
console.log('\nCHECK ' + JSON.stringify(out))
process.exit(0)
