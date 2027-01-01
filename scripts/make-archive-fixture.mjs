// Regenerates tests/fixtures/archives/<tag>/ from a released version's OWN code (a family with pages that carry the icons
// that version wrote, stories, photos, nesting). The release is extracted with `git archive` into a temporary folder under
// .local/ (so Node finds this clone's node_modules above it, without a link), run against a temporary data folder, and only
// the resulting family.db and manifest are kept.
// Usage: node scripts/make-archive-fixture.mjs <tag> [<tag> ...]      e.g. v1.9.0
//        node scripts/make-archive-fixture.mjs --all                   every tag in FIXTURE_TAGS
// Needs the tag in this clone (git tag) and the current node_modules (a release's lib/ only needs better-sqlite3, drizzle, zod, nanoid).
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
export const FIXTURE_TAGS = ['v1.0.0', 'v1.2.0', 'v1.3.0', 'v1.4.0', 'v1.5.0', 'v1.5.1', 'v1.6.0', 'v1.7.0', 'v1.8.0', 'v1.9.0', 'v1.10.0', 'v1.11.0', 'v1.12.0']
/** The big family (hundreds of pages, 8 levels deep) is kept for these; the others only keep the small one. */
export const LARGE_TAGS = ['v1.0.0', 'v1.5.1', 'v1.6.0', 'v1.8.0', 'v1.9.0', 'v1.12.0']
const args = process.argv.slice(2)
const tags = args.includes('--all') ? FIXTURE_TAGS : args.filter((a) => !a.startsWith('--'))
if (!tags.length) { console.error('usage: node scripts/make-archive-fixture.mjs <tag>... | --all'); process.exit(2) }

for (const tag of tags) {
  fs.mkdirSync(path.join(root, '.local'), { recursive: true })
  const work = fs.mkdtempSync(path.join(root, '.local', `fixture-${tag}-`))
  const tree = path.join(work, 'release')
  fs.mkdirSync(tree)
  // lib and drizzle are the code and schema; locales and the few root files are read by lib at import time.
  const paths = ['lib', 'drizzle', 'locales', 'package.json', 'tsconfig.json', 'scripts/grant-token.mjs'].filter((p) => { try { execFileSync('git', ['cat-file', '-e', `${tag}:${p}`], { cwd: root, stdio: 'ignore' }); return true } catch { return false } })
  const tar = execFileSync('git', ['archive', tag, ...paths], { cwd: root, maxBuffer: 1 << 30 })
  execFileSync('tar', ['-x', '-C', tree], { input: tar })
  const dest = path.join(root, 'tests/fixtures/archives', tag)
  fs.mkdirSync(dest, { recursive: true })
  for (const size of LARGE_TAGS.includes(tag) ? ['small', 'large'] : ['small']) {
    const out = path.join(work, size)
    fs.mkdirSync(path.join(out, 'media'), { recursive: true })
    const r = spawnSync('node', ['--disable-warning=ExperimentalWarning', '--disable-warning=DEP0205', '--import', path.join(root, 'scripts/fixture-register.mjs'), path.join(root, 'scripts/archive-fixture-seed.mjs')],
      { cwd: tree, env: { ...process.env, TAG: tag, TAG_DIR: tree, OUT_DIR: out, SIZE: size, DATA_DIR: out }, encoding: 'utf8', maxBuffer: 1 << 28 })
    if (r.status !== 0) { console.error(`${tag} ${size} failed:\n${r.stderr.slice(-2000)}`); process.exitCode = 1; continue }
    const db = fs.readFileSync(path.join(out, 'family.db'))
    const manifest = fs.readFileSync(path.join(out, 'manifest.json'))
    if (size === 'small') {
      fs.writeFileSync(path.join(dest, 'family.db.gz'), zlib.gzipSync(db, { level: 9 }))
      fs.writeFileSync(path.join(dest, 'manifest.json'), manifest)
    } else {
      fs.writeFileSync(path.join(dest, 'large.db.gz'), zlib.gzipSync(db, { level: 9 }))
      fs.writeFileSync(path.join(dest, 'large.manifest.json'), manifest)
    }
    console.log(`${tag} ${size}: ${(db.length / 1024).toFixed(0)} KB`)
  }
  fs.rmSync(work, { recursive: true, force: true })
}
