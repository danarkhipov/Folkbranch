#!/usr/bin/env node
// The release rehearsal: this version of the app, on a COPY of an archive, before it reaches the real one. See docs/TESTING.md.
//
//   pnpm rehearse /path/to/backup-of-data-folder     a copy of a real data folder (family.db and media/), never the live one
//   pnpm rehearse --fixture v1.9.0:large             an archive a released version made (tests/fixtures/archives)
//   pnpm rehearse --fixture all                      every fixture, small and large
//   options: --no-server (stop after the in-process steps), --no-browser, --keep (keep the temp folder), --biggest 10
//
// It refuses a folder that any process has open (a running app), and it never writes to the folder it is given: everything
// happens in a temp folder it copies to first. Steps, each reported with its time and every anomaly:
//   1. copy; counts of people, relations, pages, stories, photos, markers, ties ... before
//   2. the startup migrations, exactly as the app runs them (lib/db openAt): which ran, how long, the copies they made
//   3. the same counts after; every page body (and title, owner, stamp) identical by hash, the icon a valid lucide:<name>, and
//      parent/position changed only for the former top-level pages that the one-root rule moved under the person's root
//   4. the backup the migration made is the archive as it was (counts and every page, icons included)
//   5. restore round trip: that backup restored over the migrated copy through the app's own restore-at-start, then migrated
//      again, gives the same archive as step 3
//   6. shared editing (Yjs) started on the biggest pages: JSON → Y.Doc → JSON identical, stored, and the page itself not written
//   7. export → import round trip: the archive copy from Settings, restored into an empty folder, opens to the same archive
//   8. the server started on the migrated copy: health, version (= the build in .next), the chart page, the API with a token
//      written into the copy for this run (an editor whose edits wait for review; it never writes); for a test archive (a fixture)
//      also developer sign-in, the live channel's first event, and the chart in Playwright's own Chromium
// Exit 0 when every fixture/archive passed. The report goes to .local/rehearsals/<stamp>-<name>/ (report.txt, report.json).
import { execFileSync, spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import Database from 'better-sqlite3'
import { markDevSeed, setupArchive } from './dev-seed.mjs'
import { acquireLock, localBuild, releasePort, root, sameBuild, spawnGroup, stopGroup, takePort, waitHealthy } from './stand-lib.mjs'

const argv = process.argv.slice(2)
const flag = (n) => argv.includes(n)
const value = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined }
const die = (m) => { console.error(`rehearse: ${m}`); process.exit(2) }
const BIGGEST = Number(value('--biggest') ?? 10)
const FIXTURES = path.join(root, 'tests/fixtures/archives')
const sha = (s) => createHash('sha256').update(s ?? '').digest('hex')
const fmt = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`)
const CLONE = fs.constants.COPYFILE_FICLONE
const cp = (a, b) => fs.cpSync(a, b, { recursive: true, mode: CLONE, errorOnExist: false })

// -------------------------------------------------------------------------------------------------------------- what to rehearse
const targets = []
if (value('--fixture')) {
  const want = value('--fixture')
  const tags = fs.readdirSync(FIXTURES).filter((t) => /^v\d/.test(t)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const pick = want === 'all' ? tags.flatMap((t) => ['small', 'large'].map((s) => `${t}:${s}`)) : want.split(',').map((w) => (w.includes(':') ? w : `${w}:small`))
  for (const p of pick) {
    const [tag, size] = p.split(':')
    if (!tags.includes(tag)) die(`no fixture ${tag}; there are ${tags.join(', ')}`)
    const gz = path.join(FIXTURES, tag, size === 'large' ? 'large.db.gz' : 'family.db.gz')
    if (!fs.existsSync(gz)) { if (want !== 'all') die(`${tag} has no ${size} fixture`); continue }
    targets.push({ name: `${tag}-${size}`, fixture: { tag, size, gz, manifest: path.join(FIXTURES, tag, size === 'large' ? 'large.manifest.json' : 'manifest.json') } })
  }
} else {
  const src = argv.find((a) => !a.startsWith('--') && argv[argv.indexOf(a) - 1] !== '--biggest')
  if (!src) die('give the path of a COPY of a data folder (family.db and media/), or --fixture <tag[:large]|all>')
  targets.push({ name: path.basename(path.resolve(src)), source: path.resolve(src) })
}
if (!flag('--no-server') && !localBuild()) die('no build in .next: run `pnpm build` first (the server step starts this version), or pass --no-server')
// The server step runs the build in .next: no verify or review:restart in this folder may replace it meanwhile.
if (!flag('--no-server')) { try { acquireLock('next') } catch (e) { die(e.message) } }

/** Refuses a folder in use: a process holding family.db or its write-ahead log is a running app, and a copy of it is not consistent. */
function refuseLive(dir) {
  if (!fs.existsSync(path.join(dir, 'family.db'))) die(`${dir} has no family.db: give the data folder itself`)
  const files = ['family.db', 'family.db-wal', 'family.db-shm'].map((f) => path.join(dir, f)).filter((f) => fs.existsSync(f))
  let holders = ''
  try { holders = execFileSync('lsof', ['-Fpc', ...files], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch {}
  const pids = holders.split('\n').filter((l) => l.startsWith('p')).map((l) => l.slice(1))
  if (pids.length) die(`${dir} is in use by process ${pids.join(', ')} (${holders.split('\n').filter((l) => l.startsWith('c')).map((l) => l.slice(1)).join(', ')}): a live archive. Stop the app, or better, rehearse on a backup copy`)
  if (fs.existsSync(path.join(dir, 'restore-pending'))) console.log(`rehearse: note: ${dir} has a restore waiting (restore-pending): the app would apply it at its next start, and so does this rehearsal`)
}

// -------------------------------------------------------------------------------------------------------------- reading a copy
const TABLES = { people: 'persons', 'parent-child': 'parent_child', unions: 'unions', pages: 'pages', stories: 'stories', 'story-people': 'story_people', photos: 'media', 'photo-tags': 'media_tags', ties: 'ties', 'marker-kinds': 'marker_kinds', places: 'places', chronicle: 'chronicle', history: 'history', accounts: 'user', invites: 'invites', tokens: 'api_tokens', drafts: 'proposals', 'share-links': 'share_links', 'story-requests': 'story_requests', contacts: 'contacts', repositories: 'repositories', views: 'views' }

/** Everything compared between two states of an archive, read without the app. */
function snapshot(dir) {
  const db = new Database(path.join(dir, 'family.db'), { readonly: true, fileMustExist: true })
  try {
    const has = (t) => !!db.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(t)
    const counts = {}
    for (const [k, t] of Object.entries(TABLES)) if (has(t)) counts[k] = db.prepare(`select count(*) from "${t}"`).pluck().get()
    const cols = has('persons') ? db.prepare("select name from pragma_table_info('persons')").pluck().all() : []
    if (cols.includes('markers')) counts.markers = db.prepare("select coalesce(sum(json_array_length(markers)), 0) from persons where json_valid(markers) and json_type(markers) = 'array'").pluck().get()
    const pages = has('pages') ? db.prepare('select id, person_id, parent_page_id, title, icon, position, content, updated_at from pages').all().map((p) => ({ ...p, content: undefined, body: sha(p.content), bytes: p.content?.length ?? 0 })) : []
    const media = fs.existsSync(path.join(dir, 'media')) ? fs.readdirSync(path.join(dir, 'media')).filter((f) => !f.includes('.avatar.') && !f.endsWith('.part')) : []
    return { counts, pages, media: media.length, mediaBytes: media.reduce((n, f) => n + fs.statSync(path.join(dir, 'media', f)).size, 0), integrity: db.pragma('quick_check', { simple: true }), schema: has('__drizzle_migrations') ? db.prepare('select count(*) from __drizzle_migrations').pluck().get() : 0 }
  } finally { db.close() }
}

/** Runs one step of scripts/rehearse-worker.ts with DATA_DIR at `dir`; resolves its result. */
function worker(step, dir, arg) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', path.join(root, 'scripts/fixture-register.mjs'), path.join(root, 'scripts/rehearse-worker.ts'), step, ...(arg !== undefined ? [String(arg)] : [])], {
      cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, DATA_DIR: dir, TAG_DIR: root, NODE_ENV: 'production', FOLKBRANCH_AUTO_BACKUP: '0', FOLKBRANCH_DEMO: '', RAILWAY_VOLUME_MOUNT_PATH: '', RAILWAY_PROJECT_ID: '' },
    })
    let out = '', err = ''
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { err = (err + d).slice(-4000) })
    child.on('exit', () => {
      const line = out.split('\n').find((l) => l.startsWith('@@RESULT '))
      try { resolve(line ? JSON.parse(line.slice(9)) : { error: `no result from the ${step} step\n${err}` }) } catch (e) { resolve({ error: `${e.message}\n${err}` }) }
    })
  })
}

// -------------------------------------------------------------------------------------------------------------- one rehearsal
async function rehearse(t) {
  const anomalies = [], notes = [], timings = {}
  const bad = (m) => anomalies.push(m)
  const time = async (k, fn) => { const s = Date.now(); try { return await fn() } finally { timings[k] = Date.now() - s } }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `folkbranch-rehearse-${t.name.replace(/[^a-zA-Z0-9.-]/g, '_')}-`))
  const work = path.join(tmp, 'work')
  const report = { name: t.name, source: t.source ?? `fixture ${t.fixture.tag} ${t.fixture.size}`, startedAt: new Date().toISOString(), build: localBuild()?.build ?? null, tmp }
  const outDir = path.join(root, '.local/rehearsals', `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${t.name}`)
  fs.mkdirSync(outDir, { recursive: true })
  let server = null, port = null
  try {
    // 1. The copy.
    await time('copy', () => {
      fs.mkdirSync(path.join(work, 'media'), { recursive: true })
      if (t.fixture) {
        fs.writeFileSync(path.join(work, 'family.db'), zlib.gunzipSync(fs.readFileSync(t.fixture.gz)))
        const m = JSON.parse(fs.readFileSync(t.fixture.manifest, 'utf8'))
        for (const [name, b64] of Object.entries(m.mediaFiles ?? {})) fs.writeFileSync(path.join(work, 'media', name), Buffer.from(b64, 'base64'))
      } else {
        refuseLive(t.source)
        cp(t.source, work)
        // Leftovers of the original's own past runs are not part of the rehearsal's evidence.
        notes.push(`copied ${t.source} to ${work}`)
      }
    })
    const before = snapshot(work)
    if (before.integrity !== 'ok') bad(`the archive as given fails SQLite's check: ${before.integrity}`)
    report.before = before.counts
    const hadBackups = new Set(fs.existsSync(path.join(work, 'backups')) ? fs.readdirSync(path.join(work, 'backups')) : [])

    // 2. The migrations.
    const mig = await time('migrate', () => worker('migrate', work))
    if (mig.error) { bad(`the migrations failed: ${mig.error.split('\n').slice(0, 6).join(' | ')}`); throw new Error('stop') }
    report.migrations = { ms: mig.ms, schema: mig.schemaApplied, data: mig.dataApplied, steps: mig.steps, log: mig.log }

    // 3. After.
    const after = snapshot(work)
    report.after = after.counts
    if (after.integrity !== 'ok') bad(`after the migrations SQLite's check fails: ${after.integrity}`)
    for (const [k, n] of Object.entries(before.counts)) if (after.counts[k] !== n) bad(`${k}: ${n} before, ${after.counts[k]} after the migrations`)
    if (before.media !== after.media) bad(`photo files: ${before.media} before, ${after.media} after`)
    const comparePages = (a, b, label, { exactShape = false } = {}) => {
      const byId = new Map(b.pages.map((p) => [p.id, p]))
      const was = new Map(a.pages.map((p) => [p.id, p]))
      let reparented = 0, iconsChanged = 0, n = 0
      for (const p of a.pages) {
        const q = byId.get(p.id)
        if (!q) { bad(`${label}: page ${p.id} is gone`); continue }
        n++
        for (const k of ['body', 'title', 'person_id', 'updated_at']) if (p[k] !== q[k]) bad(`${label}: page ${p.id} changed its ${k === 'body' ? 'text' : k}`)
        if (exactShape) { for (const k of ['icon', 'parent_page_id', 'position']) if (p[k] !== q[k]) bad(`${label}: page ${p.id} changed its ${k} (${p[k]} → ${q[k]})`); continue }
        if (p.icon !== q.icon) { iconsChanged++; if (!p.icon ? q.icon !== '' : !/^lucide:[a-z0-9-]+$/.test(q.icon)) bad(`${label}: page ${p.id} icon ${JSON.stringify(p.icon)} became ${JSON.stringify(q.icon)}`) }
        if (p.parent_page_id !== q.parent_page_id || p.position !== q.position) {
          const parent = p.parent_page_id && was.get(p.parent_page_id)
          const wasTop = !p.parent_page_id || !parent || parent.person_id !== p.person_id
          if (!wasTop) bad(`${label}: page ${p.id}, inside another page, moved (${p.parent_page_id}/${p.position} → ${q.parent_page_id}/${q.position})`)
          else reparented++
        }
      }
      if (b.pages.length !== a.pages.length) bad(`${label}: ${a.pages.length} pages before, ${b.pages.length} after`)
      return { pages: n, reparented, iconsChanged }
    }
    const shape = comparePages(before, after, 'migration')
    // One root page per person, and every moved page sits directly under it.
    const after2 = new Map(after.pages.map((p) => [p.id, p]))
    const roots = new Map()
    for (const p of after.pages) { const parent = p.parent_page_id && after2.get(p.parent_page_id); if (!parent || parent.person_id !== p.person_id) roots.set(p.person_id, [...(roots.get(p.person_id) ?? []), p.id]) }
    for (const [person, r] of roots) if (r.length !== 1) bad(`person ${person} has ${r.length} top-level pages after the migrations (one expected)`)
    report.pages = { ...shape, people: roots.size, biggestKB: Math.round(Math.max(0, ...after.pages.map((p) => p.bytes)) / 1024) }

    // 4. The backup the migration made.
    const backups = fs.existsSync(path.join(work, 'backups')) ? fs.readdirSync(path.join(work, 'backups')).filter((n) => n.startsWith('before-migration-') && !hadBackups.has(n)).sort() : []
    report.backups = backups
    const ran = (mig.schemaApplied?.length ?? 0) + (mig.dataApplied?.length ?? 0)
    if (ran && !backups.length) bad(`${ran} migration(s) ran and no before-migration copy was made`)
    let backupDir = null
    if (backups.length) {
      backupDir = path.join(work, 'backups', backups[0])
      const b = snapshot(backupDir)
      if (b.integrity !== 'ok') bad(`the backup ${backups[0]} fails SQLite's check: ${b.integrity}`)
      for (const [k, n] of Object.entries(before.counts)) if (b.counts[k] !== n) bad(`the backup holds ${b.counts[k]} ${k}, the archive had ${n}`)
      comparePages(before, b, 'backup', { exactShape: true })
    }

    // 5. Restore round trip: the backup put back through the app's own restore-at-start, then migrated again.
    if (backupDir) await time('restore', async () => {
      const r = path.join(tmp, 'restore')
      cp(work, r)
      fs.rmSync(path.join(r, 'backups'), { recursive: true, force: true })
      fs.mkdirSync(path.join(r, 'restore-pending'), { recursive: true })
      fs.copyFileSync(path.join(backupDir, 'family.db'), path.join(r, 'restore-pending', 'family.db'))
      cp(path.join(work, 'media'), path.join(r, 'restore-pending', 'media'))
      const m = await worker('migrate', r)
      if (m.error) { bad(`restoring the backup failed: ${m.error.split('\n')[0]}`); return }
      if (!m.pendingRestore || !fs.existsSync(path.join(r, 'backups', 'before-restore', 'family.db'))) bad('the restore did not keep the archive it replaced in backups/before-restore')
      const s = snapshot(r)
      for (const [k, n] of Object.entries(after.counts)) if (s.counts[k] !== n) bad(`restore round trip: ${k} ${s.counts[k]}, expected ${n}`)
      comparePages(after, s, 'restore round trip', { exactShape: true })
      report.restore = { ms: m.ms, ok: true }
      fs.rmSync(r, { recursive: true, force: true })
    })

    // 6. Shared editing on the biggest pages, on a copy of the migrated archive (it writes page_ydocs rows).
    await time('collab', async () => {
      const c = path.join(tmp, 'collab')
      cp(work, c)
      const r = await worker('collab', c, BIGGEST)
      if (r.error) { bad(`starting shared editing failed: ${r.error.split('\n')[0]}`); return }
      report.collab = r.pages.map((p) => ({ id: p.id, kb: Math.round(p.bytes / 1024), ms: p.ms, identical: p.identical, stored: p.storedIdentical, untouched: p.pageUntouched, error: p.error }))
      report.collabHeapMB = r.heapMB
      for (const p of r.pages) {
        if (p.error) bad(`page ${p.id}: shared editing failed to start: ${p.error}`)
        else {
          if (!p.identical) bad(`page ${p.id} (${Math.round(p.bytes / 1024)} KB): JSON → Y.Doc → JSON is not identical to the editor's own reading of it`)
          if (!p.titleSame) bad(`page ${p.id}: the title changed in the shared state`)
          if (!p.stored || !p.storedIdentical) bad(`page ${p.id}: the stored shared state does not read back the same`)
          if (!p.pageUntouched) bad(`page ${p.id}: opening it for shared editing wrote the page`)
          if (p.ms > 2000) notes.push(`page ${p.id} (${Math.round(p.bytes / 1024)} KB) took ${fmt(p.ms)} to open for shared editing`)
        }
      }
    })

    // 7. Export → import, from the copy where shared editing has started (so its states travel too, as on a live archive).
    await time('export-import', async () => {
      const zip = path.join(tmp, 'archive.zip')
      const from = fs.existsSync(path.join(tmp, 'collab', 'family.db')) ? path.join(tmp, 'collab') : work
      const e = await worker('export', from, zip)
      if (e.error) { bad(`the archive copy (export) failed: ${e.error.split('\n')[0]}`); return }
      const into = path.join(tmp, 'import')
      const i = await worker('import', into, zip)
      if (i.error) { bad(`restoring the archive copy (import) failed: ${i.error.split('\n')[0]}`); return }
      const m = await worker('migrate', into)
      if (m.error) { bad(`opening the imported archive failed: ${m.error.split('\n')[0]}`); return }
      const s = snapshot(into)
      for (const [k, n] of Object.entries(after.counts)) if (s.counts[k] !== n) bad(`export → import: ${k} ${s.counts[k]}, expected ${n}`)
      if (s.media !== after.media) bad(`export → import: ${s.media} photo files, expected ${after.media}`)
      comparePages(after, s, 'export → import', { exactShape: true })
      // The shared editing states a restore brings back keep their epochs: a browser that holds the same epoch (offline, or a tab
      // open across the restore) can merge text typed after the copy back in. Reported, not failed: a known limit of restore, kept in the maintainer's private notes.
      const epochs = (dir) => { try { const d = new Database(path.join(dir, 'family.db'), { readonly: true }); try { return new Map(d.prepare('select page_id, epoch from page_ydocs').all().map((r) => [r.page_id, r.epoch])) } finally { d.close() } } catch { return new Map() } }
      const had = epochs(from), got = epochs(into)
      const same = [...got].filter(([id, ep]) => had.get(id) === ep).length
      if (same) notes.push(`a restore keeps ${same} shared editing state(s) with their epochs: a browser holding one can merge text typed after the copy back in`)
      report.exportImport = { ...(report.exportImport ?? {}), statesKeptWithEpoch: same }
      report.exportImport = { ...report.exportImport, exportMs: e.ms, zipMB: +(e.bytes / 1048576).toFixed(1), importMs: i.ms + m.ms }
      fs.rmSync(into, { recursive: true, force: true }); fs.rmSync(zip, { force: true }); fs.rmSync(path.join(tmp, 'collab'), { recursive: true, force: true })
    })

    // 8. The server on the migrated copy.
    if (!flag('--no-server')) await time('server', async () => {
      const token = `fb_${randomBytes(24).toString('base64url')}`
      const db = new Database(path.join(work, 'family.db'))
      const users = db.prepare('select count(*) from "user"').pluck().get()
      db.prepare('insert into api_tokens (id, name, token_hash, role, review, created_by, created_at) values (?, ?, ?, ?, 1, ?, ?)').run(`rehearsal-${Date.now()}`, 'release rehearsal (temp copy)', sha(token), 'editor', 'rehearsal', Date.now())
      const people = db.prepare('select count(*) from persons').pluck().get()
      const biggest = db.prepare('select id, content from pages order by length(content) desc limit 5').all()
      db.close()
      // A test archive (a fixture: no account yet) gets an owner through the app's own first-run setup and the test mark; a real
      // archive never does: it is checked through the token only.
      const testArchive = !!t.fixture && users === 0
      const secret = randomBytes(32).toString('hex')
      port = await takePort(3990)
      const B = `http://127.0.0.1:${port}`
      server = spawnGroup(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', String(port)], {
        cwd: root, stdio: ['ignore', 'ignore', 'pipe'],
        env: { ...process.env, DATA_DIR: work, BETTER_AUTH_URL: B, BETTER_AUTH_SECRET: secret, SETUP_TOKEN: 'rehearsal', NODE_ENV: 'production', FOLKBRANCH_AUTO_BACKUP: '0', NEXT_TELEMETRY_DISABLED: '1', FOLKBRANCH_DEMO: '', ...(testArchive ? { FOLKBRANCH_DEV_LOGIN: '1', FOLKBRANCH_DEV_LOGIN_BOUND: '127.0.0.1', FOLKBRANCH_DEV_LOGIN_ALLOW_PRODUCT_BUILD: '1' } : {}) },
      })
      let err = ''
      server.stderr.on('data', (d) => { err = (err + d).slice(-3000) })
      const s0 = Date.now()
      try { await waitHealthy(B, { ms: 120000, child: server }) } catch (e) { bad(`the server did not start on the copy: ${e.message} ${err.slice(-400)}`); return }
      report.server = { startMs: Date.now() - s0, port }
      const auth = { authorization: `Bearer ${token}` }
      const v = await fetch(`${B}/api/version`).then((r) => r.json()).catch(() => null)
      if (v?.state !== 'ready') bad('/api/version did not report a ready archive')
      if (!sameBuild(v?.build, localBuild()?.build)) bad(`the server build does not match .next (${localBuild()?.build})`)
      const g = await fetch(`${B}/api/v1/graph`, { headers: auth }).then((r) => (r.ok ? r.json() : r.status)).catch(() => null)
      if (!Array.isArray(g?.persons)) bad(`/api/v1/graph with the token answered ${typeof g === 'number' ? g : 'without a graph'}`)
      else if (g.persons.length !== people) notes.push(`the API shows ${g.persons.length} of ${people} people to an editor token (hidden people are left out)`)
      for (const p of biggest) {
        const r = await fetch(`${B}/api/v1/pages/${p.id}`, { headers: auth })
        const j = r.ok ? await r.json().catch(() => null) : null
        const body = j?.content ?? j?.page?.content
        if (!r.ok) bad(`GET /api/v1/pages/${p.id} answered ${r.status}`)
        else if (body !== undefined && JSON.stringify(typeof body === 'string' ? JSON.parse(body) : body) !== JSON.stringify(JSON.parse(p.content))) bad(`the API returns page ${p.id} with a different text than the database holds`)
      }
      const home = await fetch(`${B}/`, { redirect: 'manual' })
      if (![302, 303, 307, 308].includes(home.status)) bad(`GET / without a session answered ${home.status}, not a redirect to sign-in`)
      const login = await fetch(`${B}/login`).then((r) => r.text()).catch(() => '')
      const asset = login.match(/\/_next\/static\/[^"'\s)]+\.js/)?.[0]
      if (!asset) bad('the sign-in page names no script')
      else { const a = await fetch(B + asset); if (a.status !== 200) bad(`the sign-in script answered ${a.status}`) }
      if (!testArchive) { notes.push('a real archive: checked over HTTP with a token only (no session is made in it)'); return }

      // A test archive: an owner through first-run setup, the test mark, then developer sign-in like a person.
      const cookie = await setupArchive(B, { name: 'Rehearsal', familyName: 'Fixture', language: 'en', demo: false, code: 'rehearsal' }).catch((e) => { bad(`first-run setup on the fixture failed: ${e.message}`); return null })
      if (!cookie) return
      try { markDevSeed(work, secret) } catch (e) { bad(`marking the copy as a test archive failed: ${e.message}`); return }
      const sse = await new Promise((resolve) => {
        const ac = new AbortController()
        const timer = setTimeout(() => { ac.abort(); resolve('no event within 5 s') }, 5000)
        fetch(`${B}/api/events`, { headers: { cookie }, signal: ac.signal }).then(async (r) => {
          if (!r.ok) { clearTimeout(timer); return resolve(`answered ${r.status}`) }
          const reader = r.body.getReader(); let text = ''
          while (!/event: version/.test(text)) { const { value: chunk, done } = await reader.read(); if (done) break; text += new TextDecoder().decode(chunk) }
          clearTimeout(timer); ac.abort(); resolve(/event: version/.test(text) ? 'ok' : 'closed without a version event')
        }).catch((e) => { if (e.name !== 'AbortError') { clearTimeout(timer); resolve(e.message) } })
      })
      if (sse !== 'ok') bad(`the live channel (/api/events): ${sse}`)
      if (flag('--no-browser')) return
      const { chromium } = await import('playwright-core')
      const br = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
      try {
        const ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' })
        await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
        const page = await ctx.newPage()
        const errors = []
        page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)))
        await page.goto(`${B}/dev-login`)
        const cards = await page.locator('.pcard').first().waitFor({ state: 'visible', timeout: 60000 }).then(() => page.locator('.pcard').count()).catch(() => 0)
        // The loader fades out over the chart; the picture is taken once it has.
        await page.waitForTimeout(2500)
        await page.screenshot({ path: path.join(outDir, 'chart.png') })
        if (!cards) bad(`the chart shows no person card after developer sign-in (${page.url()})`)
        if (await page.getByText(/updating or unreachable/i).count()) bad('the page says the archive is updating or unreachable')
        if (errors.length) bad(`script errors on the chart: ${errors.slice(0, 3).join(' | ')}`)
        report.browser = { cards, errors: errors.length, screenshot: path.relative(root, path.join(outDir, 'chart.png')) }
      } finally { await br.close() }
    })
  } catch (e) {
    if (e.message !== 'stop') bad(`the rehearsal itself failed: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`)
  } finally {
    if (server) await stopGroup(server.pid)
    if (port) releasePort(port)
    if (!flag('--keep')) fs.rmSync(tmp, { recursive: true, force: true })
  }
  report.timings = timings
  report.anomalies = anomalies
  report.notes = notes
  report.ok = anomalies.length === 0
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 1))
  const lines = [
    `${report.ok ? 'PASS' : 'FAIL'} ${t.name}  (${report.source})`,
    `  migrations: ${report.migrations ? `${fmt(report.migrations.ms)}; schema: ${report.migrations.schema.join(', ') || 'none'}; data: ${report.migrations.data.map((d) => `${d.id} ${JSON.stringify(d.summary)}`).join('; ') || 'none'}` : 'did not run'}`,
    `  counts before → after: ${Object.entries(report.before ?? {}).filter(([, n]) => n).map(([k, n]) => `${k} ${n}${report.after?.[k] !== n ? `→${report.after?.[k]}` : ''}`).join(', ')}`,
    report.pages ? `  pages: ${report.pages.pages} bodies identical by hash; ${report.pages.iconsChanged} icons converted; ${report.pages.reparented} moved under their person's root; ${report.pages.people} people with pages, one root each; biggest ${report.pages.biggestKB} KB` : '',
    `  backup: ${report.backups?.join(', ') || 'none made'}${report.restore ? `; restore round trip ok (${fmt(report.restore.ms)})` : ''}`,
    report.collab ? `  shared editing on ${report.collab.length} biggest pages: ${report.collab.filter((p) => p.identical && p.stored && p.untouched).length} identical; slowest ${fmt(Math.max(0, ...report.collab.map((p) => p.ms ?? 0)))}; heap ${report.collabHeapMB} MB` : '',
    report.exportImport ? `  export → import: ${report.exportImport.zipMB} MB, ${fmt(report.exportImport.exportMs)} + ${fmt(report.exportImport.importMs)}, same archive` : '',
    report.server ? `  server: up in ${fmt(report.server.startMs)}${report.browser ? `; chart with ${report.browser.cards} cards, ${report.browser.errors} script errors (${report.browser.screenshot})` : ''}` : '',
    `  times: ${Object.entries(timings).map(([k, v]) => `${k} ${fmt(v)}`).join(', ')}`,
    ...notes.map((n) => `  note: ${n}`),
    ...anomalies.map((a) => `  ANOMALY: ${a}`),
  ].filter(Boolean)
  fs.writeFileSync(path.join(outDir, 'report.txt'), lines.join('\n') + '\n')
  console.log(lines.join('\n') + `\n  report: ${path.relative(root, outDir)}/report.txt\n`)
  return report.ok
}

let failed = 0
for (const t of targets) if (!(await rehearse(t))) failed++
if (targets.length > 1) console.log(`${targets.length - failed} of ${targets.length} rehearsals passed`)
process.exit(failed ? 1 : 0)
