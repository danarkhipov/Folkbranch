// The server side of saving a page: one atomic write, shape and size checked before the row is touched, a text that has
// something in it is not emptied by mistake, asking twice is asking once, and a lost answer's retry is no conflict.
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import type { Actor } from '../lib/ops/core'
import { undo } from '../lib/ops/core'
import * as pages from '../lib/ops/pages'
import * as people from '../lib/ops/people'
import { dispatch } from '../lib/ops/proposals'
import { listHistory } from '../lib/ops/settings'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const editor: Actor = { userId: 'e', name: 'Editor', role: 'editor', personId: null }
const para = (text: string) => [{ type: 'paragraph', content: [{ type: 'text', text, styles: {} }] }]
const stored = (id: string) => getDb().select().from(schema.pages).where(eq(schema.pages.id, id)).get()!
const entriesFor = (id: string) => listHistory(owner).filter((h) => (JSON.parse(getDb().select().from(schema.history).where(eq(schema.history.id, h.id)).get()!.changes) as { table: string; id: string }[]).some((c) => c.table === 'pages' && c.id === id))
const LONG = 'A long life told in many words, '.repeat(6)

function fresh(text = LONG) {
  const person = people.createPerson(owner, { givenName: 'Страничный' })
  const page = pages.createPage(owner, { personId: person.id, title: 'Жизнь', content: para(text) })
  return { person, page, id: page.id }
}

describe('a save is checked before the stored page is touched', () => {
  it('keeps an old citation after its source is gone, but rejects a new broken reference', async () => {
    const { id } = fresh()
    const citation = { type: 'citation', props: { sourceId: 'gone', label: 'Old record' } }
    const content = [{ type: 'paragraph', content: [citation] }]
    pages.updatePage(owner, id, { content })
    const edited = [...content, ...para('more')]
    await dispatch(owner, 'update_page', { id, title: 'Revised', content: edited })
    expect(stored(id)).toMatchObject({ title: 'Revised', content: JSON.stringify(edited) })
    await expect(dispatch(owner, 'update_page', { id, content: [...edited, { type: 'paragraph', content: [
      { ...citation, props: { ...citation.props, sourceId: 'another' } },
    ] }] })).rejects.toThrow(/source another not found/)
    expect(stored(id).content).toBe(JSON.stringify(edited))
  })

  it('refuses text that is not a list of blocks, and leaves the page as it was', () => {
    const { id } = fresh()
    const before = stored(id)
    for (const bad of [null, {}, 'text', [1], [null], [['a']], 42]) expect(() => pages.updatePage(owner, id, { content: bad })).toThrow(/list of blocks/)
    expect(stored(id)).toEqual(before)
  })
  it('refuses a title that is not text or is absurdly long', () => {
    const { id } = fresh()
    expect(() => pages.updatePage(owner, id, { title: 'x'.repeat(5000) })).toThrow()
    expect(() => pages.updatePage(owner, id, { title: 5 as never })).toThrow()
    expect(stored(id).title).toBe('Жизнь')
  })
  it('refuses a document above the size cap with 413, and keeps the old text', () => {
    const { id } = fresh()
    const before = stored(id).content
    const huge = [{ type: 'paragraph', content: [{ type: 'text', text: 'я'.repeat(pages.MAX_PAGE_BYTES / 2), styles: {} }] }]
    try { pages.updatePage(owner, id, { content: huge }); throw new Error('accepted') } catch (e) { expect((e as { status?: number }).status).toBe(413) }
    expect(stored(id).content).toBe(before)
  })
  it('asks the same of a new page as of a changed one, and leaves a longer one that is already there readable', async () => {
    const { person, id } = fresh()
    const count = pages.listPages(owner, person.id).length
    const huge = para('я'.repeat(pages.MAX_PAGE_BYTES / 2))
    expect(() => pages.createPage(owner, { personId: person.id, title: 'x'.repeat(5000) })).toThrow(expect.objectContaining({ status: 422 }))
    expect(() => pages.createPage(owner, { personId: person.id, title: 5 as never })).toThrow(expect.objectContaining({ status: 422 }))
    expect(() => pages.createPage(owner, { personId: person.id, content: huge })).toThrow(expect.objectContaining({ status: 413 }))
    await expect(dispatch(owner, 'create_page', { personId: person.id, content: huge })).rejects.toMatchObject({ status: 413 })
    expect(pages.listPages(owner, person.id)).toHaveLength(count)
    // Made before this check: read, moved and renamed as before.
    getDb().update(schema.pages).set({ title: 'x'.repeat(5000), content: JSON.stringify(huge) }).where(eq(schema.pages.id, id)).run()
    expect(pages.getPage(owner, id).title).toHaveLength(5000)
    pages.updatePage(owner, id, { icon: 'scroll-text' })
    pages.updatePage(owner, id, { title: 'Shorter' })
    expect(stored(id).content).toBe(JSON.stringify(huge))
  })
  it('a body without a content field only changes what it names', () => {
    const { id } = fresh()
    const text = stored(id).content
    pages.updatePage(owner, id, { title: 'Новое имя' })
    expect(stored(id).content).toBe(text)
    expect(stored(id).title).toBe('Новое имя')
  })
  it('a stale or failed save changes nothing: no partial row, no history entry', () => {
    const { id } = fresh()
    const row = stored(id)
    const count = listHistory(owner).length
    expect(() => pages.updatePage(owner, id, { title: 'T', content: para('new'), baseUpdatedAt: row.updatedAt - 5 })).toThrow(/changed/)
    expect(stored(id)).toEqual(row)
    expect(listHistory(owner).length).toBe(count)
  })
})

describe('a page that has text is not emptied by mistake', () => {
  it('refuses an empty document, an empty paragraph and a document of blank blocks without intentional', () => {
    const { id } = fresh()
    const before = stored(id).content
    for (const empty of [[], [{ type: 'paragraph', content: [] }], [{ type: 'paragraph', content: [{ type: 'text', text: '  ', styles: {} }] }, { type: 'paragraph' }]]) {
      try { pages.updatePage(owner, id, { content: empty }); throw new Error('accepted') } catch (e) { expect((e as { status?: number }).status).toBe(422) }
    }
    expect(stored(id).content).toBe(before)
  })
  it('allows it with intentional, as one undoable edit', () => {
    const { id } = fresh()
    const before = stored(id).content
    pages.updatePage(owner, id, { content: [{ type: 'paragraph', content: [] }], intentional: true })
    expect(JSON.parse(stored(id).content)).toEqual([{ type: 'paragraph', content: [] }])
    undo(owner, listHistory(owner)[0].id, 'undo')
    expect(stored(id).content).toBe(before)
  })
  it('does not guard a short note, nor replacing text with other text', () => {
    const { id } = fresh('hi')
    expect(() => pages.updatePage(owner, id, { content: [] })).not.toThrow()
    const second = fresh()
    expect(() => pages.updatePage(owner, second.id, { content: para('other') })).not.toThrow()
  })
  it('a page with only a photo counts as having something in it', () => {
    const { id } = fresh('')
    pages.updatePage(owner, id, { content: [{ type: 'image', props: { url: '/api/v1/media/x/file' } }] })
    expect(() => pages.updatePage(owner, id, { content: [] })).toThrow(/empty/)
  })
  it('an agent through the registry is held to the same rule', async () => {
    const { id } = fresh()
    await expect(dispatch(owner, 'update_page', { id, markdown: '' })).rejects.toThrow(/empty/)
    await expect(dispatch(owner, 'update_page', { id, markdown: '', intentional: true })).resolves.toBeDefined()
  })
})

describe('asking twice is asking once', () => {
  it('the same save again is no new version and no new history entry', () => {
    const { id } = fresh()
    const row = stored(id)
    const a = pages.updatePage(owner, id, { title: 'T', content: para('v2'), baseUpdatedAt: row.updatedAt })
    const count = listHistory(owner).length
    const b = pages.updatePage(owner, id, { title: 'T', content: para('v2'), baseUpdatedAt: row.updatedAt })
    expect(b.updatedAt).toBe(a.updatedAt)
    expect(listHistory(owner).length).toBe(count)
  })
  it('the retry of a save whose answer was lost is accepted, not a conflict with the writer itself', () => {
    const { id } = fresh()
    const v1 = stored(id).updatedAt
    const a = pages.updatePage(owner, id, { content: para('mine'), baseUpdatedAt: v1 })
    // The answer never arrived: the browser asks again with the version it still has.
    expect(pages.updatePage(owner, id, { content: para('mine'), baseUpdatedAt: v1 })).toEqual(a)
    // Whereas a different text on the old version is a real conflict.
    expect(() => pages.updatePage(owner, id, { content: para('other'), baseUpdatedAt: v1 })).toThrow(/changed/)
  })
})

describe('writes to one page keep every version', () => {
  it('two people saving in turn: the later wins, and each replaced text is in the history', () => {
    const { id } = fresh()
    const v0 = stored(id).content
    pages.updatePage(owner, id, { content: para('from the owner'), baseUpdatedAt: stored(id).updatedAt })
    const v1 = stored(id).content
    pages.updatePage(editor, id, { content: para('from the editor'), baseUpdatedAt: stored(id).updatedAt })
    expect(JSON.parse(stored(id).content)).toEqual(para('from the editor'))
    const hist = entriesFor(id)
    expect(hist.length).toBeGreaterThanOrEqual(2)
    undo(owner, hist[0].id, 'undo')
    expect(stored(id).content).toBe(v1)
    undo(owner, entriesFor(id).find((h) => !h.undoneAt && !h.undoOf && h.id !== hist[0].id)!.id, 'undo')
    expect(stored(id).content).toBe(v0)
  })
  it('one burst of one person is one history entry; undo returns the text from before the burst', () => {
    const { id } = fresh()
    const v0 = stored(id).content
    const burst = () => stored(id).updatedAt
    for (const text of ['a', 'ab', 'abc', 'abcd']) pages.updatePage(owner, id, { content: para(text), baseUpdatedAt: burst() })
    const entries = entriesFor(id).filter((h) => !h.undoOf)
    expect(entries.map((e) => e.summary).length).toBe(2) // the page's creation, and the whole burst
    undo(owner, entries[0].id, 'undo')
    expect(stored(id).content).toBe(v0)
  })
  it('an overwrite marked separate is a step of its own, so the text it replaced stays one undo away', () => {
    const { id } = fresh()
    pages.updatePage(owner, id, { content: para('tab A'), baseUpdatedAt: stored(id).updatedAt })
    const tabA = stored(id).content
    pages.updatePage(owner, id, { content: para('tab B, chosen over A'), separate: true })
    undo(owner, entriesFor(id)[0].id, 'undo')
    expect(stored(id).content).toBe(tabA)
  })
  it('saves in the same tick cannot interleave: the stored text is one of them whole', async () => {
    const { id } = fresh()
    const results = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => Promise.resolve().then(() => pages.updatePage(owner, id, { content: para(`writer ${i} `.repeat(200)), intentional: true }))))
    expect(results.every((r) => r.status === 'fulfilled')).toBe(true)
    const text = JSON.parse(stored(id).content)[0].content[0].text as string
    expect(text).toMatch(/^(writer (\d+) )\1{199}$/.source.length ? /^writer \d+ (writer \d+ )*$/ : /./)
    expect(new Set(text.trim().split(' ').filter((w) => /^\d+$/.test(w))).size).toBe(1)
  })
})

describe('a blank new page is deleted only while it is blank', () => {
  it('refuses when text was put in it meanwhile, and the page stays', () => {
    const { person } = fresh()
    const blank = pages.createPage(owner, { personId: person.id, title: '' })
    pages.updatePage(owner, blank.id, { content: para('written in another window') })
    expect(() => pages.deletePage(owner, blank.id, undefined, undefined, true)).toThrow(/no longer blank/)
    expect(stored(blank.id).content).toContain('another window')
  })
  it('refuses with a page inside it or a title, and deletes a truly blank one', () => {
    const { person } = fresh()
    const a = pages.createPage(owner, { personId: person.id, title: '' })
    pages.createPage(owner, { personId: person.id, title: 'inside', parentPageId: a.id })
    expect(() => pages.deletePage(owner, a.id, undefined, undefined, true)).toThrow(/no longer blank/)
    const b = pages.createPage(owner, { personId: person.id, title: 'Named' })
    expect(() => pages.deletePage(owner, b.id, undefined, undefined, true)).toThrow(/no longer blank/)
    const c = pages.createPage(owner, { personId: person.id, title: '' })
    pages.deletePage(owner, c.id, undefined, undefined, true)
    expect(getDb().select().from(schema.pages).where(eq(schema.pages.id, c.id)).get()).toBeUndefined()
  })
})

describe('pages an older version left in a loop, each inside the other', () => {
  function loop() {
    const person = people.createPerson(owner, { givenName: 'Loop' })
    const root = pages.createPage(owner, { personId: person.id, title: 'Main', content: para('main') }).id
    const make = (title: string) => pages.createPage(owner, { personId: person.id, title, content: para(title) }).id
    const a = make('A'), b = make('B'), other = make('Other')
    for (const [id, parentPageId] of [[a, b], [b, a]]) getDb().update(schema.pages).set({ parentPageId }).where(eq(schema.pages.id, id)).run()
    return { person, root, a, b, other }
  }

  it('takes no page into the loop without end, and lets one be moved out of it', () => {
    const { root, a, b, other } = loop()
    pages.updatePage(owner, other, { parentPageId: a })
    expect(stored(other).parentPageId).toBe(a)
    expect(() => pages.updatePage(owner, a, { parentPageId: b })).not.toThrow()
    pages.updatePage(owner, a, { parentPageId: root })
    expect([stored(a).parentPageId, stored(b).parentPageId]).toEqual([root, a])
  })

  it('copies it once, outside the loop, and deletes and brings it back whole', () => {
    const { person, root, a, b } = loop()
    const copy = pages.duplicatePage(owner, a)
    const after = pages.listPages(owner, person.id)
    expect(after).toHaveLength(6)
    expect(copy.parentPageId).toBe(root)
    expect(after.filter((p) => p.parentPageId === copy.id).map((p) => p.title)).toEqual(['B'])
    expect(pages.subtreeIds(a).sort()).toEqual([a, b].sort())
    pages.deletePage(owner, a)
    expect(pages.listPages(owner, person.id)).toHaveLength(4)
    undo(owner, listHistory(owner)[0].id, 'Undone')
    expect([stored(a).parentPageId, stored(b).parentPageId]).toEqual([b, a])
  })
})
