// Going back to an older release AFTER the newer one was used: `mark` (in the newer release) puts markers of its own catalogue on
// two cards; `probe` (in the older release) reads the family and tries to change those cards. Env: TAG_DIR, DATA_DIR.
import path from 'node:path'
const load = (p) => import(path.join(process.env.TAG_DIR, p))
const owner = { userId: 'u-owner', name: 'Ольга', role: 'owner', personId: null }
const reader = { userId: 'u-reader', name: 'Мика', role: 'reader', personId: null }
const { getDb } = await load('lib/db/index.ts')
const sqlite = getDb().$client
const people = await load('lib/ops/people.ts')
const gedcom = await load('lib/ops/gedcom.ts')
const out = {}
const first = sqlite.prepare("select id, markers from persons where markers != '[]' order by id limit 2").all()
if (process.argv[2] === 'mark') {
  for (const [i, p] of first.entries()) {
    const list = JSON.parse(p.markers)
    list.push({ id: `mk-back-${i}`, kind: i ? 'jehovahs-witness' : 'orthodox', note: 'added by the newer release', from: '', to: '', source: '', certainty: 'family' })
    sqlite.prepare('update persons set markers = ? where id = ?').run(JSON.stringify(list), p.id)
  }
  out.marked = first.length
} else {
  const step = (name, fn) => { try { out[name] = fn() ?? 'ok' } catch (e) { out[name] = `refused ${e?.status ?? ''}: ${String(e?.message ?? e).slice(0, 110)}` } }
  step('graph (owner)', () => `${people.getGraph(owner).persons.length} people`)
  step('graph (reader)', () => `${people.getGraph(reader).persons.length} people`)
  const p = people.findPerson(owner, first[0].id)
  step('rename the card that has an unknown marker', () => { people.updatePerson(owner, first[0].id, { givenName: 'Переименован' }) })
  step('save the same markers back', () => { people.updatePerson(owner, first[0].id, { markers: p.markers }) })
  step('change the card with the second unknown marker (name)', () => { people.updatePerson(owner, first[1].id, { givenName: 'Другое имя' }) })
  out['stored after those edits'] = first.map((x) => JSON.parse(sqlite.prepare('select markers from persons where id = ?').get(x.id).markers).filter((m) => m.id.startsWith('mk-back')).map((m) => m.kind).join(',') || 'LOST')
  step('gedcom export', () => `${gedcom.exportGedcom(owner, false).length} bytes`)
}
console.log('\nBACK ' + JSON.stringify(out))
process.exit(0)
