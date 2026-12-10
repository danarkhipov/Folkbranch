// An old archive reaching this version the other ways: restored from a copy the old version made, exported again and restored,
// and its history undone. The archives are the ones the released versions wrote (tests/fixtures/archives).
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import Database from 'better-sqlite3'
import { afterAll, describe, expect, it } from 'vitest'
import yazl from 'yazl'
import { DATA_DIR, getDb } from '../lib/db'
import { archiveStream, stageRestore } from '../lib/ops/archive'
import { undo, type Actor } from '../lib/ops/core'
import * as pages from '../lib/ops/pages'
import { readFixture, canonicalPages, expectedShape, withoutIcon, scalar, type Fixture } from './archive-fixtures'

const owner: Actor = { userId: 'u-owner', name: 'Ольга', role: 'owner', personId: null }
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'restore-published-'))
afterAll(() => fs.rmSync(work, { recursive: true, force: true }))
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')

/** The copy file the release's own "download archive" produced: family.db, its photos and a manifest, in an uncompressed zip. */
async function oldCopy(f: Fixture) {
  const zip = new yazl.ZipFile()
  const files: { path: string; size: number; sha256: string }[] = []
  const add = (name: string, b: Buffer) => { zip.addBuffer(b, name, { compress: false }); files.push({ path: name, size: b.length, sha256: sha(b) }) }
  add('family.db', f.db)
  for (const [n, b64] of Object.entries(f.manifest.mediaFiles)) add(`media/${n}`, Buffer.from(b64, 'base64'))
  const file = path.join(work, `${f.tag}-${f.size}.zip`)
  const probe = path.join(work, 'probe.db')
  fs.writeFileSync(probe, f.db)
  const p = new Database(probe, { readonly: true })
  const schema = scalar<number>(p, 'select max(created_at) from __drizzle_migrations')
  p.close()
  zip.addBuffer(Buffer.from(JSON.stringify({ format: 1, createdAt: '2026-01-01T00:00:00.000Z', schema, files })), 'manifest.json', { compress: false })
  zip.end()
  await pipeline(zip.outputStream, fs.createWriteStream(file))
  return file
}

/** Closes the open archive and clears the data folder, as a fresh server would find it. */
function emptyServer() {
  const g = globalThis as unknown as { __familyDb?: { $client: Database.Database } }
  g.__familyDb?.$client.close()
  delete g.__familyDb
  for (const n of fs.readdirSync(DATA_DIR)) fs.rmSync(path.join(DATA_DIR, n), { recursive: true, force: true })
}
const reopen = () => {
  const g = globalThis as unknown as { __familyDb?: { $client: Database.Database } }
  g.__familyDb?.$client.close()
  delete g.__familyDb
  return getDb().$client
}
const rawPages = (f: Fixture) => {
  const probe = path.join(work, 'raw.db')
  fs.writeFileSync(probe, f.db)
  const d = new Database(probe, { readonly: true })
  const c = canonicalPages(d)
  d.close()
  return c
}

const cases = [['v1.6.0', 'small'], ['v1.6.0', 'large'], ['v1.9.0', 'large'], ['v1.5.1', 'large'], ['v1.0.0', 'large']] as const

describe.each(cases)('%s (%s): restored from the copy the old version made', (tag, size) => {
  const f = readFixture(tag, size)!
  it('arrives with every page, in the same tree and order, and every icon in the current form', async () => {
    emptyServer()
    await stageRestore(await oldCopy(f))
    const db = reopen()
    const old = rawPages(f)
    const now = canonicalPages(db)
    // The old version's several top-level pages are inside the first one now; nothing else about the pages differs.
    const want = expectedShape(old)
    expect(withoutIcon(now)).toEqual(withoutIcon(want))
    expect(now.children).toEqual(want.children)
    expect(now.roots.length).toBe(new Set(old.pages.map((p) => p.person_id)).size)
    expect(now.pages.every((p) => !p.icon || /^lucide:[a-z0-9-]+$/.test(p.icon))).toBe(true)
    expect(scalar(db, 'select count(*) from persons')).toBe(f.manifest.counts.persons)
    expect(scalar(db, 'select count(*) from media')).toBe(f.manifest.counts.media)
    for (const n of Object.keys(f.manifest.mediaFiles)) expect(fs.existsSync(path.join(DATA_DIR, 'media', n))).toBe(true)
    expect(scalar(db, "select count(*) from data_migrations where id = 'page-icons-lucide'")).toBe(1)
    expect(scalar(db, "select count(*) from data_migrations where id = 'pages-single-root'")).toBe(1)
    expect(fs.readdirSync(path.join(DATA_DIR, 'backups')).some((n) => n.startsWith('before-migration-'))).toBe(true)
  })

  it('exported again and restored, keeps all of it', async () => {
    const before = canonicalPages(getDb().$client)
    const file = path.join(work, `again-${tag}-${size}.zip`)
    const { stream } = await archiveStream(owner)
    await pipeline(stream, fs.createWriteStream(file))
    await stageRestore(file)
    const db = reopen()
    expect(canonicalPages(db)).toEqual(before)
    // Nothing is converted a second time: the record says it was done, and the icons are already the new form.
    expect(scalar(db, 'select count(*) from data_migrations')).toBe(2)
  })

  it('the page tree can still be read, and a new page and a move work on it', () => {
    const first = f.manifest.ids.persons[0]
    const list = pages.listPages(owner, first)
    expect(list.length).toBeGreaterThan(0)
    expect(list.every((p) => !p.icon || p.icon.startsWith('lucide:'))).toBe(true)
    const id = pages.createPage(owner, { personId: first, title: 'Новая 🧵', icon: '🏠', parentPageId: list[0].id }).id
    expect(pages.getPage(owner, id).icon).toBe('lucide:house')
    // "To the top level" means inside the person's one root page, last.
    const root = list.find((p) => !p.parentPageId)!
    pages.updatePage(owner, id, { parentPageId: null, position: 0.5 })
    expect(pages.getPage(owner, id)).toMatchObject({ parentPageId: root.id, title: 'Новая 🧵' })
    expect(pages.listPages(owner, first).filter((p) => !p.parentPageId)).toHaveLength(1)
    // An old client that keeps making pages at the root is coerced the same way.
    const old = pages.createPage(owner, { personId: first, title: 'От старого клиента' })
    expect(pages.getPage(owner, old.id).parentPageId).toBe(root.id)
  })
})

describe('the history of an old version', () => {
  it("undoing an icon change an old version made works, whether or not its entry was converted", async () => {
    const f = readFixture('v1.9.0', 'large')!
    emptyServer()
    await stageRestore(await oldCopy(f))
    const db = reopen()
    const { pageId, historyId } = f.manifest.iconChange
    expect(scalar(db, `select icon from pages where id = '${pageId}'`)).toBe('lucide:medal')
    // The entry was converted with the pages, so the comparison undo makes still holds.
    expect(scalar<string>(db, `select changes from history where id = '${historyId}'`)).not.toMatch(/🎖/u)
    // And as an entry nobody converted (written back as the old version left it) it is still understood.
    db.prepare('update history set changes = ? where id = ?').run(scalar<string>(db, `select changes from history where id = '${historyId}'`).replace('lucide:medal', '🎖️').replace('lucide:book-open', '📖'), historyId)
    undo(owner, historyId, 'undo')
    expect(pages.getPage(owner, pageId).icon).toBe('lucide:book-open')
  })

  it('a draft from an agent that is still waiting, with an emoji, is converted too and applies', async () => {
    const f = readFixture('v1.9.0', 'small')!
    emptyServer()
    fs.mkdirSync(path.join(DATA_DIR, 'media'), { recursive: true })
    fs.writeFileSync(path.join(DATA_DIR, 'family.db'), f.db)
    // Write a pending proposal the way 1.9.0 did, before the current code has opened the file.
    const raw = new Database(path.join(DATA_DIR, 'family.db'))
    const ops = [{ op: 'create_page', args: { personId: f.manifest.ids.persons[0], title: 'От агента', icon: '🧵' }, text: 'x' }]
    raw.prepare("insert into proposals (id, author_id, author_kind, author_name, status, ops, id_map, created_at) values ('p1', 't1', 'token', 'Agent', 'pending', ?, '{}', 1)").run(JSON.stringify(ops))
    raw.close()
    const db = reopen()
    expect(JSON.parse(scalar<string>(db, "select ops from proposals where id = 'p1'"))[0].args.icon).toBe('lucide:spool')
  })
})
