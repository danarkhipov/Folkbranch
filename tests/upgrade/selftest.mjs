// The comparison must be able to FAIL: take a database, damage a copy of its dump in ways an update could, and see each one reported.
import { dumpDb } from './lib.mjs'
import { compareDumps } from './compare.mjs'
const file = process.argv[2]
const a = dumpDb(file)
const b = structuredClone(a)
const cases = [
  ['a person row removed', (d) => d.persons.rows.shift(), /persons: row .* is gone/],
  ['a page text changed', (d) => { d.pages.rows[0].content = d.pages.rows[0].content + ' ' }, /pages .*\.content/],
  ['a marker list emptied', (d) => { d.persons.rows.find((r) => r.markers && r.markers !== '[]').markers = '[]' }, /persons .*\.markers/],
  ['a table dropped', (d) => { delete d.ties }, /table ties/],
  ['a column dropped', (d) => { d.views.columns = d.views.columns.filter((c) => c !== 'pins') }, /column\(s\) pins/],
  ['an icon turned into text that is not a Lucide name', (d) => { d.pages.rows[0].icon = 'oops' }, /pages .*\.icon/],
  ['a page moved to a wrong parent', (d) => { d.pages.rows.find((r) => r.parent_page_id).parent_page_id = 'zzz' }, /pages .*parent_page_id/],
  ['history text changed beyond icons', (d) => { const r = d.history.rows.find((x) => x.changes.includes('"id":"')); r.changes = r.changes.replace('"id":"', '"id":"Z') }, /history .*\.changes/],
  ['a setting value changed', (d) => { d.settings.rows[0].value = 'x' }, /settings .*\.value/],
]
let bad = 0
for (const [name, mutate, want] of cases) {
  const d = structuredClone(a)
  try { mutate(d) } catch (e) { console.log(`skip  ${name}: ${e.message}`); continue }
  const r = compareDumps(a, d)
  const hit = [...r.lost, ...r.changed].some((x) => want.test(x))
  if (!hit) bad++
  console.log(`${hit ? 'ok   ' : 'MISSED'} ${name}`)
}
console.log(compareDumps(a, b).lost.length === 0 && compareDumps(a, b).changed.length === 0 ? 'ok    identical dumps give no findings' : 'MISSED identical dumps give findings')
process.exit(bad ? 1 : 0)
