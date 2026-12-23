// The parts of the release rehearsal that run the app's own code (scripts/rehearse-release.mjs starts this once per step, with
// DATA_DIR set to a COPY of the archive). Loaded through scripts/fixture-loader.mjs with TAG_DIR at the repository root.
//   migrate            open the copy the way the app starts: a pending restore, schema migrations, data migrations
//   collab <n>         start the shared editing state of the n biggest pages, as the first person to open each would
//   export <zip>       the archive copy the owner downloads in Settings
//   import <zip>       the same copy restored into this (empty) folder, as Settings → Restore does
// The result goes to stdout as one line: @@RESULT <json>.
import { createWriteStream } from 'node:fs'
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createHash } from 'node:crypto'
import * as Y from 'yjs'

const [cmd, arg] = process.argv.slice(2)
const dir = process.env.DATA_DIR!
const done = (r: unknown) => { process.stdout.write(`\n@@RESULT ${JSON.stringify(r)}\n`); process.exit(0) }
const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex')
const logged: string[] = []
const keep = (...a: unknown[]) => logged.push(a.map((x) => (x instanceof Error ? x.message : String(x))).join(' '))
console.log = keep
console.warn = keep

async function main() {
  if (cmd === 'migrate') {
    const Database = (await import('better-sqlite3')).default
    const journal = JSON.parse(fs.readFileSync(path.resolve('drizzle/meta/_journal.json'), 'utf8')) as { entries: { when: number; tag: string }[] }
    const tagOf = (when: number) => journal.entries.find((e) => e.when === when)?.tag ?? String(when)
    const has = (db: InstanceType<typeof Database>, t: string) => !!db.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(t)
    const read = () => {
      const file = path.join(dir, 'family.db')
      if (!fs.existsSync(file)) return { schema: [] as string[], data: [] as string[] }
      const db = new Database(file, { readonly: true })
      try {
        return {
          schema: has(db, '__drizzle_migrations') ? (db.prepare('select created_at from __drizzle_migrations').pluck().all() as number[]).map(tagOf) : [],
          data: has(db, 'data_migrations') ? (db.prepare('select id from data_migrations').pluck().all() as string[]) : [],
        }
      } finally { db.close() }
    }
    const pendingRestore = fs.existsSync(path.join(dir, 'restore-pending'))
    const before = pendingRestore ? { schema: [], data: [] } : read()
    const steps: { name: string; done: number; at: number }[] = []
    const { openAt } = await import('../lib/db')
    const t = Date.now()
    const db = openAt(dir, { step: (name, n) => { steps.push({ name, done: n, at: Date.now() - t }) } })
    const ms = Date.now() - t
    const sqlite = db.$client
    const after = { schema: (sqlite.prepare('select created_at from __drizzle_migrations').pluck().all() as number[]).map(tagOf), data: has(sqlite as never, 'data_migrations') ? (sqlite.prepare('select id, summary from data_migrations').all() as { id: string; summary: string }[]) : [] }
    sqlite.pragma('wal_checkpoint(TRUNCATE)')
    sqlite.close()
    return done({
      ms, steps, log: logged, pendingRestore,
      schemaApplied: after.schema.filter((m) => !before.schema.includes(m)),
      dataApplied: after.data.filter((m) => !before.data.includes(m.id)).map((m) => ({ id: m.id, summary: JSON.parse(m.summary || '{}') })),
      schemaTotal: after.schema.length,
    })
  }

  if (cmd === 'collab') {
    const { getDb } = await import('../lib/db')
    const { join, leave, inspect, resetDocs } = await import('../lib/sync-server/doc-store')
    const { normalize, jsonFromDoc } = await import('../lib/sync-server/page-doc')
    const sqlite = getDb().$client
    const n = Number(arg ?? 10)
    const pages = sqlite.prepare('select id, title, content, length(content) as bytes from pages order by length(content) desc limit ?').all(n) as { id: string; title: string; content: string; bytes: number }[]
    const out = []
    for (const p of pages) {
      const t = Date.now()
      const r: Record<string, unknown> = { id: p.id, bytes: p.bytes }
      try {
        const json = JSON.parse(p.content) as unknown[]
        join(p.id, { id: 'rehearsal', userId: 'rehearsal', send: () => {}, close: () => {} })
        const live = inspect(p.id)
        r.ms = Date.now() - t
        const want = JSON.stringify(normalize(json))
        r.identical = JSON.stringify(live?.blocks) === want
        r.rawIdentical = JSON.stringify(live?.blocks) === JSON.stringify(json)
        r.titleSame = live?.title === p.title
        leave(p.id, 'rehearsal')
        // What was stored for the next person: read back from the table, as a restart would.
        const row = sqlite.prepare('select state, epoch from page_ydocs where page_id = ?').get(p.id) as { state: Buffer; epoch: string } | undefined
        r.stored = !!row
        if (row) { const d = new Y.Doc(); Y.applyUpdate(d, new Uint8Array(row.state)); r.storedIdentical = JSON.stringify(jsonFromDoc(d)) === want; r.stateBytes = row.state.length }
        // Opening a page must not write it.
        const now = sqlite.prepare('select content from pages where id = ?').pluck().get(p.id) as string
        r.pageUntouched = sha(now) === sha(p.content)
      } catch (e) { r.error = (e as Error).message }
      out.push(r)
    }
    resetDocs()
    return done({ pages: out, heapMB: Math.round(process.memoryUsage().heapUsed / 1048576), log: logged })
  }

  if (cmd === 'export') {
    const { getDb } = await import('../lib/db')
    const { archiveStream } = await import('../lib/ops/archive')
    const owner = getDb().$client.prepare(`select id, name from "user" where role = 'owner' limit 1`).get() as { id: string; name: string } | undefined
    const t = Date.now()
    const { stream } = await archiveStream({ userId: owner?.id ?? 'rehearsal', name: owner?.name ?? 'rehearsal', role: 'owner', personId: null } as never)
    await pipeline(stream, createWriteStream(arg))
    return done({ ms: Date.now() - t, bytes: fs.statSync(arg).size, log: logged })
  }

  if (cmd === 'import') {
    fs.mkdirSync(dir, { recursive: true })
    const { stageRestore } = await import('../lib/ops/archive')
    const t = Date.now()
    const report = await stageRestore(arg)
    return done({ ms: Date.now() - t, report, log: logged })
  }
  throw new Error(`unknown step ${cmd}`)
}

main().catch((e) => { process.stdout.write(`\n@@RESULT ${JSON.stringify({ error: (e as Error).stack ?? String(e), log: logged })}\n`); process.exit(1) })
