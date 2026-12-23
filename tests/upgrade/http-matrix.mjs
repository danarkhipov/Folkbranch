#!/usr/bin/env node
// For every snapshot run.mjs kept (OUT/<tag>/snapshot): the real server of each BUILT checkout, one after the other on the same
// copy (the way users go 1.11 → 1.12 → 1.13), through http.mjs.
//   node tests/upgrade/http-matrix.mjs --out OUT --apps A=/path/to/checkoutA,B=/path/to/checkoutB [--tags v1.0.0,v1.9.0] [--port 3840] [--work DIR]
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { repo } from './lib.mjs'

const argv = process.argv.slice(2)
const val = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d }
const OUT = path.resolve(val('--out', '.local/upgrade-matrix'))
const apps = val('--apps', '').split(',').filter(Boolean).map((x) => x.split('='))
const port = Number(val('--port', 3840))
const WORK = path.resolve(val('--work', path.join(OUT, '_http')))
const tags = val('--tags') ? val('--tags').split(',') : fs.readdirSync(OUT).filter((n) => /^v\d/.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
const result = {}
for (const tag of tags) {
  const snap = path.join(OUT, tag, 'snapshot')
  if (!fs.existsSync(snap)) continue
  const dir = path.join(WORK, tag)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.cpSync(snap, dir, { recursive: true })
  fs.rmSync(path.join(dir, 'old-archive-copy.zip'), { force: true })
  result[tag] = {}
  for (const [name, app] of apps) {
    const json = path.join(WORK, `${tag}-${name}.json`)
    const r = spawnSync('node', [path.join(repo, 'tests/upgrade/http.mjs'), '--app', app, '--data', dir, '--port', String(port)], { encoding: 'utf8', timeout: 240_000 })
    let o = null
    try { o = JSON.parse(r.stdout) } catch { /* printed below */ }
    if (o) fs.writeFileSync(json, JSON.stringify(o, null, 1))
    result[tag][name] = o ? { ok: !o.problems.length, problems: o.problems, notes: o.notes, counts: o.counts, pages: o.pages, media: o.media, home: o.home?.status, session: o.session?.status, gedcom: o.gedcom?.indi, startMs: o.start?.ms, build: o.version?.build } : { ok: false, problems: [`no result: ${(r.stderr || r.stdout).slice(-300)}`] }
    console.log(`${tag} ${name}: ${result[tag][name].ok ? 'ok' : 'PROBLEM ' + result[tag][name].problems.join('; ').slice(0, 200)} pages ${o?.pages?.same}/${o?.pages?.total} media ${o?.media?.identicalBytes}/${o?.media?.total} persons ${o?.counts?.persons}`)
  }
  fs.rmSync(dir, { recursive: true, force: true })
}
fs.writeFileSync(path.join(OUT, 'http-summary.json'), JSON.stringify(result, null, 1))
