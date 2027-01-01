// Shared by tests/upgrade/*: a release extracted next to a temp folder, a script run inside it, a database dumped to neutral JSON.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'

export const repo = path.resolve(import.meta.dirname, '..', '..')
export const sha = (b) => createHash('sha256').update(b).digest('hex')

/** `git archive` of the parts of a release the data layer needs, with this clone's node_modules linked in. Cached per ref. */
export function extractRelease(ref, into) {
  fs.mkdirSync(into, { recursive: true })
  // lib reads scripts/grant-token.mjs since 1.13 (the command line shares it with the app).
  const paths = ['lib', 'drizzle', 'locales', 'package.json', 'tsconfig.json', 'scripts/grant-token.mjs'].filter((p) => { try { execFileSync('git', ['cat-file', '-e', `${ref}:${p}`], { cwd: repo, stdio: 'ignore' }); return true } catch { return false } })
  const tar = execFileSync('git', ['archive', ref, ...paths], { cwd: repo, maxBuffer: 1 << 30 })
  execFileSync('tar', ['-x', '-C', into], { input: tar })
  if (!fs.existsSync(path.join(into, 'node_modules'))) fs.symlinkSync(path.join(repo, 'node_modules'), path.join(into, 'node_modules'))
  return into
}

/** Runs a script of tests/upgrade inside an extracted release (its own code, this clone's dependencies). */
export function runIn(tree, script, env, args = []) {
  const r = spawnSync('node', ['--disable-warning=ExperimentalWarning', '--disable-warning=DEP0205', '--import', path.join(repo, 'scripts/fixture-register.mjs'), path.join(repo, 'tests/upgrade', script), ...args],
    { cwd: tree, env: { ...process.env, TAG_DIR: tree, ...env }, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 300_000 })
  return { status: r.status, stdout: r.stdout, stderr: r.stderr }
}

const SKIP_TABLES = new Set(['sqlite_sequence'])
/** Every table, every row, neutral: rows sorted by their primary key, blobs as hashes. A copy is read, so the original is not touched. */
export function dumpDb(file) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dump-'))
  fs.copyFileSync(file, path.join(tmp, 'x.db'))
  for (const s of ['-wal', '-shm']) if (fs.existsSync(file + s)) fs.copyFileSync(file + s, path.join(tmp, 'x.db' + s))
  const db = new Database(path.join(tmp, 'x.db'))
  const out = {}
  for (const { name } of db.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'").all()) {
    if (SKIP_TABLES.has(name)) continue
    const info = db.prepare(`pragma table_info("${name}")`).all()
    const pk = info.filter((c) => c.pk).sort((a, b) => a.pk - b.pk).map((c) => c.name)
    const rows = db.prepare(`select * from "${name}"`).all().map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Buffer.isBuffer(v) ? `blob:${sha(v)}:${v.length}` : v])))
    const key = (r) => (pk.length ? pk.map((k) => r[k]).join('\u0001') : JSON.stringify(r))
    rows.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))
    out[name] = { columns: info.map((c) => c.name), pk, rows, key: undefined }
  }
  db.close()
  fs.rmSync(tmp, { recursive: true, force: true })
  return out
}
export const keyOf = (t, r) => (t.pk.length ? t.pk.map((k) => r[k]).join('\u0001') : JSON.stringify(r))

/** Files of a data folder (not the database, not backups, not the seed's own log): path → hash. */
export function fileTree(dir, skip = (rel) => /^(family\.db|backups|restore-pending|seed-log\.json|check-)/.test(rel)) {
  const out = {}
  const walk = (d, rel = '') => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name
      if (skip(r)) continue
      if (e.isDirectory()) walk(path.join(d, e.name), r)
      else out[r] = sha(fs.readFileSync(path.join(d, e.name)))
    }
  }
  walk(dir)
  return out
}
