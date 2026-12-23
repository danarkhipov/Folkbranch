#!/usr/bin/env node
// Turns OUT/summary.json (run.mjs) and OUT/http-summary.json (http-matrix.mjs) into one table, version × target.
//   node tests/upgrade/report.mjs OUT > table.md
import fs from 'node:fs'
import path from 'node:path'

const OUT = path.resolve(process.argv[2] ?? '.local/upgrade-matrix')
const sum = JSON.parse(fs.readFileSync(path.join(OUT, 'summary.json'), 'utf8'))
const http = fs.existsSync(path.join(OUT, 'http-summary.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'http-summary.json'), 'utf8')) : {}
const short = (t) => (/A-/.test(t) ? 'A' : /B-/.test(t) ? 'B' : t)
const cell = (R, h) => {
  const r = R?.chained?.open === 'ok' || !R?.direct ? R?.chained ?? R?.direct : R.direct
  if (!r) return 'no result'
  if (r.open !== 'ok') return 'NOT OPEN'
  const bad = []
  if (r.lost?.length) bad.push(`lost ${r.lost.length}`)
  if (r.changed?.length) bad.push(`changed ${r.changed.length}`)
  const reads = (r.readDiffers ?? []).filter((x) => x.k !== 'undo')
  if (reads.length) bad.push(`reads differ: ${reads.map((x) => x.k).join(',')}`)
  if (h && !h.ok) bad.push('http: ' + h.problems[0]?.slice(0, 60))
  if (bad.length) return bad.join('; ')
  const n = Object.values(r.expected ?? {}).reduce((a, b) => a + b, 0)
  return n ? `intact, ${n} expected changes` : 'intact'
}
console.log('| from | ' + Object.keys(Object.values(sum)[0]?.targets ?? {}).map(short).join(' | ') + ' | back (old app on updated data) | restore old copy | undo | GEDCOM from old |')
console.log('|---|' + '---|'.repeat(Object.keys(Object.values(sum)[0]?.targets ?? {}).length + 4))
for (const [tag, r] of Object.entries(sum)) {
  if (r.seed && !r.targets) { console.log(`| ${tag} | seed failed: ${JSON.stringify(r.seed).slice(0, 100)} |`); continue }
  const ts = Object.entries(r.targets)
  const back = ts.map(([, R]) => (R.rollback ? ((R.rollback.errors ?? []).every((e) => (r.oldCheck?.errors ?? []).includes(e)) && R.rollback.write === 'ok' && !R.rollback.lost?.length ? 'ok' : 'PROBLEM') : 'n/a')).join('/')
  const rest = ts.map(([, R]) => (R.restoreOld ? (R.restoreOld.error ? 'FAILED' : R.restoreOld.lost?.length || R.restoreOld.changed?.length ? 'PROBLEM' : 'ok') : 'n/a (no archive copy then)')).join('/')
  const undo = ts.map(([, R]) => { const u = (R.chained ?? R.direct)?.undo; return u ? (u.regress.length ? `${u.regress.length} refused` : 'ok') : 'n/a' }).join('/')
  // a GEDCOM file the old release wrote, imported by the target: the same answer the old release gives (a refusal it gives too is not a regression)
  const ged = ts.map(([, R]) => { const g = R.gedcomFromOld; if (!g) return 'n/a'; const b = g.oldReleaseIntoEmpty; const same = g.intoEmpty?.persons === (b?.persons ?? g.expectedPersons) && (g.intoEmpty?.error ?? null) === (b?.error ?? null) && g.mergedOverSame?.after === g.mergedOverSame?.oldReleaseGives; return same ? (b?.error ? 'same as old (refused)' : 'ok') : 'DIFFERS' }).join('/')
  console.log(`| ${tag} | ${ts.map(([t, R]) => cell(R, http[tag]?.[short(t)])).join(' | ')} | ${back} | ${rest} | ${undo} | ${ged} |`)
}
