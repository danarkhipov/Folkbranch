// The last seconds of a page edited together are in memory and in the log, not yet in the page. Whatever deletes, moves,
// copies, compares or takes back pages works with what is stored, so the server writes that text first: in `dispatch`, the
// one door of every operation, and in the few ways in beside it (`settlePages` in lib/ops/core.ts).
import { eq } from 'drizzle-orm'
import * as Y from 'yjs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb, schema } from '../lib/db'
import { writeOut } from '../lib/live'
import { type Actor, undo } from '../lib/ops/core'
import { exportGedcom } from '../lib/ops/gedcom'
import { listHistory } from '../lib/ops/settings'
import { mergePeople } from '../lib/ops/merge-people'
import * as pages from '../lib/ops/pages'
import * as people from '../lib/ops/people'
import { acceptProposal, dispatch, enqueue } from '../lib/ops/proposals'
import { OPS } from '../lib/ops/registry'
import { pageText } from '../lib/page-text'
import { applyEdit, fromB64, join, resetDocs, type DocClient } from '../lib/sync-server/doc-store'
import { applyJson, jsonFromDoc } from '../lib/sync-server/page-doc'
import { push } from '../lib/sync-server/push'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const anna: Actor = { userId: 'anna', name: 'Anna', role: 'editor', personId: null }
const boris: Actor = { userId: 'boris', name: 'Boris', role: 'editor', personId: null }
const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
const stored = (id: string) => getDb().select().from(schema.pages).where(eq(schema.pages.id, id)).get()
const textOf = (id: string) => pageText('', JSON.parse(stored(id)?.content ?? '[]'))
let n = 0

function fresh(text = 'Родился в деревне.', title = 'Жизнь') {
  const person = people.createPerson(owner, { givenName: `Живой${++n}` })
  const page = pages.createPage(owner, { personId: person.id, title, content: text ? [para(text)] : [] })
  return { id: page.id, personId: person.id }
}
/** Typed a moment ago in an open page: accepted by the server, not yet in the page. */
function typing(pageId: string, text: string | null, actor = anna) {
  const doc = new Y.Doc(), name = `b${++n}`
  let epoch = ''
  const client: DocClient = { id: name, userId: actor.userId, close: () => {}, send: (event, data) => {
    const d = data as Record<string, string>
    if (event === 'init') epoch = d.epoch
    if (d.update) Y.applyUpdate(doc, fromB64(d.update), 'server')
  } }
  join(pageId, client, Y.encodeStateVector(doc))
  const before = Y.encodeStateVector(doc)
  const was = jsonFromDoc(doc)
  applyJson(doc, text === null ? [{ type: 'paragraph' }] : [...was, para(text)], stored(pageId)!.title, 'local')
  applyEdit(actor, pageId, epoch, Y.encodeStateAsUpdate(doc, before), name)
  expect(text === null || !textOf(pageId).includes(text)).toBe(true)
}
/** What the entry that removed the page holds of it. */
const lastEntry = () => listHistory(owner)[0]
const changes = (id: string) => getDb().select({ changes: schema.history.changes }).from(schema.history).where(eq(schema.history.id, id)).get()!.changes

let errors: ReturnType<typeof vi.spyOn>
beforeEach(() => { errors = vi.spyOn(console, 'error') })
afterEach(() => {
  resetDocs()
  expect(errors.mock.calls.filter((c: unknown[]) => String(c[0]).includes('could not be written'))).toEqual([])
  errors.mockRestore()
})

describe('the last words typed are in what a deletion keeps', () => {
  it('a page deleted: in the history, and back with an undo', async () => {
    const { id } = fresh()
    typing(id, 'Последние слова.')
    await dispatch(boris, 'delete_page', { id })
    expect(stored(id)).toBeUndefined()
    expect(changes(lastEntry().id)).toContain('Последние слова.')
    await dispatch(boris, 'undo', { historyId: lastEntry().id })
    expect(textOf(id)).toContain('Последние слова.')
  })
  it('a page inside the deleted one too', async () => {
    const { id, personId } = fresh()
    const part = pages.createPage(owner, { personId, parentPageId: id, title: 'Часть' })
    const inside = pages.createPage(owner, { personId, parentPageId: part.id, title: 'Внутри', content: [para('Глава.')] })
    typing(inside.id, 'В главе дописано.')
    await dispatch(boris, 'delete_page', { id: part.id })
    expect(changes(lastEntry().id)).toContain('В главе дописано.')
  })
  it('a person deleted, one or several at once', async () => {
    const one = fresh(), two = fresh()
    typing(one.id, 'О первом.'); typing(two.id, 'О втором.')
    await dispatch(owner, 'delete_person', { id: one.personId })
    expect(changes(lastEntry().id)).toContain('О первом.')
    await dispatch(owner, 'delete_people', { ids: [two.personId] })
    await dispatch(owner, 'undo', { historyId: lastEntry().id })
    expect(textOf(two.id)).toContain('О втором.')
  })
  it('the whole tree replaced by a file', async () => {
    const { id } = fresh()
    typing(id, 'Перед заменой.')
    await dispatch(owner, 'import_gedcom', { mode: 'replace', text: '0 HEAD\n1 GEDC\n2 VERS 5.5.1\n0 @I1@ INDI\n1 NAME New /One/\n0 TRLR\n' })
    expect(changes(lastEntry().id)).toContain('Перед заменой.')
  })
})

describe('a blank new page', () => {
  it('is not deleted while someone is writing in it in another window', async () => {
    const { id } = fresh('', '')
    typing(id, 'Уже не пустая.')
    await expect(dispatch(owner, 'delete_page', { id, ifBlank: true })).rejects.toThrow(/no longer blank/)
    expect(textOf(id)).toContain('Уже не пустая.')
  })
  it('only opened, still goes without a trace', async () => {
    const before = listHistory(owner).length
    const { id } = fresh('', '')
    const made = listHistory(owner).length
    // The editor puts an empty paragraph into it.
    typing(id, null)
    await dispatch(owner, 'delete_page', { id, ifBlank: true })
    expect(stored(id)).toBeUndefined()
    expect(listHistory(owner).length).toBe(made - 1)
    expect(before).toBe(made - 2)
  })
})

describe('what compares, copies or takes back', () => {
  it('an undo of an older edit of the page is refused by what someone else typed after it, and loses nothing', async () => {
    const { id } = fresh()
    pages.updatePage(owner, id, { content: [para('Правка владельца.')], separate: true })
    const edit = lastEntry()
    typing(id, 'Дописала Анна.')
    await expect(dispatch(owner, 'undo', { historyId: edit.id })).rejects.toThrow(/changed later/)
    expect(textOf(id)).toContain('Дописала Анна.')
  })
  it('a rollback takes the last words into the history with the rest', async () => {
    const { id } = fresh()
    pages.updatePage(owner, id, { content: [para('Шаг.')], separate: true })
    const step = lastEntry()
    typing(id, 'И последнее.')
    await dispatch(owner, 'rollback_to', { historyId: step.id })
    expect(textOf(id)).toBe('Родился в деревне.')
    expect(listHistory(owner).some((h) => changes(h.id).includes('И последнее.'))).toBe(true)
  })
  it('one person of a larger change is not taken back past what was just typed about them', async () => {
    const { id, personId } = fresh()
    const made = listHistory(owner).find((h) => changes(h.id).includes(`"${personId}"`) && changes(h.id).includes('givenName'))!
    typing(id, 'О человеке.')
    await expect(dispatch(owner, 'undo_person', { historyId: made.id, personId })).rejects.toThrow(/changed later/)
    expect(textOf(id)).toContain('О человеке.')
  })
  it('a copy of a page holds them', async () => {
    const { id } = fresh()
    typing(id, 'Ещё не записано.')
    const copy = await dispatch(owner, 'duplicate_page', { id }) as { id: string }
    expect(textOf(copy.id)).toContain('Ещё не записано.')
  })
  it('two cards made one', () => {
    const keep = fresh(), drop = fresh()
    typing(drop.id, 'С карточки, что уходит.')
    const at = (id: string) => getDb().select().from(schema.persons).where(eq(schema.persons.id, id)).get()!.updatedAt
    mergePeople(owner, { keepId: keep.personId, dropId: drop.personId, choose: {}, seen: { keep: at(keep.personId), drop: at(drop.personId) } })
    expect(stored(drop.id)!.personId).toBe(keep.personId)
    expect(textOf(drop.id)).toContain('С карточки, что уходит.')
  })
  it('a draft accepted: a deletion asked for before the last words is refused', () => {
    const { id } = fresh()
    const agent: Actor = { ...boris, tokenId: 'tok', name: 'Program' }
    enqueue(agent, [{ op: 'delete_page', args: { id, ...pages.snapshot(id) } }] as never)
    const draft = getDb().select().from(schema.proposals).where(eq(schema.proposals.authorId, 'tok')).get()!
    typing(id, 'После черновика.')
    expect(() => acceptProposal(owner, draft.id)).toThrow(/changed since/)
    expect(textOf(id)).toContain('После черновика.')
  })
  it('a draft accepted: a new text made before the last words were typed does not go over them', async () => {
    const { id } = fresh()
    const agent: Actor = { ...boris, tokenId: 'tok-text', name: 'Program', review: true } as Actor
    await dispatch(agent, 'update_page', { id, content: [para('Текст программы.')] })
    const draft = getDb().select().from(schema.proposals).where(eq(schema.proposals.authorId, 'tok-text')).get()!
    typing(id, 'Пока черновик ждал.')
    expect(() => acceptProposal(owner, draft.id)).toThrow(/changed since/)
    expect(textOf(id)).toContain('Пока черновик ждал.')
    expect(getDb().select().from(schema.proposals).where(eq(schema.proposals.id, draft.id)).get()).toMatchObject({ status: 'pending', error: expect.stringMatching(/changed since/) })
  })
  it('a photo just put into an open page is not deleted from under it', async () => {
    const { id } = fresh()
    getDb().insert(schema.media).values({ id: 'photo-live', filename: 'x.jpg', originalName: 'x.jpg', mime: 'image/jpeg', kind: 'image', createdAt: Date.now() } as never).run()
    const doc = new Y.Doc()
    let epoch = ''
    join(id, { id: 'p', userId: 'anna', close: () => {}, send: (event, data) => { const d = data as Record<string, string>; if (event === 'init') { epoch = d.epoch; Y.applyUpdate(doc, fromB64(d.update)) } } })
    const before = Y.encodeStateVector(doc)
    applyJson(doc, [...jsonFromDoc(doc), { type: 'image', props: { url: '/api/v1/media/photo-live/file' } }], 'Жизнь', 'local')
    applyEdit(anna, id, epoch, Y.encodeStateAsUpdate(doc, before), 'p')
    await expect(dispatch(owner, 'delete_photo', { id: 'photo-live' })).rejects.toThrow()
  })
  it('a program reads the page with them, and no other page is written for it', () => {
    const { id } = fresh(), other = fresh()
    typing(id, 'Только что.'); typing(other.id, 'На другой.')
    expect(pages.readPage(anna, id).content).not.toContain('Только что.')
    expect(pages.readPage({ ...boris, tokenId: 'tok-read' }, id).content).toContain('Только что.')
    expect(textOf(other.id)).not.toContain('На другой.')
  })
  it('a file of the family holds them', () => {
    const { id } = fresh()
    typing(id, 'Для файла.')
    expect(exportGedcom(owner, false)).toContain('Для файла.')
  })
})

describe('which operations write the typing first', () => {
  // A new operation is put into one of the two lists on purpose. `settles`: it reads, copies, compares, deletes or takes back
  // pages as stored, or the history they are in. The others leave pages alone, make new ones, or are merged with the typing.
  const SETTLE = 'delete_people delete_person undo rollback_to undo_person duplicate_page delete_page delete_photo import_gedcom'
  const LEAVE = `update_people add_fact_to_people link_people add_relation update_relation move_relation set_parents remove_relation
    remove_parent_links chronicle_put chronicle_delete create_person update_person add_fact create_page update_page move_page upload_photo
    create_story revoke_story_request update_photo tag_photo untag_photo set_avatar create_place update_place merge_places update_fact
    remove_fact delete_place add_archive update_archive delete_archive create_view update_view delete_view set_card_position
    reset_card_positions reorder_markers reorder_marker_kinds add_marker update_marker create_marker_kind update_marker_kind
    delete_marker_kind remove_marker add_tie update_tie remove_tie set_tie_kind_hidden add_version add_source update_source remove_source
    restore_version choose_version reject_version import_text import_kinship_case`
  const names = (list: string) => list.split(/\s+/).sort()
  it('every operation is on one of the two lists, and is marked as its list says', () => {
    expect(Object.keys(OPS).filter((k) => OPS[k].settles).sort()).toEqual(names(SETTLE))
    expect(Object.keys(OPS).filter((k) => !OPS[k].settles).sort()).toEqual(names(LEAVE))
  })
  it('a change of a card, and a call that is refused or cannot be read, writes no page', async () => {
    const { id, personId } = fresh()
    typing(id, 'Пока печатают.')
    await dispatch(boris, 'update_person', { id: personId, patch: { birthPlace: 'Тула' } })
    await expect(dispatch({ userId: 'r', name: 'R', role: 'reader', personId: null }, 'delete_page', { id })).rejects.toThrow()
    await expect(dispatch(boris, 'delete_page', { page: id })).rejects.toThrow()
    expect(textOf(id)).not.toContain('Пока печатают.')
  })
  it('a page that cannot be written is not made anew for every call, only once there is something new or a copy is made', async () => {
    const { id } = fresh(), other = fresh()
    typing(id, 'Не поместится.')
    const at = vi.spyOn(pages, 'updatePage')
    try {
      at.mockImplementation(() => { throw new Error('the page is too large to save') })
      for (let i = 0; i < 3; i++) await dispatch(owner, 'duplicate_page', { id: other.id })
      expect(at).toHaveBeenCalledTimes(1)
      writeOut()
      expect(at).toHaveBeenCalledTimes(2)
      typing(id, 'Ещё слово.')
      await dispatch(owner, 'duplicate_page', { id: other.id })
      expect(at).toHaveBeenCalledTimes(3)
    } finally { at.mockRestore() }
    errors.mockClear()
    await dispatch(owner, 'duplicate_page', { id: other.id })
    writeOut()
    expect(textOf(id)).toContain('Не поместится.')
  })
})

describe('through the outbox of a page', () => {
  const remove = (actor: Actor, id: string, seen: number) => push(actor, { clientId: 'c', mutations: [{ id: `del-${++n}-xxxx`, entity: 'page', op: 'delete', key: `page:${id}`, payload: { id, seen: { updatedAt: seen, ids: [id] } } }] })
  it('one\'s own page deleted right after typing: no question, one receipt, and the entry to undo is the deletion', async () => {
    const { id } = fresh()
    const seen = stored(id)!.updatedAt
    typing(id, 'Своё, только что.')
    const { results } = await remove(anna, id, seen)
    expect(results[0]).toMatchObject({ status: 'applied', historyId: lastEntry().id })
    expect(changes(results[0].historyId!)).toContain('Своё, только что.')
    undo(owner, results[0].historyId!, 'Undone')
    expect(textOf(id)).toContain('Своё, только что.')
  })
  it('someone else writing in it at that moment: it is not deleted blindly', async () => {
    const { id } = fresh()
    const seen = stored(id)!.updatedAt
    typing(id, 'Чужое, только что.', boris)
    const { results } = await remove(anna, id, seen)
    expect(results[0]).toMatchObject({ status: 'conflict', conflict: 'delete' })
    expect(textOf(id)).toContain('Чужое, только что.')
  })
  it('a change that is refused after the text was written leaves no receipt: sent again, it is tried again', async () => {
    // The main page does not go while the person has another one.
    const { id, personId } = fresh()
    pages.createPage(owner, { personId, parentPageId: id, title: 'Ещё одна' })
    typing(id, 'Записано, а правка нет.')
    const change = { id: `del-${++n}-xxxx`, entity: 'page', op: 'delete', key: `page:${id}`, payload: { id, force: true } }
    const once = await push(anna, { clientId: 'c', mutations: [change] })
    expect(once.results[0].status).toBe('rejected')
    expect(textOf(id)).toContain('Записано, а правка нет.')
    expect((await push(anna, { clientId: 'c', mutations: [change] })).results[0].status).toBe('rejected')
  })
})

describe('an agent\'s new text of a page', () => {
  it('is still merged with what is being typed, not put over it', async () => {
    const { id } = fresh()
    typing(id, 'Печатает Анна.')
    await dispatch(owner, 'update_page', { id, content: [para('Родился в деревне у реки.')] })
    await Promise.resolve()
    const { persist } = await import('../lib/sync-server/doc-store')
    persist(id)
    expect(textOf(id)).toContain('у реки')
    expect(textOf(id)).toContain('Печатает Анна.')
  })
})
