#!/usr/bin/env node
// Marker and relationship-line catalogues of an old release against the targets: every id still there (cards hold them), which
// moved to another group, which are new; the old groups that no longer exist (a custom marker kind may still name one).
//   node tests/upgrade/catalogue-compare.mjs v1.10.0 v1.11.0 release/A-final3-1.12.0 release/B-final3-1.13.0 [--work DIR]
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { extractRelease, runIn } from './lib.mjs'

const wi = process.argv.indexOf('--work')
const work = wi >= 0 ? path.resolve(process.argv[wi + 1]) : fs.mkdtempSync(path.join(os.tmpdir(), 'catalogue-'))
const args = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--work')
const get = (ref) => {
  const tree = extractRelease(ref, path.join(work, 'cat-' + ref.replace(/[^\w.-]/g, '_')))
  const r = runIn(tree, 'catalogue.mjs', {})
  const l = r.stdout.split('\n').find((x) => x.startsWith('CATALOGUE '))
  return l ? JSON.parse(l.slice(10)) : null
}
const [oldRef, ...rest] = args
const old = get(oldRef)
const out = {}
for (const ref of rest) {
  const n = get(ref)
  if (!old || !n) { out[ref] = { error: 'catalogue not readable' }; continue }
  const nm = new Map(n.markers.map((m) => [m.id, m]))
  const nt = new Map(n.ties.map((m) => [m.id, m]))
  out[ref] = {
    markers: { was: old.markers.length, now: n.markers.length },
    lost: old.markers.filter((m) => !nm.has(m.id)).map((m) => m.id),
    moved: old.markers.filter((m) => nm.has(m.id) && nm.get(m.id).category !== m.category).map((m) => `${m.id}: ${m.category} → ${nm.get(m.id).category}`),
    visibilityChanged: old.markers.filter((m) => nm.has(m.id) && (nm.get(m.id).sensitive !== m.sensitive || nm.get(m.id).sensitiveWhileLiving !== m.sensitiveWhileLiving || nm.get(m.id).editorsOnly !== m.editorsOnly || nm.get(m.id).optIn !== m.optIn)).map((m) => `${m.id}: sensitive ${m.sensitive}→${nm.get(m.id).sensitive}, whileLiving ${m.sensitiveWhileLiving}→${nm.get(m.id).sensitiveWhileLiving}, editorsOnly ${m.editorsOnly}→${nm.get(m.id).editorsOnly}, optIn ${m.optIn}→${nm.get(m.id).optIn}`),
    newGroups: n.categories.filter((c) => !old.categories.some((o) => o.id === c.id)).map((c) => c.id),
    goneGroups: old.categories.filter((c) => !n.categories.some((o) => o.id === c.id)).map((c) => c.id),
    renamedGroups: old.categories.filter((c) => n.categories.some((o) => o.id === c.id && o.label !== c.label)).map((c) => `${c.id}: "${c.label}" → "${n.categories.find((o) => o.id === c.id).label}"`),
    ties: { was: old.ties.length, now: n.ties.length, lost: old.ties.filter((m) => !nt.has(m.id)).map((m) => m.id), moved: old.ties.filter((m) => nt.has(m.id) && nt.get(m.id).category !== m.category).map((m) => m.id) },
  }
}
console.log(JSON.stringify(out, null, 1))
