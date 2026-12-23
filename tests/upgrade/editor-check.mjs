// Check editor.mjs evidence, including what a rolled-back application read.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import Database from 'better-sqlite3'
import { MARKERS } from '../../lib/genogram-catalogue.ts'
import { TIES } from '../../lib/genogram-ties-catalogue.ts'
import { sha } from './lib.mjs'
import { isDeepStrictEqual } from 'node:util'

const ru = JSON.parse(fs.readFileSync(new URL('../../locales/ru.json', import.meta.url)))
const labels = list => new Map(list.map(m => [m.id, ru[m.label] || m.label]))
const markers = labels(MARKERS)
markers.set('own-saint', 'Святой человек')
markers.set('own-dacha', 'Дача')
const tieLabels = labels(TIES)

function compare(a, b, key, errors) {
  if (typeof a === 'string' && b?.type === 'tableCell') b = b.content.map(c => c.text).join('')
  if (Array.isArray(a) && (!Array.isArray(b) || a.length !== b.length)) errors.push(key + '.length')
  if (a && typeof a === 'object') {
    if (!b || typeof b !== 'object') { errors.push(key); return }
    for (const [k, v] of Object.entries(a)) compare(v, b?.[k], key + '.' + k, errors)
  } else if (a !== b) errors.push(key)
}
if (!process.argv[2]) throw Error('Pass the editor-PORT-after.json files to check')
for (const file of process.argv.slice(2)) {
  const base = file.replace(/-after.json$/, '')
  const before = JSON.parse(fs.readFileSync(base + '-before.json'))
  const { people, pages, results, expected, ties } = JSON.parse(fs.readFileSync(file))
  const errors = []
  if (!results.length || (expected && expected !== results.length)) errors.push('incomplete run')
  if (!isDeepStrictEqual(before.ties, ties)) errors.push('ties')
  const cards = results.filter(r => r.card)
  if (people.length !== before.people.length || pages.length !== before.pages.length) errors.push('row count')
  for (const person of before.people) {
    const next = people.find(p => p.id === person.id)
    const r = cards.find(r => r.person === person.id)
    if (r && (r.name !== person.given_name || r.tabs?.length !== 4)) errors.push(person.id + '.DOM')
    if (r?.tabs) {
      for (const m of JSON.parse(person.markers)) if (!r.tabs[1]?.includes(markers.get(m.kind))) errors.push(person.id + '.marker.' + m.kind)
      for (const t of ties ?? []) if (t.a_id === person.id && !r.tabs[1]?.includes(tieLabels.get(t.kind))) errors.push(person.id + '.tie.' + t.kind)
    }
    compare({ ...person, given_name: person.given_name + (r ? 'X' : ''), updated_at: next?.updated_at }, next, person.id, errors)
  }
  for (const page of before.pages) {
    const next = pages.find(p => p.id === page.id)
    const r = results.find(r => r.id === page.id)
    const blocks = JSON.parse(page.content)
    if (r) {
      if (r.reopened === false) errors.push(page.id + '.reopen')
      if (r.error || r.title !== page.title || !r.saved) errors.push(page.id + '.save')
      if (blocks.length) {
        if (!r.loaded || !r.images?.includes(blocks.find(b => b.type === 'image').props.url)) errors.push(page.id + '.photo')
        for (const s of JSON.stringify(blocks).matchAll(/"text":"([^"]+)"/gu)) {
          if (!r.text?.includes(s[1].trim()) && !(s[1] === 'Подробности' && r.html?.includes(s[1]))) errors.push(page.id + '.DOM.' + s[1])
        }
        for (const s of ['Год', 'Место', '1902', 'Кострома', 'Фото / Photo 📷', 'Родственник', 'Метрическая книга', 'война']) if (!r.text?.includes(s)) errors.push(page.id + '.DOM.' + s)
      }
    }
    compare({ ...page, title: page.title + (r ? 'X' : ''), updated_at: next?.updated_at, content: blocks }, { ...next, content: JSON.parse(next.content) }, page.id, errors)
  }
  const bytes = execFileSync('unzip', ['-p', base + '.zip', 'family.db'], { maxBuffer: 50000000 })
  fs.writeFileSync(base + '-zip.db', bytes)
  const zip = new Database(base + '-zip.db')
  for (const [table, rows] of [['persons', people], ['pages', pages]]) {
    if (!isDeepStrictEqual(zip.prepare('select * from ' + table + ' order by rowid').all(), rows)) errors.push('ZIP.' + table)
  }
  zip.close()
  const ged = fs.readFileSync(base + '.ged', 'utf8')
  if (ged.match(/^0 @[^@]+@ INDI/gm)?.length !== people.length || !people.every(p => ged.includes(p.given_name))) errors.push('GEDCOM')
  const back = JSON.parse(fs.readFileSync(base + '-back.log', 'utf8').split('CHECK ').pop())
  const sorted = pages.map(p => [p.id, p.title, JSON.stringify(p.content)]).sort()
  const digest = i => sha(JSON.stringify(sorted.map(r => [r[0], r[i]])))
  if (back.errors.length || !back.write || back.pages.titles !== digest(1) || back.pages.content !== digest(2)) errors.push('rollback')
  console.log(base, cards.length, results.filter(r => r.saved).length, results.filter(r => r.loaded).length, errors.length, [...new Set(errors.map(e => e.replace(/^[\w-]{12}\./, '')))].slice(0, 8))
  if (errors.length) process.exitCode = 1
}
