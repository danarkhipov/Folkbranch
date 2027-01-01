// The server's side of pages edited together: what it keeps on disk and when, that the JSON stays the page, who may join, and
// that nothing acknowledged is lost through a crash, a write by another way, an undo, a broken cache or a copy of the archive.
import { admit, type Ctx } from '../lib/api/route-primitives'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { eq } from 'drizzle-orm'
import * as Y from 'yjs'
import { afterEach, describe, expect, it } from 'vitest'
import { syncRoutes } from '../lib/api/routes/sync'
import { getDb, schema } from '../lib/db'
import { searchArchive } from '../lib/ops/search'
import { writeOut } from '../lib/live'
import { type Actor, undo } from '../lib/ops/core'
import * as pages from '../lib/ops/pages'
import * as people from '../lib/ops/people'
import { listHistory, setUserRole } from '../lib/ops/settings'
import { applyEdit, EpochChanged, fromB64, inspect, join, persist, resetDocs, type DocClient } from '../lib/sync-server/doc-store'
import { applyJson, jsonFromDoc } from '../lib/sync-server/page-doc'
import { pageText } from '../lib/page-text'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const anna: Actor = { userId: 'anna', name: 'Anna', role: 'editor', personId: null }
const boris: Actor = { userId: 'boris', name: 'Boris', role: 'editor', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader', role: 'reader', personId: null }
const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
const stored = (id: string) => getDb().select().from(schema.pages).where(eq(schema.pages.id, id)).get()!
const textOf = (id: string) => pageText('', JSON.parse(stored(id).content))
let n = 0

function fresh(blocks = [para('Родился в деревне.')]) {
  const person = people.createPerson(owner, { givenName: `Совместный${++n}` })
  return pages.createPage(owner, { personId: person.id, title: 'Жизнь', content: blocks }).id
}

/** A browser on the page: its own copy of the shared state, kept in step by what the server sends it. */
function browser(pageId: string, name = `b${++n}`) {
  const doc = new Y.Doc()
  const heard: { event: string; data: Record<string, string> }[] = []
  let epoch = ''
  const client: DocClient = {
    id: name,
    userId: name,
    send: (event, data) => {
      const d = data as Record<string, string>
      heard.push({ event, data: d })
      if (event === 'init') epoch = d.epoch
      if ((event === 'init' || event === 'update') && d.update) Y.applyUpdate(doc, fromB64(d.update), 'server')
    },
    close: () => {},
  }
  const leave = join(pageId, client, Y.encodeStateVector(doc))
  /** Types: the change is made in this copy and sent, as the editor does. */
  const write = (actor: Actor, blocks: unknown[], title = 'Жизнь') => {
    const before = Y.encodeStateVector(doc)
    applyJson(doc, blocks, title, 'local')
    return applyEdit(actor, pageId, epoch, Y.encodeStateAsUpdate(doc, before), name)
  }
  return { doc, heard, client, write, epoch: () => epoch, blocks: () => jsonFromDoc(doc), leave }
}

afterEach(() => resetDocs())

describe('pages edited together, on the server', () => {
  it('a title-only edit preserves the original body including unknown properties', () => {
    const block = { ...para('Запись'), props: { legacyNote: 'На полях' } }
    const id = fresh([block])
    const before = stored(id)
    const b = browser(id)
    const vector = Y.encodeStateVector(b.doc)
    b.doc.getText('title').insert(0, 'А')
    applyEdit(anna, id, b.epoch(), Y.encodeStateAsUpdate(b.doc, vector), b.client.id)
    persist(id)
    expect(stored(id)).toMatchObject({ title: 'АЖизнь', content: before.content })
  })

  it('a page renamed another way while it is open keeps the new name, and what is typed meanwhile', () => {
    const id = fresh()
    const b = browser(id)
    b.write(anna, [para('Родился в деревне.'), para('Дописано.')])
    // The text is the same, only the name is another: an agent, an undo, the page's own menu.
    pages.updatePage(boris, id, { title: 'Детство' })
    persist(id)
    expect(stored(id).title).toBe('Детство')
    expect(textOf(id)).toContain('Дописано.')
    expect(inspect(id)?.title).toBe('Детство')
    expect(b.doc.getText('title').toString()).toBe('Детство')
  })
  it('a page renamed another way while its title is being typed: neither change is lost', () => {
    const id = fresh()
    const b = browser(id)
    b.write(anna, [para('Родился в деревне.')], 'Жизнь и труды')
    pages.updatePage(boris, id, { title: 'Долгая Жизнь' })
    persist(id)
    expect(stored(id).title).toBe('Долгая Жизнь и труды')
  })

  it('keeps search warm across journal appends and refreshes snippets on persist', () => {
    const id = fresh([para('barberry')])
    const b = browser(id)
    const index = () => Reflect.get(globalThis, '__folkbranchArchive')?.index
    expect(searchArchive(owner, 'barberry').results[0]).toMatchObject({ id, snippet: 'barberry' })
    const first = index()
    expect(first).toBeDefined()
    b.write(anna, [para('blueberry')])
    expect(searchArchive(owner, 'blueberry').total).toBe(0)
    expect(index()).toBe(first)
    persist(id)
    expect(searchArchive(owner, 'blueberry').results[0]).toMatchObject({ id, snippet: 'blueberry' })
    expect(searchArchive(owner, 'barberry').total).toBe(0)
  })

  it('a page opened and left unchanged is not written: same text, same version, no history', () => {
    const id = fresh()
    const before = stored(id)
    const count = listHistory(owner).length
    const b = browser(id)
    expect(pageText('', b.blocks())).toContain('Родился в деревне.')
    b.leave()
    expect(stored(id)).toEqual(before)
    expect(listHistory(owner).length).toBe(count)
  })

  it('an edit is on disk before it is answered: a crash right after loses nothing', () => {
    const id = fresh()
    const b = browser(id)
    b.write(anna, [para('Родился в деревне.'), para('Строил дома.')])
    // The process dies: memory is gone, nothing was written to the page yet.
    resetDocs()
    expect(textOf(id)).not.toContain('Строил дома.')
    const again = browser(id)
    expect(pageText('', again.blocks())).toContain('Строил дома.')
    // The log is written to the page when the page is next written.
    persist(id)
    expect(textOf(id)).toContain('Строил дома.')
  })

  it('a burst of edits is written as one history entry, named after everyone who typed', () => {
    const id = fresh()
    const a = browser(id), b = browser(id)
    const count = listHistory(owner).length
    a.write(anna, [para('Родился в деревне.'), para('Анна пишет.')])
    expect(b.blocks()).toEqual(a.blocks())
    b.write(boris, [...b.blocks(), para('Борис пишет.')])
    expect(persist(id).written).toBe(true)
    const entries = listHistory(owner)
    expect(entries.length).toBe(count + 1)
    expect(entries[0].actorName).toBe('Anna, Boris')
    expect(textOf(id)).toContain('Анна пишет.')
    expect(textOf(id)).toContain('Борис пишет.')
  })

  it('two people typing at the same moment both keep every word, and everyone ends with the same page', () => {
    const id = fresh()
    const a = browser(id), b = browser(id), c = browser(id)
    // Both typed on the same version before hearing of the other.
    const base = a.blocks()
    const da = new Y.Doc(); Y.applyUpdate(da, Y.encodeStateAsUpdate(a.doc))
    const db_ = new Y.Doc(); Y.applyUpdate(db_, Y.encodeStateAsUpdate(b.doc))
    const sa = Y.encodeStateVector(da), sb = Y.encodeStateVector(db_)
    applyJson(da, [...base, para('Слова Анны.')], 'Жизнь', 'local')
    applyJson(db_, [para('Слова Бориса.'), ...base], 'Жизнь', 'local')
    applyEdit(anna, id, a.epoch(), Y.encodeStateAsUpdate(da, sa), 'x')
    applyEdit(boris, id, b.epoch(), Y.encodeStateAsUpdate(db_, sb), 'y')
    persist(id)
    for (const w of ['Слова Анны.', 'Слова Бориса.', 'Родился в деревне.']) expect(textOf(id)).toContain(w)
    expect(a.blocks()).toEqual(c.blocks())
    expect(b.blocks()).toEqual(c.blocks())
    expect(JSON.parse(stored(id).content)).toEqual(c.blocks())
  })

  it('the same edit sent twice is kept once', () => {
    const id = fresh()
    const b = browser(id)
    const before = Y.encodeStateVector(b.doc)
    applyJson(b.doc, [para('Один раз.')], 'Жизнь', 'local')
    const update = Y.encodeStateAsUpdate(b.doc, before)
    applyEdit(anna, id, b.epoch(), update, 'z')
    applyEdit(anna, id, b.epoch(), update, 'z')
    persist(id)
    expect(textOf(id).match(/Один раз\./g)).toHaveLength(1)
    expect(getDb().select().from(schema.pageYupdates).where(eq(schema.pageYupdates.pageId, id)).all()).toHaveLength(0)
  })

  it('a write by another way (an agent, an older page) merges with what is typed meanwhile', () => {
    const id = fresh([para('Первая строка.')])
    const b = browser(id)
    b.write(anna, [para('Первая строка.'), para('Набрано вместе.')])
    // Before the shared edit is written, the REST route writes the page.
    pages.updatePage(owner, id, { content: [para('Первая строка.'), para('Добавлено агентом.')], baseUpdatedAt: stored(id).updatedAt })
    persist(id)
    for (const w of ['Первая строка.', 'Набрано вместе.', 'Добавлено агентом.']) expect(textOf(id)).toContain(w)
    expect(textOf(id).match(/Первая строка\./g)).toHaveLength(1)
    expect(pageText('', b.blocks())).toContain('Добавлено агентом.')
  })

  it('an undo of a shared edit takes it back, and the open copies follow', async () => {
    const id = fresh([para('Было.')])
    const b = browser(id)
    b.write(anna, [para('Было.'), para('Стало.')])
    persist(id)
    const entry = listHistory(owner)[0]
    undo(anna, entry.id, 'undo')
    // Open pages hear of the write after it is committed.
    await new Promise((r) => setTimeout(r, 0))
    expect(textOf(id)).not.toContain('Стало.')
    expect(pageText('', b.blocks())).not.toContain('Стало.')
    expect(pageText('', b.blocks())).toContain('Было.')
  })

  it('a refused write (a title over the limit) keeps every edit in the log and the page as it was', () => {
    const id = fresh()
    const before = stored(id)
    const b = browser(id)
    b.write(anna, [para('Новый абзац.')], 'x'.repeat(5000))
    const r = persist(id)
    expect(r.written).toBe(false)
    expect(stored(id).content).toBe(before.content)
    expect(inspect(id)?.failed).toBeTruthy()
    expect(getDb().select().from(schema.pageYupdates).where(eq(schema.pageYupdates.pageId, id)).all().length).toBeGreaterThan(0)
    expect(b.heard.at(-1)).toEqual({ event: 'persistence', data: { failed: true } })
    const second = browser(id)
    expect(second.heard[0].data).toMatchObject({ failed: true })
    // Fixed by the next edit: everything is written.
    b.write(anna, [para('Новый абзац.')], 'Жизнь')
    expect(persist(id).written).toBe(true)
    expect(textOf(id)).toContain('Новый абзац.')
    for (const tab of [b, second]) expect(tab.heard.at(-1)).toEqual({ event: 'persistence', data: { failed: false } })
  })

  it('a broken stored state is made again from the page, under a new epoch; an old copy is told so, not merged', () => {
    const id = fresh([para('Надёжный текст.')])
    const b = browser(id)
    const old = b.epoch()
    b.leave()
    resetDocs()
    getDb().update(schema.pageYdocs).set({ state: Buffer.from([1, 2, 3, 250, 251]) }).where(eq(schema.pageYdocs.pageId, id)).run()
    const again = browser(id)
    expect(again.epoch()).not.toBe(old)
    expect(pageText('', again.blocks())).toContain('Надёжный текст.')
    expect(() => applyEdit(anna, id, old, new Uint8Array([0, 0]), 'q')).toThrow(EpochChanged)
  })

  describe('the shared state made again while someone types', () => {
    const breakState = (id: string) => getDb().update(schema.pageYdocs).set({ state: Buffer.from([1, 2, 3, 250, 251]) }).where(eq(schema.pageYdocs.pageId, id)).run()
    const otherState = (id: string) => getDb().update(schema.pageYdocs).set({ epoch: 'made-again' }).where(eq(schema.pageYdocs.pageId, id)).run()
    /** The page written another way, with nobody told: as another process does it. */
    const writeAside = (id: string, text: string) => getDb().update(schema.pages).set({ content: JSON.stringify([para(text)]), updatedAt: stored(id).updatedAt + 1 }).where(eq(schema.pages.id, id)).run()
    const versions = (id: string) => getDb().select({ changes: schema.history.changes }).from(schema.history).all().map((h) => h.changes).filter((c) => c.includes(id)).join()

    it('a save meets it: the page keeps what was written there, what was typed is in the history, and nothing is read from the old state', () => {
      const id = fresh([para('Было.')])
      const b = browser(id)
      b.write(anna, [para('Набрано Анной.')], 'Новое имя')
      breakState(id)
      writeAside(id, 'Написано иначе.')
      expect(persist(id)).toEqual({ written: false })
      expect(textOf(id)).toBe('Написано иначе.')
      expect(stored(id).title).toBe('Жизнь')
      expect(versions(id)).toContain('Набрано Анной.')
      const again = browser(id)
      expect(again.epoch()).not.toBe(b.epoch())
      expect(pageText('', again.blocks())).toBe('Написано иначе.')
      // One step back is the typed text.
      undo(owner, listHistory(owner)[0].id, 'Undo')
      expect(textOf(id)).toBe('Набрано Анной.')
      expect(() => b.write(anna, [para('Ещё.')])).toThrow(EpochChanged)
    })

    it('with the page not changed otherwise, what was typed becomes the page', () => {
      const id = fresh([para('Было.')])
      const b = browser(id)
      b.write(anna, [para('Набрано Анной.')])
      otherState(id)
      expect(persist(id)).toEqual({ written: false })
      expect(textOf(id)).toBe('Набрано Анной.')
      const again = browser(id)
      expect(again.epoch()).toBe('made-again')
      expect(pageText('', again.blocks())).toBe('Набрано Анной.')
      again.write(boris, [para('Набрано Анной. И Борисом.')])
      expect(persist(id).written).toBe(true)
      expect(textOf(id)).toBe('Набрано Анной. И Борисом.')
    })

    it('whoever joins, or sends an edit, right after meets the new state, not the old one', () => {
      const id = fresh([para('Было.')])
      const b = browser(id)
      breakState(id)
      writeAside(id, 'Написано иначе.')
      const again = browser(id)
      expect(again.epoch()).not.toBe(b.epoch())
      expect(inspect(id)).toMatchObject({ epoch: again.epoch(), clients: 1 })
      again.write(boris, [para('Дальше.')])
      expect(persist(id).written).toBe(true)
      expect(textOf(id)).toBe('Дальше.')
    })
  })

  it('a copy of the archive made while people type holds what they typed, and opens', async () => {
    const id = fresh()
    const b = browser(id)
    b.write(anna, [para('Набрано перед копией.')])
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-copy-'))
    writeOut()
    await getDb().$client.backup(path.join(dir, 'family.db'))
    const copy = new Database(path.join(dir, 'family.db'), { readonly: true })
    const row = copy.prepare('select content from pages where id = ?').get(id) as { content: string }
    copy.close()
    expect(pageText('', JSON.parse(row.content))).toContain('Набрано перед копией.')
    const { openAt } = await import('../lib/db')
    const reopened = openAt(dir)
    expect(pageText('', JSON.parse(reopened.select().from(schema.pages).where(eq(schema.pages.id, id)).get()!.content))).toContain('Набрано перед копией.')
    reopened.$client.close()
  })

  it('only editors who can see the page may join or send; a reader reads the JSON, never the shared state', async () => {
    const id = fresh()
    const route = (method: string) => { const r = syncRoutes.find((x) => x.method === method && x.path === 'sync/doc/:id')!; return { handler: (c: Ctx) => { admit(c.actor, r); return r.handler(c) } } }
    const ctx = (actor: Actor, body: unknown = {}) => ({ actor, params: { id }, query: new URLSearchParams(), req: new Request('http://x'), body: async () => body })
    await expect(Promise.resolve().then(() => route('GET').handler(ctx(reader)))).rejects.toMatchObject({ status: 403 })
    await expect(Promise.resolve().then(() => route('POST').handler(ctx(reader, { client: 'c', epoch: 'e', update: 'AAA=' })))).rejects.toMatchObject({ status: 403 })
    const hidden = people.createPerson(owner, { givenName: 'Скрытый', living: true, keepPrivate: true } as never)
    const page = pages.createPage(owner, { personId: hidden.id, title: 'Тайна', content: [para('секрет')] })
    const otherCtx = { ...ctx(reader), params: { id: page.id } }
    await expect(Promise.resolve().then(() => route('GET').handler(otherCtx))).rejects.toMatchObject({ status: 403 })
    const res = await route('GET').handler(ctx(anna)) as Response
    expect(res.headers.get('content-type')).toBe('text/event-stream')
    await res.body?.cancel()
  })
})

it('stops sharing page updates immediately when an editor becomes a reader', () => {
  const id = fresh()
  getDb().insert(schema.user).values({ id: anna.userId, name: anna.name, email: 'a@example.test', role: 'editor', createdAt: new Date(), updatedAt: new Date() }).run()
  const a = browser(id, anna.userId), b = browser(id, boris.userId)
  setUserRole(owner, anna.userId, 'reader')
  b.write(boris, [para('New private notes')])
  expect(a.heard.map((e) => e.event)).not.toContain('update')
  expect(inspect(id)?.clients).toBe(1)
})

it('an old connection closing late cannot disconnect its replacement', () => {
  const id = fresh()
  const stale = browser(id, 'same')
  const current = browser(id, 'same')
  stale.leave()
  browser(id, 'writer').write(boris, [para('Another edit')])
  expect(current.heard.map((e) => e.event)).toContain('update')
})
