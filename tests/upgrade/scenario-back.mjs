#!/usr/bin/env node
// Update with the newer release, use it (markers of its own catalogue go on cards), go back to the older one. Needs a snapshot made by run.mjs.
//   node tests/upgrade/scenario-back.mjs --out OUT --old v1.11.0 --new release/A-final3-1.12.0 [--work DIR]
import fs from 'node:fs'
import path from 'node:path'
import { extractRelease, repo, runIn } from './lib.mjs'

const argv = process.argv.slice(2)
const val = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d }
const OUT = path.resolve(val('--out')), WORK = path.resolve(val('--work', path.join(OUT, '_scenario')))
const [oldRef, newRef] = [val('--old'), val('--new')]
const last = (s) => { const l = (s ?? '').split('\n').reverse().find((x) => x.startsWith('BACK ')); return l ? JSON.parse(l.slice(5)) : null }
const dir = path.join(WORK, 'data')
fs.rmSync(WORK, { recursive: true, force: true })
fs.cpSync(path.join(OUT, oldRef, 'snapshot'), dir, { recursive: true })
const oldTree = extractRelease(oldRef, path.join(WORK, 'old')), newTree = extractRelease(newRef, path.join(WORK, 'new'))
runIn(newTree, 'open.mjs', { DATA_DIR: dir })
const m = last(runIn(newTree, 'back-with-new.mjs', { DATA_DIR: dir }, ['mark']).stdout)
const p = last(runIn(oldTree, 'back-with-new.mjs', { DATA_DIR: dir }, ['probe']).stdout)
console.log(JSON.stringify({ old: oldRef, new: newRef, marked: m, probe: p }, null, 1))
fs.rmSync(WORK, { recursive: true, force: true })
void repo
