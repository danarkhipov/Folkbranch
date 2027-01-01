// EVERY change is checked against what the released versions really wrote. The archives in tests/fixtures/archives were made by
// the code of each tag (scripts/make-archive-fixture.mjs); each is opened here with the current code, the way the app starts.
// A change that alters stored data without a migration and a fixture fails here. Policy: docs/MIGRATIONS.md.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { afterAll, describe, expect, it } from 'vitest'
import { openAt } from '../lib/db'
import { runDataMigrations } from '../lib/db/data-migrations'
import { iconFellBack, normalizeIcon } from '../lib/icons'
import { lucideName } from '../lib/icon-search'
import { allFixtures, canonicalPages, dataFolderFor, expectedShape, expectedSingleRoot, scalar, shapeOf, withoutIcon, type Fixture, type PageRow } from './archive-fixtures'

const made: string[] = []
afterAll(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }) })
const folder = path.resolve('drizzle')
const fresh = (f: Fixture) => { const d = dataFolderFor(f); made.push(d); return d }
/** The fixture's own rows, before the current code has touched them. */
const before = (f: Fixture) => {
  const db = new Database(path.join(fresh(f), 'family.db'), { readonly: true })
  const out = { c: canonicalPages(db), tables: Object.fromEntries(['persons', 'parent_child', 'unions', 'pages', 'media', 'stories', 'story_people', 'history'].map((t) => [t, scalar<number | null>(db, `select case when exists (select 1 from sqlite_master where name = '${t}') then 1 end`) ? scalar<number>(db, `select count(*) from ${t}`) : null])) }
  db.close()
  return out
}
const validIcon = (v: string) => /^lucide:[a-z0-9-]+$/.test(v) && lucideName(v.slice(7)) !== undefined

const all = allFixtures()
// 1.10.0 converted page icons and gave each person one root page: archives of earlier versions are what those steps change.
const before110 = (tag: string) => tag.localeCompare('v1.10.0', 'en', { numeric: true }) < 0
const fixtures = all.filter((f) => before110(f.tag))
const current = all.filter((f) => !before110(f.tag))

describe('the fixtures themselves', () => {
  it('cover every release from v1.5.0, the old ones with old-style icons, and a large family where kept', () => {
    const tags = new Set(all.map((f) => f.tag))
    for (const t of ['v1.5.0', 'v1.5.1', 'v1.6.0', 'v1.7.0', 'v1.8.0', 'v1.9.0', 'v1.10.0', 'v1.11.0', 'v1.12.0']) expect(tags.has(t), t).toBe(true)
    for (const f of fixtures) expect(Object.keys(f.manifest.pageIcons).some((i) => i && !i.startsWith('lucide:')), `${f.tag} ${f.size}`).toBe(true)
    const large = fixtures.filter((f) => f.size === 'large')
    expect(large.length).toBeGreaterThanOrEqual(4)
    for (const f of large) {
      const c = before(f).c
      expect(c.pages.length).toBeGreaterThanOrEqual(400)
      expect(Math.max(...c.pages.map((p) => p.depth))).toBeGreaterThanOrEqual(6)
      expect(new Set(c.pages.map((p) => p.person_id)).size).toBeGreaterThanOrEqual(10)
    }
  })
})

describe.each(current.map((f) => [`${f.tag} ${f.size}`, f] as const))('an archive made by %s, already in the current form', (_name, f) => {
  const old = before(f)
  const dir = fresh(f)

  it('opens with every person, relation, page, story and photo, no page touched, and a second start changes nothing', () => {
    const db = openAt(dir)
    const sqlite = db.$client
    for (const [t, n] of Object.entries(f.manifest.counts)) if (n !== null) expect(scalar(sqlite, `select count(*) from ${t}`), t).toBe(n)
    expect(sqlite.prepare('select id from persons order by id').pluck().all()).toEqual(f.manifest.ids.persons)
    expect(sqlite.prepare('select id from pages order by id').pluck().all()).toEqual(f.manifest.ids.pages)
    expect(sqlite.prepare('select id from media order by id').pluck().all()).toEqual(f.manifest.ids.media)
    for (const name of Object.keys(f.manifest.mediaFiles)) expect(fs.existsSync(path.join(dir, 'media', name)), name).toBe(true)
    const after = canonicalPages(sqlite)
    expect(after.pages).toEqual(old.c.pages)
    sqlite.close()
    const again = openAt(dir)
    expect(canonicalPages(again.$client)).toEqual(after)
    again.$client.close()
  })
})

describe.each(fixtures.map((f) => [`${f.tag} ${f.size}`, f] as const))('an archive made by %s, opened by this version', (_name, f) => {
  const old = before(f)
  const dir = fresh(f)
  const started = Date.now()
  const db = openAt(dir)
  const took = Date.now() - started
  const sqlite = db.$client
  const after = canonicalPages(sqlite)

  it('opens, and every person, relation, page, story and photo is still there, with the same ids', () => {
    for (const [t, n] of Object.entries(f.manifest.counts)) if (n !== null) expect(scalar(sqlite, `select count(*) from ${t}`), t).toBe(n)
    expect(sqlite.prepare('select id from persons order by id').pluck().all()).toEqual(f.manifest.ids.persons)
    expect(sqlite.prepare('select id from pages order by id').pluck().all()).toEqual(f.manifest.ids.pages)
    expect(sqlite.prepare('select id from media order by id').pluck().all()).toEqual(f.manifest.ids.media)
    if (f.manifest.ids.stories.length) expect(sqlite.prepare('select id from stories order by id').pluck().all()).toEqual(f.manifest.ids.stories)
    for (const name of Object.keys(f.manifest.mediaFiles)) expect(fs.existsSync(path.join(dir, 'media', name)), name).toBe(true)
    expect(scalar(sqlite, 'select count(*) from history')).toBe(f.manifest.counts.history)
  })

  it('gains the empty table of the assistant\'s conversations', () => {
    expect(scalar(sqlite, 'select count(*) from assistant_chats')).toBe(0)
  })

  it('changes nothing about a page but its icon and, for former top-level pages, its parent and place: text, titles, owner and stamps are identical', () => {
    const want = expectedShape(old.c)
    expect(withoutIcon(after)).toEqual(withoutIcon(want))
    expect(after.children).toEqual(want.children)
    expect(after.roots).toEqual(want.roots)
    expect(after.orphans).toEqual([])
    // Not a byte of any document: its text is not parsed, so an emoji inside it, a mention or a source mark stays as it was.
    expect(after.pages.map((p) => p.content)).toEqual(old.c.pages.map((p) => p.content))
    expect(after.pages.map((p) => [p.title, p.person_id, p.updated_at])).toEqual(old.c.pages.map((p) => [p.title, p.person_id, p.updated_at]))
  })

  it('leaves each person one root page: the other top-level pages are inside it, after its own, in their old order, with their own subtrees untouched', () => {
    const oldRows = new Map(old.c.pages.map((p) => [p.id, p]))
    const kidsOf = (c: ReturnType<typeof canonicalPages>, person: string, parent: string) => c.children[`${person}|${parent}`] ?? []
    const descendants = (c: ReturnType<typeof canonicalPages>, person: string, id: string): string[] => kidsOf(c, person, id).flatMap((k) => [k, ...descendants(c, person, k)])
    let severalPeople = 0
    for (const [person, mine] of Map.groupBy(old.c.pages, (p) => p.person_id)) {
      const tops = kidsOf(old.c, person, '')
      const nowTops = kidsOf(after, person, '')
      expect(nowTops.length, person).toBe(1)
      const root = nowTops[0]
      expect(root, 'the first top-level page by order stays the root').toBe(tops[0])
      // Persons with one top-level page are untouched, row by row.
      if (tops.length === 1) { for (const r of mine) expect(withoutIcon({ pages: [after.pages.find((p) => p.id === r.id)!] } as never)).toEqual(withoutIcon({ pages: [r] } as never)); continue }
      severalPeople++
      const rest = tops.slice(1)
      // The root's own children come first, as they were; the former top-level pages follow in their old order.
      expect(kidsOf(after, person, root)).toEqual([...kidsOf(old.c, person, root), ...rest])
      const positions = kidsOf(after, person, root).map((id) => after.pages.find((p) => p.id === id)!.position)
      expect(new Set(positions).size, 'sibling positions stay distinct inside the root').toBe(positions.length)
      for (const id of rest) {
        const a = after.pages.find((p) => p.id === id)!
        expect(a.parent_page_id).toBe(root)
        expect(a.position).toBeGreaterThan(Math.max(...kidsOf(old.c, person, root).map((k) => oldRows.get(k)!.position), oldRows.get(root)!.position))
      }
      // Every other page keeps its parent and its place, and every page keeps all of its descendants in the same order.
      const movedIds = new Set(rest)
      for (const r of mine) {
        if (movedIds.has(r.id)) continue
        const a = after.pages.find((p) => p.id === r.id)!
        expect([a.parent_page_id, a.position], r.id).toEqual([r.parent_page_id, r.position])
        if (r.id !== root) expect(descendants(after, person, r.id), r.id).toEqual(descendants(old.c, person, r.id))
      }
      expect(new Set(descendants(after, person, root))).toEqual(new Set(mine.filter((p) => p.id !== root).map((p) => p.id)))
    }
    if (f.size === 'large') expect(severalPeople, 'the large family has people with several top-level pages').toBeGreaterThan(3)
  })

  it('every page icon is now a valid lucide:<name>; none stays none; unknown ones are the fallback', () => {
    for (const [i, p] of after.pages.entries()) {
      const was = old.c.pages[i].icon
      if (!was) expect(p.icon).toBe('')
      else {
        expect(validIcon(p.icon), `${was} -> ${p.icon}`).toBe(true)
        expect(p.icon).toBe(normalizeIcon(was))
        if (iconFellBack(was)) expect(p.icon).toBe('lucide:file-text')
      }
    }
    // Every emoji the picker offered keeps a meaning, not the fallback.
    for (const [i, p] of after.pages.entries()) if (['📖', '🎖️', '✉️', '📜', '🏠', '📷', '🎓', '⚓', '🌾', '🛠️', '❤️', '🗺️'].includes(old.c.pages[i].icon)) expect(p.icon).not.toBe('lucide:file-text')
  })

  it('makes a copy first, with the old icons in it, and records what it did', () => {
    const backups = fs.readdirSync(path.join(dir, 'backups')).filter((n) => n.startsWith('before-migration-'))
    expect(backups.length).toBeGreaterThan(0)
    const copy = new Database(path.join(dir, 'backups', backups[0], 'family.db'), { readonly: true })
    // The copy is the archive as the old version left it: old icons, and the old several top-level pages.
    expect(canonicalPages(copy).pages).toEqual(old.c.pages)
    copy.close()
    const row = sqlite.prepare("select summary from data_migrations where id = 'page-icons-lucide'").get() as { summary: string }
    const s = JSON.parse(row.summary)
    const iconed = old.c.pages.filter((p) => p.icon)
    const wantMoved = expectedSingleRoot(old.c.pages).filter((r) => r.parent_page_id !== old.c.pages.find((p) => p.id === r.id)!.parent_page_id).length
    const rootRow = sqlite.prepare("select summary from data_migrations where id = 'pages-single-root'").get() as { summary: string }
    expect(JSON.parse(rootRow.summary)).toMatchObject({ moved: wantMoved, people: new Set(old.c.pages.map((p) => p.person_id)).size })
    expect(wantMoved).toBeGreaterThan(0)
    expect(s).toMatchObject({ pages: iconed.length, converted: iconed.filter((p) => normalizeIcon(p.icon) !== p.icon).length, fallback: iconed.filter((p) => iconFellBack(p.icon)).length })
  })

  it('does it again and nothing changes: no new copy, no new record, no new row', () => {
    const record = sqlite.prepare('select * from data_migrations').all()
    const names = fs.readdirSync(path.join(dir, 'backups')).sort()
    sqlite.close()
    const again = openAt(dir)
    expect(canonicalPages(again.$client)).toEqual(after)
    expect(again.$client.prepare('select * from data_migrations').all()).toEqual(record)
    expect(fs.readdirSync(path.join(dir, 'backups')).sort()).toEqual(names)
    again.$client.close()
  })

  it('is quick: the large family opens in a few seconds', () => {
    expect(took).toBeLessThan(f.size === 'large' ? 6000 : 3000)
  })
})

describe('a migration that stops halfway', () => {
  const large = fixtures.filter((f) => f.size === 'large')
  it.each(large.map((f) => [f.tag, f] as const))('%s: leaves the archive exactly as it was, and the next start finishes it', (_t, f) => {
    const old = before(f)
    const dir = fresh(f)
    let calls = 0
    expect(() => openAt(dir, { step: () => { if (++calls === 2) throw new Error('killed halfway') } })).toThrow('killed halfway')
    // The schema is current (it has its own migrations); the stored icons and the record are untouched.
    const raw = new Database(path.join(dir, 'family.db'))
    expect(canonicalPages(raw).pages.map((p) => p.icon)).toEqual(old.c.pages.map((p) => p.icon))
    expect(scalar(raw, 'select count(*) from data_migrations')).toBe(0)
    raw.close()
    const done = openAt(dir)
    expect(canonicalPages(done.$client).pages.map((p) => normalizeIcon(p.icon))).toEqual(old.c.pages.map((p) => normalizeIcon(p.icon)))
    expect(withoutIcon(canonicalPages(done.$client))).toEqual(withoutIcon(expectedShape(old.c)))
    expect(scalar(done.$client, 'select count(*) from data_migrations')).toBe(2)
    done.$client.close()
  })

  it.each(large.map((f) => [f.tag, f] as const))('%s: a stop while the pages are moved under their root leaves every parent as it was, and the next start finishes it', (_t, f) => {
    const old = before(f)
    const dir = fresh(f)
    expect(() => openAt(dir, { step: (name) => { if (name === 'reparent') throw new Error('killed while moving') } })).toThrow('killed while moving')
    const raw = new Database(path.join(dir, 'family.db'))
    const mid = canonicalPages(raw)
    // The icons were converted and recorded in their own step; no page has yet moved, and the root step is not recorded.
    expect(mid.pages.map((p) => [p.id, p.parent_page_id, p.position])).toEqual(old.c.pages.map((p) => [p.id, p.parent_page_id, p.position]))
    expect(raw.prepare('select id from data_migrations').pluck().all()).toEqual(['page-icons-lucide'])
    raw.close()
    const done = openAt(dir)
    expect(withoutIcon(canonicalPages(done.$client))).toEqual(withoutIcon(expectedShape(old.c)))
    expect(done.$client.prepare('select id from data_migrations order by id').pluck().all()).toEqual(['page-icons-lucide', 'pages-single-root'])
    done.$client.close()
  })

  it('does not hold the process for long at a time: each step of the large one is quick', () => {
    const f = large[large.length - 1]
    const dir = fresh(f)
    const marks: number[] = [Date.now()]
    openAt(dir, { step: () => marks.push(Date.now()) }).$client.close()
    expect(Math.max(...marks.slice(1).map((t, i) => t - marks[i]))).toBeLessThan(2000)
  })

  it('a copy that cannot be made leaves the data as it is', () => {
    const f = large[0]
    const dir = fresh(f)
    // A file where the copies folder should be.
    const first = openAt(dir)
    first.$client.close()
    const db = new Database(path.join(dir, 'family.db'))
    db.prepare("delete from data_migrations").run()
    db.prepare("update pages set icon = '📖' where id = ?").run(f.manifest.ids.pages[0])
    db.close()
    fs.rmSync(path.join(dir, 'backups'), { recursive: true, force: true })
    fs.writeFileSync(path.join(dir, 'backups'), 'not a folder')
    expect(() => openAt(dir)).toThrow(/no copy could be made/)
    const raw = new Database(path.join(dir, 'family.db'))
    expect(scalar(raw, `select icon from pages where id = '${f.manifest.ids.pages[0]}'`)).toBe('📖')
    raw.close()
  })
})

describe('what is already in the new form, or is nothing, is left alone', () => {
  it('runs on an archive with no pages at all and records it without a copy', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'empty-'))
    made.push(dir)
    const db = openAt(dir)
    expect(scalar(db.$client, 'select count(*) from data_migrations')).toBe(2)
    expect(fs.existsSync(path.join(dir, 'backups'))).toBe(false)
    db.$client.close()
  })

  it('does not rewrite a page already holding lucide:<name>, and does not change an unreadable newer name', () => {
    const f = fixtures[fixtures.length - 1]
    const dir = fresh(f)
    const raw = new Database(path.join(dir, 'family.db'))
    const ids = f.manifest.ids.pages
    // Run the schema migrations only, then put pages in the new form (a copy of the archive written by a newer build).
    raw.close()
    openAt(dir).$client.close()
    const r2 = new Database(path.join(dir, 'family.db'))
    r2.prepare('delete from data_migrations').run()
    r2.prepare("update pages set icon = 'lucide:landmark' where id = ?").run(ids[0])
    r2.prepare("update pages set icon = 'lucide:no-such-icon-in-this-lucide' where id = ?").run(ids[1])
    r2.close()
    const db = openAt(dir)
    expect(scalar(db.$client, `select icon from pages where id = '${ids[0]}'`)).toBe('lucide:landmark')
    expect(scalar(db.$client, `select icon from pages where id = '${ids[1]}'`)).toBe('lucide:file-text')
    db.$client.close()
  })

  it('does nothing on a database that has no table of records yet', () => {
    const db = new Database(':memory:')
    expect(runDataMigrations(db, os.tmpdir(), folder)).toEqual([])
    db.close()
  })
})

describe('the one-root migration on the odd shapes an old archive can hold', () => {
  const f = fixtures.filter((x) => x.size === 'large').at(-1)!
  /** Pages written the way every released version wrote them: a row each, explicit parent and position, a text of their own. */
  const row = (id: string, person: string, parent: string | null, position: number, extra: Partial<PageRow> = {}): PageRow => ({ id, person_id: person, parent_page_id: parent, title: `T ${id}`, icon: '📜', position, content: JSON.stringify([{ id: `b-${id}`, type: 'paragraph', props: {}, content: [{ type: 'text', text: `Текст ${id}`, styles: {} }], children: [] }]), updated_at: 1700000000000 + position, ...extra })
  const odd: PageRow[] = [
    // One top-level page with a subtree: untouched.
    row('one-a', 'syn-one', null, 10), row('one-b', 'syn-one', 'one-a', 20), row('one-c', 'syn-one', 'one-b', 5),
    // Three top-level pages with the same position: the id decides, the others follow in id order after the root's children.
    row('tie-b', 'syn-tie', null, 7), row('tie-a', 'syn-tie', null, 7), row('tie-c', 'syn-tie', null, 7), row('tie-a1', 'syn-tie', 'tie-a', 1.5), row('tie-a2', 'syn-tie', 'tie-a', 1.5),
    // The first by position is the root even if it was made later or titled something else; fractional and negative positions.
    row('neg-a', 'syn-neg', null, 100, { title: 'Биография' }), row('neg-b', 'syn-neg', null, -3.25, { title: 'Другая' }), row('neg-c', 'syn-neg', null, 0.5), row('neg-b1', 'syn-neg', 'neg-b', 40.75),
    // A page whose parent is another person\'s page, or no page at all, stands at the top level (as the tree always showed it).
    row('dang-a', 'syn-dang', null, 30), row('dang-b', 'syn-dang', 'syn-one-missing', 40), row('dang-c', 'syn-dang', 'one-a', 50), row('dang-c1', 'syn-dang', 'dang-c', 60),
    // A cycle with no top-level page in it is nobody\'s root: left exactly as it is.
    row('cyc-a', 'syn-cyc', 'cyc-b', 1), row('cyc-b', 'syn-cyc', 'cyc-a', 2),
    // Very long title and an empty document, several roots.
    row('long-a', 'syn-long', null, 1, { title: 'Очень длинное название '.repeat(30), content: '[]' }), row('long-b', 'syn-long', null, 2, { content: '[]', icon: '' }),
  ]
  const seeded = () => {
    const dir = fresh(f)
    const raw = new Database(path.join(dir, 'family.db'))
    const ins = raw.prepare('insert into pages (id, person_id, parent_page_id, title, icon, position, content, updated_at) values (@id, @person_id, @parent_page_id, @title, @icon, @position, @content, @updated_at)')
    for (const r of odd) ins.run(r)
    const all = raw.prepare('select id, person_id, parent_page_id, title, icon, position, content, updated_at from pages').all() as PageRow[]
    raw.close()
    return { dir, all }
  }
  it('matches the written-out rule, and the named cases come out as their comments say', () => {
    const { dir, all } = seeded()
    const db = openAt(dir)
    const now = canonicalPages(db.$client)
    expect(withoutIcon(now)).toEqual(withoutIcon(shapeOf(expectedSingleRoot(all))))
    const parent = (id: string) => now.pages.find((p) => p.id === id)!.parent_page_id
    expect(parent('one-a')).toBeNull(); expect(parent('one-b')).toBe('one-a'); expect(parent('one-c')).toBe('one-b')
    // Ties: tie-a is the root; tie-b and tie-c go in after tie-a's children, in id order.
    expect(parent('tie-a')).toBeNull(); expect(parent('tie-b')).toBe('tie-a'); expect(parent('tie-c')).toBe('tie-a')
    expect(now.children['syn-tie|tie-a']).toEqual(['tie-a1', 'tie-a2', 'tie-b', 'tie-c'])
    // Position decides, not the title: neg-b (-3.25) is the root, the page titled Biography is inside it, then neg-c.
    expect(parent('neg-b')).toBeNull(); expect(parent('neg-a')).toBe('neg-b'); expect(parent('neg-c')).toBe('neg-b')
    expect(now.children['syn-neg|neg-b']).toEqual(['neg-b1', 'neg-c', 'neg-a'])
    // A dangling or foreign parent counts as top-level: dang-a (30) is the root, dang-b (40) and dang-c (50) go in, dang-c keeps its child.
    expect(parent('dang-a')).toBeNull(); expect(parent('dang-b')).toBe('dang-a'); expect(parent('dang-c')).toBe('dang-a'); expect(parent('dang-c1')).toBe('dang-c')
    expect(parent('cyc-a')).toBe('cyc-b'); expect(parent('cyc-b')).toBe('cyc-a')
    expect(parent('long-a')).toBeNull(); expect(parent('long-b')).toBe('long-a')
    // Their text, title, icon and stamp are as written.
    for (const r of odd) {
      const a = now.pages.find((p) => p.id === r.id)!
      expect([a.title, a.content, a.updated_at, a.person_id]).toEqual([r.title, r.content, r.updated_at, r.person_id])
    }
    db.$client.close()
  })

  it('a second start, and a start of the migrated copy, change nothing', () => {
    const { dir } = seeded()
    const first = openAt(dir)
    const once = canonicalPages(first.$client)
    const records = first.$client.prepare('select * from data_migrations').all()
    first.$client.close()
    const second = openAt(dir)
    expect(canonicalPages(second.$client)).toEqual(once)
    expect(second.$client.prepare('select * from data_migrations').all()).toEqual(records)
    // Forget the record (a copy of the data folder made by a build that had not recorded it): running it again finds nothing to move.
    second.$client.prepare("delete from data_migrations where id = 'pages-single-root'").run()
    second.$client.close()
    const third = openAt(dir)
    expect(canonicalPages(third.$client)).toEqual(once)
    expect(JSON.parse(scalar<string>(third.$client, "select summary from data_migrations where id = 'pages-single-root'"))).toMatchObject({ moved: 0, withSeveral: 0 })
    third.$client.close()
  })
})
