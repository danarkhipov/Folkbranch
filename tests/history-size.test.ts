// One import is one entry with every row of the file in it. Opening a card or the History panel must not read it whole.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { getDb, schema } from '../lib/db'
import type { Actor } from '../lib/ops/core'
import { listHistory } from '../lib/ops/history'
import { WHOLE_ENTRY } from '../lib/ops/history-rows'
import { createPage, updatePage } from '../lib/ops/pages'
import { createPerson } from '../lib/ops/people'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
let person = '', other = '', page = ''
const BIG = 'big-import'

beforeAll(() => {
  person = createPerson(owner, { givenName: 'Савва', deathDate: '1900' }).id
  other = createPerson(owner, { givenName: 'Анфиса', deathDate: '1900' }).id
  page = createPage(owner, { personId: person, title: 'Жизнь' }).id
  const rows = Array.from({ length: 3 }, (_, i) => ({ table: 'persons', id: i ? `x${i}` : person, before: null, after: { id: i ? `x${i}` : person, givenName: 'Савва', otherNames: 'щ'.repeat(WHOLE_ENTRY / 4) } }))
  const add = (id: string, personIds: string[], extra = {}) => getDb().insert(schema.history).values({ id, at: Date.now() + 1000, userId: 'o', actorName: 'Owner', summary: 'Импорт: 20000 человек', personIds: JSON.stringify(personIds), changes: JSON.stringify(rows), ...extra }).run()
  add(BIG, [person, 'x1', 'x2'])
  add('undo-of-big', [person, 'x1', 'x2'], { undoOf: BIG, summary: 'Отменено', at: Date.now() + 2000 })
})

describe('a history entry too large to read whole', () => {
  it('is told by its first line, on the card and in the panel, and never leaves the database', () => {
    const parse = vi.spyOn(JSON, 'parse')
    const panel = listHistory(owner), card = listHistory(owner, 100, person)
    const longest = Math.max(...parse.mock.calls.map(([text]) => String(text).length))
    parse.mockRestore()
    expect(longest).toBeLessThan(WHOLE_ENTRY / 10)
    for (const list of [panel, card]) {
      expect(list.find((e) => e.id === BIG)).toMatchObject({ summary: 'Импорт: 20000 человек', kind: 'people', personIds: [person, 'x1', 'x2'] })
      expect(list.find((e) => e.id === 'undo-of-big')).toMatchObject({ kind: 'undo', summary: expect.stringContaining('Импорт: 20000 человек') })
    }
    expect(listHistory(owner, 100, other).some((e) => e.id === BIG)).toBe(false)
  })
  it('ordinary entries keep their details, and older ones that named nobody are still found through what they changed', () => {
    updatePage(owner, page, { title: 'Жизнь и труды' })
    getDb().insert(schema.history).values({ id: 'nameless', at: 5, userId: 'o', actorName: 'Owner', summary: 'Старая запись', personIds: '[]', changes: JSON.stringify([{ table: 'parentChild', id: 'gone', before: null, after: { id: 'gone', parentId: person, childId: other } }]) }).run()
    const list = listHistory(owner, 100, person)
    const edits = list.filter((e) => e.kind === 'page')
    expect(edits[0].details?.[0]).toMatchObject({ after: 'Жизнь и труды' })
    expect(edits[0].addsPages).toBeUndefined()
    expect(edits[1].addsPages).toBe(true)
    // The link itself is no longer there to name its people, so the entry is not shown on the card: as before.
    expect(list.some((e) => e.id === 'nameless')).toBe(false)
    getDb().insert(schema.parentChild).values({ id: 'gone', parentId: person, childId: other, kind: 'birth' } as never).run()
    expect(listHistory(owner, 100, person).some((e) => e.id === 'nameless')).toBe(true)
  })
  it('a very long page is still recognised as a page', () => {
    getDb().update(schema.history).set({ key: `page:${page}` }).where(eq(schema.history.id, BIG)).run()
    expect(listHistory(owner).find((e) => e.id === BIG)?.kind).toBe('page')
  })
})

it('reads older history in the same order, applying the card scope before the offset', () => {
  const list = listHistory(owner, 100, person)
  expect(list.length).toBeGreaterThan(2)
  expect(listHistory(owner, 2, person, 1)).toEqual(list.slice(1, 3))
})

it('counts visible changes across a hidden row and an unrelated legacy row when paging', () => {
  const reader: Actor = { ...owner, role: 'reader' }
  // Same millisecond across the batch boundary. The most recently inserted row sorts first.
  const at = Date.now() + 5000
  const rows = Array.from({ length: 103 }, (_, i) => ({
    id: 'paged-' + i, at, userId: 'o', actorName: 'Owner', summary: 'Edit',
    personIds: JSON.stringify(i === 2 ? ['unknown'] : i === 3 ? [] : [person]),
    changes: i === 3 ? JSON.stringify([{ table: 'persons', id: other, before: null, after: { note: person } }]) : '[]',
  }))
  getDb().insert(schema.history).values([...rows].reverse()).run()
  for (const [actor, id] of [[reader, undefined], [owner, person]] as const) {
    const first = listHistory(actor, 100, id)
    expect(first.map(e => e.id)).toEqual(rows.filter((_, i) => i !== 2 && i !== 3).slice(0, 100).map(r => r.id))
    expect(listHistory(actor, 1, id, 100)[0].id).toBe('paged-102')
  }
})
