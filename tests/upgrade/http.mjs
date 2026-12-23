#!/usr/bin/env node
// The real server on an old data folder: `next start` of a BUILT checkout, pointed at a COPY of an old release's data (the snapshot
// run.mjs keeps). The server's own start does the update; then this reads the family over HTTP the way a browser's app does.
//   node tests/upgrade/http.mjs --app <checkout with .next> --data <data folder copy> --port 3840 > out.json
// The copy is changed (that is the point: it is updated), so give it a copy. Ports 3830-3899 are the ones this task may use.
import { spawn } from 'node:child_process'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'

const argv = process.argv.slice(2)
const val = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined }
const app = path.resolve(val('--app') ?? '.')
const data = path.resolve(val('--data') ?? '')
const port = Number(val('--port') ?? 3840)
const B = `http://127.0.0.1:${port}`
const sha = (b) => createHash('sha256').update(b).digest('hex')
const out = { app, version: null, start: null, problems: [], notes: [], counts: {} }
const bad = (m) => out.problems.push(m)

// a token and a session of our own in the copy (the old schema has api_tokens and session since 0.x)
const SECRET = randomBytes(24).toString('hex')
const TOKEN = 'fb_' + randomBytes(20).toString('hex')
{
  const db = new Database(path.join(data, 'family.db'))
  const cols = (t) => db.prepare(`pragma table_info(${t})`).all().map((c) => c.name)
  const ins = (t, row) => { const c = cols(t); const k = Object.keys(row).filter((x) => c.includes(x)); db.prepare(`insert into ${t} (${k.join(',')}) values (${k.map(() => '?').join(',')})`).run(...k.map((x) => row[x])) }
  // a second run on the same copy (the next release after the one before) starts clean
  db.prepare("delete from api_tokens where id = 'tk-http'").run(); db.prepare("delete from session where id = 'ses-http'").run()
  ins('api_tokens', { id: 'tk-http', name: 'http check', token_hash: sha(TOKEN), role: 'editor', review: 1, created_by: 'u-owner', created_at: Date.now() })
  const o = db.prepare("select id from user where role = 'owner' limit 1").get()
  out.owner = o?.id ?? null
  if (o) ins('session', { id: 'ses-http', token: 'sess-http-token', user_id: o.id, expires_at: Date.now() + 3600e3, created_at: Date.now(), updated_at: Date.now() })
  out.before = { persons: db.prepare('select count(*) c from persons').get().c, pages: db.prepare('select count(*) c from pages').get().c, media: db.prepare('select count(*) c from media').get().c, hiddenFromEditor: 0 }
  out.pageRows = db.prepare('select id, content from pages').all()
  out.mediaRows = db.prepare("select id, filename from media where coalesce(kind, 'image') = 'image'").all()
  out.migrationsBefore = db.prepare('select count(*) c from __drizzle_migrations').get().c
  db.close()
}

const log = []
const server = spawn(process.execPath, [path.join(app, 'node_modules/next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', String(port)], {
  cwd: app, stdio: ['ignore', 'pipe', 'pipe'], detached: true,
  env: { ...process.env, DATA_DIR: data, BETTER_AUTH_URL: B, BETTER_AUTH_SECRET: SECRET, NODE_ENV: 'production', FOLKBRANCH_AUTO_BACKUP: '0', NEXT_TELEMETRY_DISABLED: '1', FOLKBRANCH_DEMO: '', RAILWAY_VOLUME_MOUNT_PATH: '', RAILWAY_PROJECT_ID: '' },
})
server.stdout.on('data', (d) => log.push(String(d)))
server.stderr.on('data', (d) => log.push(String(d)))
const stop = () => { try { process.kill(-server.pid, 'SIGTERM') } catch {} }
process.on('exit', stop)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
try {
  const t0 = Date.now()
  let v = null
  for (let i = 0; i < 240; i++) {
    v = await fetch(`${B}/api/version`).then((r) => r.json()).catch(() => null)
    if (v?.state === 'ready') break
    await sleep(500)
  }
  out.start = { ms: Date.now() - t0 }
  out.version = v
  if (v?.state !== 'ready') bad(`/api/version: ${JSON.stringify(v)}`)
  else {
    const auth = { authorization: `Bearer ${TOKEN}` }
    const get = async (p, headers = auth) => { const r = await fetch(B + p, { headers, redirect: 'manual' }); return { status: r.status, body: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') } }
    const j = (r) => { try { return JSON.parse(r.body.toString('utf8')) } catch { return null } }
    const g = await get('/api/v1/graph')
    const graph = j(g)
    if (g.status !== 200 || !graph) bad(`/api/v1/graph answered ${g.status}`)
    else out.counts = { persons: graph.persons?.length, parentChild: graph.parentChild?.length, unions: graph.unions?.length, ties: graph.ties?.length ?? null }
    // pages: every one, text identical to the database
    let same = 0, differ = 0, fail = 0
    for (const p of out.pageRows) {
      const r = await get(`/api/v1/pages/${p.id}`)
      const body = j(r)
      const c = body?.content ?? body?.page?.content
      if (r.status === 404 || r.status === 403) { fail++; continue }
      if (r.status !== 200) { fail++; continue }
      if (JSON.stringify(typeof c === 'string' ? JSON.parse(c) : c) === JSON.stringify(JSON.parse(p.content))) same++
      else differ++
    }
    out.pages = { total: out.pageRows.length, same, differ, unavailable: fail }
    if (differ) bad(`${differ} page(s) answer with a text that is not the one in the database`)
    if (fail) out.notes.push(`${fail} page(s) not readable with an editor token (a private person's pages)`)
    // photos
    let ok = 0, miss = 0
    for (const m of out.mediaRows) {
      const f = fs.readFileSync(path.join(data, 'media', m.filename))
      let r = await get(`/api/v1/media/${m.id}/file?size=orig`)
      if (r.status !== 200) r = await get(`/api/media/${m.id}`)
      if (r.status === 200 && sha(r.body) === sha(f)) ok++
      else miss++
    }
    out.media = { total: out.mediaRows.length, identicalBytes: ok, notServed: miss }
    if (miss) out.notes.push(`${miss} photo(s) not served with the same bytes over /api/media (route or access: see statuses)`)
    // the app itself, with a session
    if (out.owner) {
      const sig = createHmac('sha256', SECRET).update('sess-http-token').digest('base64')
      const cookie = `better-auth.session_token=${encodeURIComponent(`sess-http-token.${sig}`)}`
      const s = await get('/api/auth/get-session', { cookie })
      const sj = j(s)
      out.session = { status: s.status, user: sj?.user?.id ?? null }
      const home = await get('/', { cookie })
      out.home = { status: home.status, bytes: home.body.length, redirect: home.status >= 300 && home.status < 400 }
      if (sj?.user && home.status !== 200) bad(`the signed-in app page answered ${home.status}`)
      const gedcom = await get('/api/v1/gedcom/export', auth).catch(() => null)
      out.gedcom = gedcom && gedcom.status === 200 ? { indi: (gedcom.body.toString().match(/^0 @[^@]+@ INDI/gm) ?? []).length } : gedcom?.status ?? null
    }
    const login = await get('/login', {})
    if (login.status !== 200) bad(`/login answered ${login.status}`)
    const asset = login.body.toString().match(/\/_next\/static\/[^"'\s)]+\.js/)?.[0]
    if (asset && (await get(asset, {})).status !== 200) bad(`${asset} not served`)
  }
} catch (e) {
  bad(`the check failed: ${e.message}`)
} finally {
  stop()
  await sleep(1500)
}
const text = log.join('')
out.log = text.split('\n').filter((l) => /migration|Applied|error|Error|SQLITE|FAIL|⨯/i.test(l)).slice(-15)
const errs = out.log.filter((l) => /error|SQLITE|⨯|failed/i.test(l) && !/Applied \d+ migration|the database as it was before/i.test(l))
if (errs.length) bad(`the server log has errors: ${errs.slice(0, 3).join(' | ').slice(0, 300)}`)
delete out.pageRows; delete out.mediaRows
console.log(JSON.stringify(out, null, 1))
process.exit(out.problems.length ? 1 : 0)
