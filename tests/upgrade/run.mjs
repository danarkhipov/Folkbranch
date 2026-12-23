#!/usr/bin/env node
// Upgrade matrix: for each old release, "seed with its own code → update to each target → compare", plus going back and restoring.
//
//   node tests/upgrade/run.mjs --from v1.0.0,v1.9.0,v1.11.0 --to release/A-final3-1.12.0,release/B-final3-1.13.0 [--out DIR] [--work DIR]
//   node tests/upgrade/run.mjs --from all --to HEAD         every tag v*.*.* in this clone; the current checkout as the target
//
// For each `from` tag (all of it runs on invented data; nothing real is read):
//   1  seed       the tag is extracted with `git archive`, its OWN code writes a family (seed.mjs); that is the snapshot and, as
//                 neutral JSON, the golden dump; the tag's own reads (check.mjs) and its own archive copy (the zip) are kept
//   2  update     a COPY of the snapshot is opened by each target the way a start does (migrations); the first target gets the
//                 snapshot, each next one the result of the one before (1.11 → 1.12 → 1.13), and every target also gets it directly
//   3  compare    dump vs golden (compare.mjs): lost / changed / expected; media and other files by hash; the target's own reads
//                 (counts, every page's text, GEDCOM) against the old release's
//   4  back       the updated copy opened again by the OLD release (check.mjs --write: it can read and write)
//   5  restore    the old release's archive copy staged and restored by each target (stageRestore + start), then compared
//   6  forward    a target's own archive copy restored by the old release (refusal as "newer version" is the expected answer) and by
//                 the next target
// The report goes to OUT/<tag>/result.json and OUT/summary.json. Snapshots (family.db, media, the zip) are kept in OUT/<tag>/snapshot.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { dumpDb, extractRelease, fileTree, repo, runIn } from './lib.mjs'
import { compareDumps } from './compare.mjs'

const argv = process.argv.slice(2)
const val = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d }
const OUT = path.resolve(val('--out', path.join(repo, '.local/upgrade-matrix')))
const WORK = path.resolve(val('--work', path.join(OUT, '_work')))
const targets = val('--to', 'HEAD').split(',')
const tagList = () => spawnSync('git', ['tag', '--list', 'v*.*.*'], { cwd: repo, encoding: 'utf8' }).stdout.split('\n').filter(Boolean).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
const froms = val('--from', 'v1.11.0') === 'all' ? tagList() : val('--from', 'v1.11.0').split(',')
const KEEP_WORK = argv.includes('--keep-work')
fs.mkdirSync(OUT, { recursive: true })
fs.mkdirSync(WORK, { recursive: true })

const cp = (a, b) => { fs.rmSync(b, { recursive: true, force: true }); fs.cpSync(a, b, { recursive: true }) }
const lastJson = (s, key) => { const l = (s ?? '').split('\n').reverse().find((x) => x.startsWith(key + ' ')); return l ? JSON.parse(l.slice(key.length + 1)) : null }
const treeOf = (ref) => extractRelease(ref, path.join(WORK, 'trees', ref.replace(/[^\w.-]/g, '_')))
const slug = (r) => r.replace(/[^\w.-]/g, '_')
const brief = (r) => { if (r.status === 0) return 'ok'; const t = (r.stderr || '') + (r.stdout || ''); const e = t.match(/^\w*Error: .*$/m); return `FAILED: ${(e ? e[0] : t.split('\n').filter(Boolean).slice(-3).join(' | ')).slice(0, 300)}` }

/** A fresh copy of a data folder, as a user's folder would be before an update. */
const copyData = (from, to) => { cp(from, to); for (const f of ['family.db-wal', 'family.db-shm']) fs.rmSync(path.join(to, f), { force: true }) }

function open(tree, dir) {
  const r = runIn(tree, 'open.mjs', { DATA_DIR: dir })
  return { ok: r.status === 0, log: (r.stdout + r.stderr).split('\n').filter((l) => /migration|Applied|restored|error|Error/i.test(l)).join('\n'), err: r.status === 0 ? '' : brief(r) }
}
function verdict(cmp, files, checkOld, checkNew) {
  const checks = []
  if (checkNew) {
    for (const k of ['graph', 'pages', 'stories', 'media', 'gedcom']) {
      const sub = (o, ref) => (o && ref && typeof o === 'object' && typeof ref === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(ref).filter((x) => x in o).map((x) => [x, sub(o[x], ref[x])])) : o)
      if (typeof checkOld?.[k] === 'string' || checkOld?.[k] === undefined) continue // the old release could not answer this one: nothing to hold the new one to
      const g = (o) => (k === 'gedcom' && o && typeof o === 'object' ? { indi: o.indi, fam: o.fam } : o)
      const a = JSON.stringify(g(checkOld?.[k])), b = JSON.stringify(g(sub(checkNew[k], checkOld?.[k])))
      if (a !== b) checks.push({ k, old: checkOld?.[k], new: checkNew[k] })
    }
    if (checkOld?.markers && checkNew.markers && checkOld.markers.owner !== checkNew.markers.owner) checks.push({ k: 'markers (owner sees)', old: checkOld.markers, new: checkNew.markers })
    if (checkNew.errors?.length) checks.push({ k: 'errors', new: checkNew.errors })
  }
  return { lost: cmp.lost, changed: cmp.changed, expected: cmp.expected, added: cmp.added, filesDiffer: files, readDiffers: checks }
}
const filesDiff = (a, b) => { const out = []; for (const k of Object.keys(a)) if (!(k in b)) out.push(`${k}: gone`); else if (a[k] !== b[k]) out.push(`${k}: changed`); return out }

const summary = {}
for (const tag of froms) {
  const res = { tag, targets: {} }
  const T = path.join(OUT, slug(tag))
  const snap = path.join(T, 'snapshot')
  const w = path.join(WORK, slug(tag))
  fs.rmSync(T, { recursive: true, force: true }); fs.mkdirSync(snap, { recursive: true }); fs.rmSync(w, { recursive: true, force: true }); fs.mkdirSync(w, { recursive: true })
  const oldTree = treeOf(tag)
  // 1 seed
  const D0 = path.join(w, 'seed'); fs.mkdirSync(D0, { recursive: true })
  const s = runIn(oldTree, 'seed.mjs', { DATA_DIR: D0, TAG: tag })
  if (s.status !== 0) { res.seed = brief(s); summary[tag] = res; fs.writeFileSync(path.join(T, 'result.json'), JSON.stringify(res, null, 1)); console.log(`${tag}: seed ${res.seed}`); continue }
  const seedLog = JSON.parse(fs.readFileSync(path.join(D0, 'seed-log.json'), 'utf8'))
  res.seed = { errors: seedLog.errors, skipped: seedLog.skipped }
  cp(D0, snap)
  const golden = dumpDb(path.join(D0, 'family.db'))
  const goldenFiles = fileTree(D0)
  res.rows = Object.fromEntries(Object.entries(golden).map(([t, v]) => [t, v.rows.length]))
  // the old release's own reads and its own archive copy
  const Dc = path.join(w, 'oldcheck'); copyData(D0, Dc)
  const gedFile = path.join(snap, 'old-export.ged')
  const co = runIn(oldTree, 'check.mjs', { DATA_DIR: Dc, GEDCOM_OUT: gedFile })
  const checkOld = lastJson(co.stdout, 'CHECK')
  res.oldCheck = checkOld
  const zip = path.join(snap, 'old-archive-copy.zip')
  const Dz = path.join(w, 'oldzip'); copyData(D0, Dz)
  const ez = runIn(oldTree, 'archive.mjs', { DATA_DIR: Dz }, ['export', zip])
  res.oldExport = ez.status === 0 ? 'ok' : brief(ez)
  // what the old release can take back from its own history, to hold the new one to it
  const Du = path.join(w, 'oldundo'); copyData(D0, Du)
  const oldUndo = lastJson(runIn(oldTree, 'undo.mjs', { DATA_DIR: Du }).stdout, 'UNDO') ?? {}
  res.oldUndo = { tried: Object.keys(oldUndo).length, ok: Object.values(oldUndo).filter((x) => x === 'ok').length }
  // what the old release does with its own GEDCOM file merged over the same family (it is the baseline for the new one)
  let gedBase = null
  if (fs.existsSync(gedFile)) { const gb = path.join(w, 'gedbase'); copyData(D0, gb); const x = lastJson(runIn(oldTree, 'archive.mjs', { DATA_DIR: gb }, ['gedcom-import', gedFile, 'merge']).stdout, 'ARCHIVE'); gedBase = x ? { before: x.before.persons, after: x.after.persons, error: x.error } : { error: 'the old release could not run the import' }
    const ge = path.join(w, 'gedbase-empty'); fs.rmSync(ge, { recursive: true, force: true }); fs.mkdirSync(ge, { recursive: true }); runIn(oldTree, 'open.mjs', { DATA_DIR: ge })
    const y = lastJson(runIn(oldTree, 'archive.mjs', { DATA_DIR: ge }, ['gedcom-import', gedFile, 'add']).stdout, 'ARCHIVE'); gedBase.intoEmpty = y && { persons: y.after.persons, error: y.error } }
  // 2-6 each target
  let prev = D0
  for (const target of targets) {
    const tt = treeOf(target)
    const R = (res.targets[target] = {})
    const n = slug(target)
    // 2/3: chained (from the previous target's result) and direct (from the snapshot)
    for (const mode of ['direct', 'chained']) {
      if (mode === 'chained' && prev === D0) continue
      const src = mode === 'direct' ? D0 : prev
      const dir = path.join(w, `${n}-${mode}`)
      copyData(src, dir)
      const o = open(tt, dir)
      const r = (R[mode] = { open: o.ok ? 'ok' : o.err, log: o.log })
      if (!o.ok) continue
      const dump = dumpDb(path.join(dir, 'family.db'))
      const cmp = compareDumps(golden, dump)
      const chk = lastJson(runIn(tt, 'check.mjs', { DATA_DIR: dir }).stdout, 'CHECK')
      Object.assign(r, verdict(cmp, filesDiff(goldenFiles, fileTree(dir)), checkOld, chk))
      r.newCheck = chk
      const du = path.join(w, `${n}-${mode}-undo`); copyData(dir, du)
      const un = lastJson(runIn(tt, 'undo.mjs', { DATA_DIR: du }).stdout, 'UNDO') ?? {}
      r.undo = { tried: Object.keys(un).length, ok: Object.values(un).filter((x) => x === 'ok').length, regress: Object.keys(oldUndo).filter((id) => oldUndo[id] === 'ok' && un[id] !== 'ok').map((id) => `${id}: ${un[id]}`) }
      if (r.undo.regress.length) r.readDiffers.push({ k: 'undo', regress: r.undo.regress })
      // the copy made before the migration is the old database
      const b = path.join(dir, 'backups')
      const copies = fs.existsSync(b) ? fs.readdirSync(b).filter((x) => x.startsWith('before-migration-')).sort() : []
      r.copies = copies.length
      if (copies.length) {
        // every copy the update made is the old archive as it was (several roots per person included: the copy is before that step)
        r.copyIsOld = copies.every((c) => { const x = compareDumps(golden, dumpDb(path.join(b, c, 'family.db')), { allowSeveralRoots: true }); return !x.lost.length && !x.changed.length && Object.keys(x.expected).every((k) => /^proposals\.token_/.test(k)) })
      }
    }
    // 4 back: the updated copy opened by the old release (the last target's result stays for the next one)
    const upd = path.join(w, `${n}-${R.chained ? 'chained' : 'direct'}`)
    if (fs.existsSync(upd)) {
      const dir = path.join(w, `${n}-rollback`)
      copyData(upd, dir)
      const rb = runIn(oldTree, 'check.mjs', { DATA_DIR: dir }, ['--write'])
      const chk = lastJson(rb.stdout, 'CHECK')
      R.rollback = rb.status === 0 ? { errors: chk?.errors, read: ['graph', 'pages', 'stories', 'media', 'gedcom'].filter((k) => JSON.stringify(checkOld?.[k]) !== JSON.stringify(chk?.[k])), write: chk?.write ? 'ok' : 'FAILED' } : brief(rb)
      if (rb.status === 0) {
        const d = dumpDb(path.join(dir, 'family.db'))
        const c = compareDumps(golden, d)
        R.rollback.lost = c.lost
        R.rollback.changed = c.changed.filter((x) => !/^(pages|history|persons) /.test(x)).slice(0, 10)
      }
      // 5 restore the old archive copy
      if (fs.existsSync(zip)) {
        const dir2 = path.join(w, `${n}-restore`); fs.rmSync(dir2, { recursive: true, force: true }); fs.mkdirSync(dir2, { recursive: true })
        // an empty running server first: the app has a database before anything is restored into it
        const first = open(tt, dir2)
        const st = runIn(tt, 'archive.mjs', { DATA_DIR: dir2 }, ['restore', zip])
        const o2 = st.status === 0 ? open(tt, dir2) : { ok: false, err: brief(st) }
        if (o2.ok) {
          const d2 = dumpDb(path.join(dir2, 'family.db'))
          const c2 = compareDumps(golden, d2)
          // What an archive copy leaves out on purpose (lib/ops/archive.ts): sign-ins, keys to outside services, the shared-editing state.
          const byDesign = (x) => /^(session|verification|page_ydocs|page_yupdates): row /.test(x) || /^settings: row (aiKeys|agentKey|sttConfig|faceConfig|signIn:.*|stats\.(days|use|errors)) is gone/.test(x)
          const left = c2.lost.filter(byDesign)
          c2.lost = c2.lost.filter((x) => !byDesign(x))
          const chk2 = lastJson(runIn(tt, 'check.mjs', { DATA_DIR: dir2 }).stdout, 'CHECK')
          R.restoreOld = { leftOutByDesign: left.length, ...verdict(c2, filesDiff(Object.fromEntries(Object.entries(goldenFiles).filter(([k]) => k.startsWith('media/')) ), Object.fromEntries(Object.entries(fileTree(dir2)).filter(([k]) => k.startsWith('media/')))), checkOld, chk2) }
        } else R.restoreOld = { error: o2.err, first: first.ok }
      }
      // the file the old release exported, imported by this one
      if (fs.existsSync(gedFile)) {
        const gd = path.join(w, `${n}-ged`); fs.rmSync(gd, { recursive: true, force: true }); fs.mkdirSync(gd, { recursive: true })
        open(tt, gd)
        const gi = lastJson(runIn(tt, 'archive.mjs', { DATA_DIR: gd }, ['gedcom-import', gedFile, 'add']).stdout, 'ARCHIVE')
        const gm = path.join(w, `${n}-gedmerge`); copyData(upd, gm)
        const gj = lastJson(runIn(tt, 'archive.mjs', { DATA_DIR: gm }, ['gedcom-import', gedFile, 'merge']).stdout, 'ARCHIVE')
        R.gedcomFromOld = { intoEmpty: gi && { persons: gi.after.persons, unions: gi.after.unions, error: gi.error }, mergedOverSame: gj && { before: gj.before.persons, after: gj.after.persons, error: gj.error, oldReleaseGives: gedBase?.after, oldReleaseError: gedBase?.error }, expectedPersons: checkOld?.gedcom?.indi, oldReleaseIntoEmpty: gedBase?.intoEmpty }
      }
      // 6 forward: this target's own archive copy into the old release and into the next target
      const dz = path.join(w, `${n}-zipsrc`); copyData(upd, dz)
      const zz = path.join(w, `${n}-copy.zip`)
      const ex = runIn(tt, 'archive.mjs', { DATA_DIR: dz }, ['export', zz])
      if (ex.status === 0) {
        const back = path.join(w, `${n}-into-old`); fs.rmSync(back, { recursive: true, force: true }); fs.mkdirSync(back, { recursive: true })
        open(oldTree, back)
        const sr = runIn(oldTree, 'archive.mjs', { DATA_DIR: back }, ['restore', zz])
        R.intoOld = sr.status === 0 ? 'accepted' : /ERR_MODULE_NOT_FOUND/.test(sr.stderr) ? 'n/a (that release has no archive copy)' : brief(sr)
      } else R.copyExport = brief(ex)
    }
    prev = fs.existsSync(path.join(w, `${n}-chained`)) ? path.join(w, `${n}-chained`) : path.join(w, `${n}-direct`)
  }
  fs.writeFileSync(path.join(T, 'result.json'), JSON.stringify(res, null, 1))
  const line = Object.entries(res.targets).map(([t, R]) => `${path.basename(t)}: ${['direct', 'chained'].map((m) => (R[m] ? `${m[0]}:${R[m].open !== 'ok' ? 'OPEN-FAIL' : `lost ${R[m].lost.length} chg ${R[m].changed.length} read ${R[m].readDiffers.length}`}` : '')).filter(Boolean).join(' ')}`).join(' | ')
  console.log(`${tag}: ${line}`)
  summary[tag] = res
  if (!KEEP_WORK) fs.rmSync(w, { recursive: true, force: true })
}
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 1))
if (!KEEP_WORK) fs.rmSync(WORK, { recursive: true, force: true })
const bad = Object.values(summary).some((r) => r.seed?.errors === undefined || Object.values(r.targets ?? {}).some((R) => ['direct', 'chained'].some((m) => R[m] && (R[m].open !== 'ok' || R[m].lost?.length || R[m].changed?.length))))
process.exit(bad ? 1 : 0)
