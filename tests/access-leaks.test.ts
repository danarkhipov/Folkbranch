// Ways out where a rule kept elsewhere used to be forgotten: relationship lines given to a model, account names given to a
// reader, a portrait on a photo nobody is marked on, a link to a living card kept after the right to edit. Invented people only.
import { beforeAll, describe, expect, it } from 'vitest'
import { join, leave, type LiveClient } from '../lib/live'
import type { Actor } from '../lib/ops/core'
import { exportGedcom } from '../lib/ops/gedcom'
import { listHistory } from '../lib/ops/history'
import { getGraph, graphForPage } from '../lib/ops/people'
import * as people from '../lib/ops/people'
import { acceptProposal, listProposals } from '../lib/ops/proposals'
import { suggest } from '../lib/ops/suggest'
import { getDb, schema } from '../lib/db'
import { canSeeMedia, getMedia, listAllMedia, listPersonMedia, prepareMediaFile, searchableMedia, uploadMedia } from '../lib/ops/media'
import { createShare, guestFromCookie, openShare, withoutWidening } from '../lib/ops/share'
import { ownCard, setMyPerson, setUserRole } from '../lib/ops/settings'
import { addTie, removeTie, updateTie } from '../lib/ops/ties'
import { undo } from '../lib/ops/core'
import { dispatch } from '../lib/ops/proposals'
import * as views from '../lib/ops/views'
import sharp from 'sharp'
import { eq } from 'drizzle-orm'
import { TOOLS } from '../lib/ops/tools'

const owner: Actor = { userId: 'o', name: 'Марфа Владелица', role: 'owner', personId: null }
const editor: Actor = { userId: 'e', name: 'Егор Правщик', role: 'editor', personId: null }
const reader: Actor = { userId: 'r', name: 'Роман Читатель', role: 'reader', personId: null }
const token: Actor = { userId: 'token:t', name: 'Агент', role: 'editor', personId: null, tokenId: 't' }
const readToken: Actor = { ...token, userId: 'token:ro', role: 'reader', tokenId: 'ro' }
const assistant: Actor = { ...editor, assistant: true }

let a = '', b = ''
const NOTE = 'ztienote'
beforeAll(() => {
  a = people.createPerson(owner, { givenName: 'Прохор', surname: 'Дубов', birthDate: '1870', deathDate: '1940' }).id
  b = people.createPerson(owner, { givenName: 'Устинья', surname: 'Дубова', birthDate: '1875', deathDate: '1950' }).id
})

describe('sensitive relationship lines stay with people', () => {
  /** Everything this caller can read about the two people, in one string. */
  const everything = async (who: Actor) => {
    const person = await TOOLS.find((t) => t.name === 'get_person')!.run(who, { id: a })
    return JSON.stringify([person, graphForPage(who).body(), exportGedcom(who, false), listHistory(who), listHistory(who, 100, a)])
  }
  it('neither the tools, REST, a GEDCOM file nor the history give one to a token or the assistant', async () => {
    addTie(editor, { aId: a, bId: b, kind: 'physical-abuse', note: `${NOTE}-kind` })
    addTie(editor, { aId: a, bId: b, kind: 'close', note: `${NOTE}-kept`, visibility: 'editors' })
    // Opened to relatives by an editor: that is not consent to send it to a model.
    const opened = addTie(editor, { aId: a, bId: b, kind: 'cut-off', note: `${NOTE}-opened`, from: '1911', visibility: 'readers' })
    updateTie(editor, opened.id, { note: `${NOTE}-changed` })
    const gone = addTie(editor, { aId: a, bId: b, kind: 'cut-off', note: `${NOTE}-gone`, from: '1912', visibility: 'readers' })
    removeTie(editor, gone.id)
    addTie(editor, { aId: a, bId: b, kind: 'close', note: 'plainnote' })
    for (const who of [token, readToken, assistant]) {
      const text = await everything(who)
      expect(text.match(/ztienote[a-z-]*/g)).toBeNull()
      expect(text).not.toMatch(/physical-abuse|cut-off|\b191[12]\b/)
      expect(text).toContain('plainnote')
    }
    // People go on seeing what they saw.
    expect(await everything(editor)).toContain(`${NOTE}-kind`)
    expect(getGraph(reader).ties!.map((t) => t.kind).sort()).toEqual(['close', 'cut-off'])
  })
})

describe('the history of a relationship line follows who may see the line now', () => {
  const told = (who: Actor) => [...listHistory(who), ...listHistory(who, 100, a)].map((e) => e.summary).join('\n')
  it('a line kept for editors after it was open to readers keeps its kind and years to them', () => {
    const open = addTie(editor, { aId: a, bId: b, kind: 'conflict', direction: 'forward', from: '1960', to: '1975' })
    const opened = addTie(editor, { aId: a, bId: b, kind: 'physical-abuse', from: '1921', visibility: 'readers' })
    for (const year of ['1960', '1921']) expect(told(reader)).toContain(year)
    updateTie(editor, open.id, { visibility: 'editors' })
    updateTie(editor, opened.id, { visibility: '' })
    for (const who of [reader, readToken]) {
      expect(told(who)).not.toMatch(/1960|1975|1921|→/)
      expect(told(who)).toContain('Прохор Дубов')
    }
    expect(told(editor)).toMatch(/1960/)
    // Nor is it sent to a model that may otherwise read what editors do.
    for (const who of [token, assistant]) expect(told(who)).not.toMatch(/1960|1921/)
    updateTie(editor, open.id, { visibility: '' })
    expect(told(reader)).toContain('1960')
    updateTie(editor, open.id, { visibility: 'editors' })
    removeTie(editor, open.id)
    removeTie(editor, opened.id)
    expect(told(reader)).not.toMatch(/1960|1921/)
    undo(editor, listHistory(editor)[0].id, 'x')
    expect(told(reader)).not.toMatch(/1960|1921/)
  })
})

describe('account names stay with editors', () => {
  it('a reader reads what changed and when, not whose account it was', () => {
    suggest(reader, { personId: a, patch: { birthPlace: 'Тула' } })
    acceptProposal(owner, listProposals(owner)[0].id)
    for (const list of [listHistory(reader), listHistory(reader, 100, a), listHistory(readToken)]) {
      expect(list.length).toBeGreaterThan(0)
      expect(JSON.stringify(list)).not.toMatch(/Владелица|Правщик|Роман Читатель/)
      expect(list.every((e) => e.actorName === '' && e.userId === '')).toBe(true)
    }
    expect(JSON.stringify(listHistory(editor))).toContain('Правщик')
  })
  it('nor who else has the archive open', async () => {
    const heard: Record<string, string> = {}
    const client = (who: Actor): LiveClient => ({ id: who.userId, userId: who.userId, name: who.name, focusId: a, canSee: () => true, seesAccounts: who.role !== 'reader', send: (t) => { if (t.startsWith('event: presence')) heard[who.userId] = t }, close: () => {} })
    const open = [owner, editor, reader].map(client)
    open.forEach((c) => join(c))
    await new Promise((r) => setTimeout(r, 300))
    open.forEach(leave)
    expect(heard.r).toContain('data: []')
    expect(heard.e).toContain('Владелица')
    expect(heard.e).toContain('Читатель')
  })
})

describe('a portrait on a photo nobody is marked on', () => {
  const photo = async (name: string) => (await uploadMedia(owner, await sharp({ create: { width: 30, height: 30, channels: 3, background: '#654' } }).jpeg().toBuffer(), name)).id
  const seen = (who: Actor, id: string) => ({
    asked: canSeeMedia(who, id),
    listed: listAllMedia(who).some((m) => m.id === id),
    searched: [...searchableMedia(who)].some((m) => m.id === id),
  })
  it('follows the card it is on, and any other such photo is still shown to everyone', async () => {
    const living = people.createPerson(owner, { givenName: 'Лена', surname: 'Дубова', birthDate: '1990' }).id
    const portrait = await photo('живая.jpg'), other = await photo('дом.jpg'), ofDead = await photo('дед.jpg')
    people.setAvatar(owner, living, portrait, null)
    people.setAvatar(owner, a, ofDead, null)
    expect(seen(reader, portrait)).toEqual({ asked: false, listed: false, searched: false })
    expect(() => getMedia(reader, portrait)).toThrow('not found')
    expect(() => prepareMediaFile(readToken, portrait, 'orig')).toThrow('not found')
    for (const id of [other, ofDead]) expect(seen(reader, id)).toEqual({ asked: true, listed: true, searched: true })
    expect(seen({ ...reader, personId: living }, portrait).asked).toBe(true)
    expect(seen(editor, portrait)).toEqual({ asked: true, listed: true, searched: true })
    expect(listPersonMedia(reader, a).some((m) => m.id === portrait)).toBe(false)
    // Once the person is marked as deceased the card is open, and its portrait with it.
    people.updatePerson(owner, living, { living: false })
    expect(seen(reader, portrait).asked).toBe(true)
  })
  it('by a link to one branch, only portraits of that branch', async () => {
    const far = people.createPerson(owner, { givenName: 'Дальний', surname: 'Чужов', deathDate: '1950' }).id
    const near = await photo('свой.jpg'), away = await photo('чужой.jpg'), nobody = await photo('пейзаж.jpg')
    people.setAvatar(owner, b, near, null)
    people.setAvatar(owner, far, away, null)
    const guest: Actor = { ...reader, userId: 'guest:x', guest: { viewId: 'v', only: new Set([a, b]) } }
    expect([near, away, nobody].map((id) => seen(guest, id).asked)).toEqual([true, false, false])
    expect([near, away, nobody].map((id) => seen(guest, id).listed)).toEqual([true, false, false])
  })
})

describe('the link between an account and a card', () => {
  const account = (id: string, role: string, personId: string | null = null) => getDb().insert(schema.user).values({ id, name: id, email: `${id}@example.org`, emailVerified: false, role, personId, createdAt: new Date(), updatedAt: new Date() } as never).run()
  const linkOf = (id: string) => getDb().select({ personId: schema.user.personId }).from(schema.user).where(eq(schema.user.id, id)).get()!.personId
  it('goes when an editor becomes a reader, and stays with a reader the owner gave a card', () => {
    const card = people.createPerson(owner, { givenName: 'Инна', birthDate: '1985' }).id, own = people.createPerson(owner, { givenName: 'Пётр', birthDate: '1980' }).id
    account('al-editor', 'editor')
    account('al-reader', 'reader', own)
    setMyPerson({ ...editor, userId: 'al-editor' }, card)
    expect(linkOf('al-editor')).toBe(card)
    setUserRole(owner, 'al-editor', 'reader')
    setUserRole(owner, 'al-reader', 'reader')
    expect(linkOf('al-editor')).toBeNull()
    expect(linkOf('al-reader')).toBe(own)
  })
  it('of someone made a reader before that link went with the right to edit counts for nothing, and a card given with an invitation stays', () => {
    const card = people.createPerson(owner, { givenName: 'Вера', birthDate: '1985' }).id
    const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 24 * 3600_000)
    const invited = (id: string, personId: string | null, role: string, usedAt: Date) => getDb().insert(schema.invites).values({ id, tokenHash: id, name: id, role, personId, createdBy: 'o', createdAt: usedAt, expiresAt: usedAt, usedAt } as never).run()
    const reader = (id: string, createdAt: Date) => { account(id, 'reader', card); getDb().update(schema.user).set({ createdAt }).where(eq(schema.user.id, id)).run(); return getDb().select().from(schema.user).where(eq(schema.user.id, id)).get()! as never as Parameters<typeof ownCard>[0] }
    // Came as an editor, chose the card, was made a reader by 1.12: the row still names the card, and nobody is shown it.
    invited('al-i1', null, 'editor', at(30))
    const demoted = reader('al-demoted', at(30))
    expect(demoted.personId).toBe(card)
    expect(ownCard(demoted)).toBeNull()
    // Nor does it help that the owner gave the same card to somebody else, or gave it to them as an editor.
    invited('al-i2', card, 'reader', at(5))
    invited('al-i3', card, 'editor', at(30))
    expect(ownCard(demoted)).toBeNull()
    expect(ownCard(reader('al-given', at(5)))).toBe(card)
    // Made an editor again, they have the card they had chosen.
    expect(ownCard({ ...demoted, role: 'editor' })).toBe(card)
    expect(linkOf('al-demoted')).toBe(card)
  })
  it('an editor cannot take a card another account has', () => {
    const card = people.createPerson(owner, { givenName: 'Занятая', birthDate: '1985' }).id
    account('al-first', 'reader', card)
    account('al-second', 'editor')
    expect(() => setMyPerson({ ...editor, userId: 'al-second' }, card)).toThrow(expect.objectContaining({ status: 409 }))
    expect(linkOf('al-second')).toBeNull()
    // Asking again for one's own card is no conflict.
    getDb().update(schema.user).set({ role: 'editor' }).where(eq(schema.user.id, 'al-first')).run()
    expect(() => setMyPerson({ ...editor, userId: 'al-first' }, card)).not.toThrow()
  })
})

describe('a view behind a working link', () => {
  const viewOf = (id: string) => getDb().select().from(schema.views).where(eq(schema.views.id, id)).get()!
  function family() {
    const root = people.createPerson(owner, { givenName: 'Корень', deathDate: '1950' }).id
    const child = people.createPerson(owner, { givenName: 'Ветвь', deathDate: '1980' }, { type: 'son', to: root }).id
    return { root, child }
  }
  const guestOf = (token: string) => guestFromCookie(openShare(token, undefined).cookie)!
  it('is widened by the owner only: not by an editor, an agent, or an undo', async () => {
    const { root, child } = family()
    const { id } = views.createView(owner, { name: 'Ветка', scope: 'descendants', focusId: root, collapsed: [] })
    const { token: link } = createShare(owner, { name: 'Гость', viewId: id })
    const wide = { id, patch: { scope: 'all' } }
    for (const who of [editor, { ...token, review: false }, assistant, { ...owner, assistant: true }])
      await expect(dispatch(who, 'update_view', wide)).rejects.toMatchObject({ status: 403 })
    expect(viewOf(id).scope).toBe('descendants')
    expect([...guestOf(link).guest!.only!].sort()).toEqual([root, child].sort())
    // Narrowing it, renaming it and placing cards are an editor's to do as before; taking the narrowing back is widening again.
    await dispatch(editor, 'update_view', { id, patch: { name: 'Ветка Корня', collapsed: [root] } })
    expect([...guestOf(link).guest!.only!]).toEqual([root])
    const entry = listHistory(owner)[0]
    await expect(dispatch(editor, 'undo', { historyId: entry.id })).rejects.toMatchObject({ status: 403 })
    expect(JSON.parse(viewOf(id).collapsed)).toEqual([root])
    withoutWidening(owner, () => undo(owner, entry.id, 'x'))
    expect(JSON.parse(viewOf(id).collapsed)).toEqual([])
    views.agentUpdateView(owner, id, { scope: 'all' })
    expect(guestOf(link).guest!.only!.size).toBeGreaterThan(2)
  })
  it('a view with no link is changed as before', async () => {
    const { root } = family()
    const { id } = views.createView(owner, { name: 'Своя', scope: 'near', focusId: root, collapsed: [] })
    await dispatch(editor, 'update_view', { id, patch: { scope: 'all' } })
    expect(viewOf(id).scope).toBe('all')
  })
  it('a branch that lost the person it starts from shows nobody, not everybody', () => {
    const { root } = family()
    const { id } = views.createView(owner, { name: 'Пустая', scope: 'near', focusId: root, collapsed: [] })
    const { token } = createShare(owner, { name: 'Гость', viewId: id })
    getDb().update(schema.views).set({ focusId: null, updatedAt: Date.now() + 1 }).where(eq(schema.views.id, id)).run()
    expect(guestOf(token).guest!.only!.size).toBe(0)
  })
})
