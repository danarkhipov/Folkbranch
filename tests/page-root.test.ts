// A person has ONE main page and every other page lives inside it. The rule (lib/page-root.ts) and the write path that keeps it:
// a page made or moved "to the top level" goes inside the root, last; the root is not deleted while it has company; an old client,
// an import, a merge and an undo cannot leave a second top-level page. The migration of old archives is in
// tests/migration-published-versions.test.ts.
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import { lastPosition, rootOf, singleRootPlan, topLevel } from '../lib/page-root'
import type { Actor } from '../lib/ops/core'
import { undo } from '../lib/ops/core'
import { importGedcom } from '../lib/ops/gedcom'
import { mergePeople } from '../lib/ops/merge-people'
import * as pages from '../lib/ops/pages'
import * as people from '../lib/ops/people'
import { listHistory } from '../lib/ops/settings'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const person = (name: string) => people.createPerson(owner, { givenName: name, surname: 'Корень' })
const tops = (personId: string) => pages.listPages(owner, personId).filter((p) => !p.parentPageId)
const kids = (personId: string, parent: string) => pages.listPages(owner, personId).filter((p) => p.parentPageId === parent).map((p) => p.title)
const raw = (id: string, patch: Record<string, unknown>) => getDb().update(schema.pages).set(patch).where(eq(schema.pages.id, id)).run()

describe('the rule', () => {
  const r = (id: string, parentPageId: string | null, position: number) => ({ id, parentPageId, position })
  it('the root is the first top-level page by position, then by id; a missing parent counts as top-level', () => {
    expect(rootOf([r('b', null, 2), r('a', null, 1), r('c', 'a', 0)])?.id).toBe('a')
    expect(rootOf([r('b', null, 1), r('a', null, 1)])?.id).toBe('a')
    expect(rootOf([r('x', 'gone', 5), r('y', null, 9)])?.id).toBe('x')
    expect(rootOf([r('a', 'b', 1), r('b', 'a', 2)])).toBeNull()
    expect(rootOf([])).toBeNull()
    expect(topLevel([r('x', 'gone', 5), r('y', 'x', 9)]).map((p) => p.id)).toEqual(['x'])
  })
  it('the plan moves only the other top-level pages, after the root’s own, in their order, one step apart', () => {
    const rows = [r('root', null, 1), r('k1', 'root', 10), r('k2', 'root', 20.5), r('t2', null, 7), r('t3', null, 3), r('deep', 't3', 1)]
    expect(lastPosition(rows, rows[0])).toBe(21.5)
    const { root, moves } = singleRootPlan(rows)
    expect(root?.id).toBe('root')
    expect(moves).toEqual([{ id: 't3', parentPageId: 'root', position: 21.5 }, { id: 't2', parentPageId: 'root', position: 22.5 }])
    expect(singleRootPlan([r('only', null, 1), r('kid', 'only', 1)]).moves).toEqual([])
    expect(singleRootPlan([]).moves).toEqual([])
  })
})

describe('making pages', () => {
  it('the first page is the root; a page made without a parent goes inside it, last', () => {
    const p = person('Первый')
    const main = pages.createPage(owner, { personId: p.id, title: 'Биография' })
    expect(main.parentPageId).toBeNull()
    const a = pages.createPage(owner, { personId: p.id, title: 'A' })
    const b = pages.createPage(owner, { personId: p.id, title: 'B', parentPageId: null })
    expect([a.parentPageId, b.parentPageId]).toEqual([main.id, main.id])
    expect(b.position).toBeGreaterThan(a.position)
    expect(tops(p.id).map((x) => x.id)).toEqual([main.id])
    expect(kids(p.id, main.id)).toEqual(['A', 'B'])
    // A page under another page stays where it was put.
    const c = pages.createPage(owner, { personId: p.id, title: 'C', parentPageId: a.id })
    expect(c.parentPageId).toBe(a.id)
  })
  it('another person has a root of their own', () => {
    const x = person('Один'), y = person('Два')
    pages.createPage(owner, { personId: x.id, title: 'X' })
    const first = pages.createPage(owner, { personId: y.id, title: 'Y' })
    expect(first.parentPageId).toBeNull()
  })
  it('an import of notes gives a card with no pages its root, and puts a page on a card that has one inside it', () => {
    importGedcom(owner, '0 HEAD\n0 @I1@ INDI\n1 NAME Анна /Заметка/\n1 NOTE Родилась в селе.\n0 TRLR')
    const row = getDb().select().from(schema.persons).all().find((x) => x.surname === 'Заметка')!
    expect(tops(row.id)).toHaveLength(1)
    pages.createPage(owner, { personId: row.id, title: 'Ещё' })
    expect(tops(row.id)).toHaveLength(1)
  })
})

describe('moving pages', () => {
  it('"to the top level" (null) means inside the root, last; the root itself does not move', () => {
    const p = person('Движение')
    const main = pages.createPage(owner, { personId: p.id, title: 'Main' })
    const a = pages.createPage(owner, { personId: p.id, title: 'A' })
    const b = pages.createPage(owner, { personId: p.id, title: 'B', parentPageId: a.id })
    const c = pages.createPage(owner, { personId: p.id, title: 'C' })
    pages.updatePage(owner, b.id, { parentPageId: null, position: -100 })
    expect(pages.getPage(owner, b.id).parentPageId).toBe(main.id)
    expect(kids(p.id, main.id)).toEqual(['A', 'C', 'B'])
    pages.updatePage(owner, main.id, { parentPageId: null })
    expect(pages.getPage(owner, main.id).parentPageId).toBeNull()
    expect(c.parentPageId).toBe(main.id)
    expect(tops(p.id)).toHaveLength(1)
    // The root cannot go inside its own pages.
    expect(() => pages.updatePage(owner, main.id, { parentPageId: a.id })).toThrow()
  })
})

describe('deleting', () => {
  it('the root stays while there are other pages; as the only page it goes, and the next first page is the root', () => {
    const p = person('Удаление')
    const main = pages.createPage(owner, { personId: p.id, title: 'Main' })
    const a = pages.createPage(owner, { personId: p.id, title: 'A' })
    expect(() => pages.deletePage(owner, main.id)).toThrow(/main page/)
    expect(pages.listPages(owner, p.id)).toHaveLength(2)
    pages.deletePage(owner, a.id)
    pages.updatePage(owner, main.id, { title: 'Main*' })
    pages.deletePage(owner, main.id)
    expect(pages.listPages(owner, p.id)).toHaveLength(0)
    const next = pages.createPage(owner, { personId: p.id, title: 'Next' })
    expect(next.parentPageId).toBeNull()
  })
  it('a page inside the root that has pages inside takes them away, and an undo puts all back where they were', () => {
    const p = person('Откат')
    const main = pages.createPage(owner, { personId: p.id, title: 'Main' })
    const a = pages.createPage(owner, { personId: p.id, title: 'A' })
    const b = pages.createPage(owner, { personId: p.id, title: 'B', parentPageId: a.id })
    pages.updatePage(owner, a.id, { title: 'A2' })
    pages.deletePage(owner, a.id)
    expect(pages.listPages(owner, p.id).map((x) => x.id)).toEqual([main.id])
    undo(owner, listHistory(owner)[0].id, 'undo')
    expect(pages.getPage(owner, a.id).parentPageId).toBe(main.id)
    expect(pages.getPage(owner, b.id).parentPageId).toBe(a.id)
    expect(tops(p.id)).toHaveLength(1)
  })
})

describe('what old data and old clients can still send', () => {
  it('an undo of an old move that put a page at the top level leaves one root', () => {
    const p = person('Старый откат')
    const main = pages.createPage(owner, { personId: p.id, title: 'Main' })
    const a = pages.createPage(owner, { personId: p.id, title: 'A' })
    const b = pages.createPage(owner, { personId: p.id, title: 'B' })
    pages.updatePage(owner, b.id, { parentPageId: a.id })
    // The history of an older version: this move had started from the top level.
    const entry = listHistory(owner)[0]
    getDb().update(schema.history).set({ changes: JSON.stringify((JSON.parse((getDb().select().from(schema.history).where(eq(schema.history.id, entry.id)).get()!).changes) as { before?: Record<string, unknown> }[]).map((c) => ({ ...c, before: { ...c.before, parentPageId: null } }))) }).where(eq(schema.history.id, entry.id)).run()
    undo(owner, entry.id, 'undo')
    expect(tops(p.id).map((x) => x.id)).toEqual([main.id])
    expect(pages.getPage(owner, b.id).parentPageId).toBe(main.id)
  })
  it('a second top-level page that reaches the table another way is shown inside the root and moved in by the next merge', () => {
    const keep = person('Оставить'), drop = person('Влить')
    const keepMain = pages.createPage(owner, { personId: keep.id, title: 'K' })
    const dropMain = pages.createPage(owner, { personId: drop.id, title: 'D' })
    const dropKid = pages.createPage(owner, { personId: drop.id, title: 'D1' })
    raw(dropMain.id, { position: -50 })
    mergePeople(owner, { keepId: keep.id, dropId: drop.id, seen: { keep: people.getPersonRow(keep.id).updatedAt, drop: people.getPersonRow(drop.id).updatedAt } })
    expect(tops(keep.id).map((x) => x.id)).toEqual([keepMain.id])
    expect(pages.getPage(owner, dropMain.id).parentPageId).toBe(keepMain.id)
    expect(pages.getPage(owner, dropKid.id).parentPageId).toBe(dropMain.id)
  })
  it('a page of one person whose parent is another person’s page is not left at the top by a delete of that parent', () => {
    const a = person('Чужой А'), b = person('Чужой Б')
    const ap = pages.createPage(owner, { personId: a.id, title: 'A' })
    const bMain = pages.createPage(owner, { personId: b.id, title: 'B' })
    const bKid = pages.createPage(owner, { personId: b.id, title: 'B1' })
    raw(bKid.id, { parentPageId: ap.id })
    pages.deletePage(owner, ap.id)
    expect(pages.getPage(owner, bKid.id).parentPageId).toBe(bMain.id)
  })
})
