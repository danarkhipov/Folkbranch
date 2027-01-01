// The links between people: who is whose parent or partner, made, moved and taken away, and which of them cannot be.
import { and, eq, inArray, ne, or } from 'drizzle-orm'
import { getDb, schema, statement } from '../db'
import type { Certainty, ParentKind, UnionEnd, UnionKind } from '../types'
import { placeLink } from '../places'
import { type Actor, type Change, Changes, isAgent, mutate, newId, OpError, requireAccess } from './core'
import { refusal, relationIndex, linksOf, type NewLink, type Relations } from '../relation-rules'
import { say } from './app-config'
import { impossibleDate } from './date-range'
import { allPlaces, getPersonRow, label } from './people-read'

export type QuickRelation = 'father' | 'mother' | 'son' | 'daughter' | 'spouse'

/** Attaches two existing people; `other` takes the role named by `type` relative to `to`. */
export interface LinkOptions { kind?: ParentKind; certainty?: Certainty; unionKind?: UnionKind; startDate?: string; endDate?: string; endKind?: UnionEnd }

export function linkPeople(actor: Actor, type: QuickRelation, to: string, other: string, otherParentId?: string | null, opts: LinkOptions = {}) {
  requireAccess(actor, 'relation.edit')
  const a = getPersonRow(to), b = getPersonRow(other)
  mutate(actor, { summary: `${label(a)} — ${label(b)}`, personIds: [to, other] }, (c) => {
    link(c, type, to, other, otherParentId, opts)
    refuseAgent(actor, linksOf(type, to, other, otherParentId, opts.kind))
  })
}

export function link(c: Changes, type: QuickRelation, to: string, other: string, otherParentId?: string | null, opts: LinkOptions = {}) {
  if (to === other) throw new OpError(400, 'same person')
  if (type === 'spouse') {
    // The dates of a union are checked as the dates of a person are: a day that is not on the calendar is refused.
    for (const d of [opts.startDate, opts.endDate]) { if (impossibleDate(d)) throw new OpError(400, '{date} is not a day on the calendar', { date: (d ?? '').trim() }) }
    return addUnion(c, to, other, opts.unionKind, opts.startDate, opts.endDate, '', undefined, opts.endKind)
  }
  if (type === 'father' || type === 'mother') {
    addParent(c, other, to, opts.kind, opts.certainty)
    // A second parent next to an existing one forms a family: the pair gets its dot. Parents of the same kind go
    // together, so a birth mother joins the birth father and not an adoptive one.
    const others = getDb().select().from(schema.parentChild).where(eq(schema.parentChild.childId, to)).all().filter((r) => r.parentId !== other)
    const alike = others.filter((r) => r.kind === (opts.kind ?? 'birth'))
    const partner = alike.length === 1 ? alike[0] : !alike.length && others.length === 1 ? others[0] : undefined
    // Nobody asked for this couple, so it is not made of two people who cannot be one.
    if (partner && !relationIndex(storedRelations([partner.parentId, other]))({ type: 'union', aId: partner.parentId, bId: other }).length) addUnion(c, partner.parentId, other)
    return
  }
  addParent(c, to, other, opts.kind, opts.certainty)
  if (otherParentId) addParent(c, otherParentId, other, opts.kind, opts.certainty)
}

/** Whether `candidate` is `of` or one of their ancestors. */
function isAncestor(candidate: string, of: string) {
  return !!statement(`
    with recursive up(id) as (select ? union select p.parent_id from parent_child p join up on p.child_id = up.id)
    select 1 from up where id = ? limit 1`).get(of, candidate)
}

/** The link between two people, either way round for a couple, asked once per link of an import. */
const parentLink = (parentId: string, childId: string) => statement('select 1 from parent_child where parent_id = ? and child_id = ?').get(parentId, childId)

const couple = (a: string, b: string) => statement('select 1 from unions where (a_id = ? and b_id = ?) or (a_id = ? and b_id = ?)').get(a, b, b, a)

export function addParent(c: Changes, parentId: string, childId: string, kind: ParentKind = 'birth', certainty: Certainty = 'family') {
  if (parentLink(parentId, childId)) return
  if (isAncestor(childId, parentId)) throw new OpError(400, 'a person cannot be their own ancestor')
  c.insert('parentChild', { id: newId(), parentId, childId, kind, certainty })
}

/** The links around these people as they are stored: their parents, and the couples they are in. */
function storedRelations(ids: string[]): Relations {
  const db = getDb()
  const parentChild = db.select().from(schema.parentChild).where(inArray(schema.parentChild.childId, ids)).all()
  const unions = db.select().from(schema.unions).where(or(inArray(schema.unions.aId, ids), inArray(schema.unions.bId, ids))).all()
  const persons = db.select({ id: schema.persons.id, sex: schema.persons.sex, birthYear: schema.persons.birthYear }).from(schema.persons)
    .where(inArray(schema.persons.id, [...new Set([...ids, ...parentChild.map((l) => l.parentId)])])).all()
  return { persons, parentChild, unions }
}

const touched = (links: NewLink[]) => [...new Set(links.flatMap((l) => (l.type === 'parent' ? [l.parentId, l.childId] : [l.aId, l.bId])))]

/** A person is warned by the screen and may go on; a program is not let make an impossible link. Called after the write, inside it, so a refusal takes it back. */
export function refuseAgent(actor: Actor, links: NewLink[]) {
  if (!isAgent(actor) || !links.length) return
  const problem = links.flatMap(relationIndex(storedRelations(touched(links))))[0]
  if (problem) throw new OpError(400, refusal(problem, (id) => label(getPersonRow(id))))
}

/** What an import adds to its history line: the links it brought that look impossible. They are kept as the file has them. */
export function linksToCheck(changes: Change[]): string {
  const links: NewLink[] = changes.flatMap((ch): NewLink[] => {
    const r = ch.before ? null : (ch.after as Record<string, string> | null)
    if (!r) return []
    if (ch.table === 'parentChild') return [{ type: 'parent', parentId: r.parentId, childId: r.childId, kind: r.kind as ParentKind }]
    return ch.table === 'unions' ? [{ type: 'union', aId: r.aId, bId: r.bId }] : []
  })
  if (!links.length) return ''
  const db = getDb()
  const problems = relationIndex({
    persons: db.select({ id: schema.persons.id, sex: schema.persons.sex, birthYear: schema.persons.birthYear }).from(schema.persons).all(),
    parentChild: db.select().from(schema.parentChild).all(),
    unions: db.select().from(schema.unions).all(),
  })
  const doubtful = links.filter((l) => problems(l).length)
  if (!doubtful.length) return ''
  const name = (id: string) => label(db.select().from(schema.persons).where(eq(schema.persons.id, id)).get())
  const shown = doubtful.slice(0, 3).map((l) => (l.type === 'parent' ? `${name(l.parentId)} → ${name(l.childId)}` : `${name(l.aId)} + ${name(l.bId)}`))
  return ` · ${say('Links to check')}: ${shown.join(', ')}${doubtful.length > 3 ? ` (+${doubtful.length - 3})` : ''}`
}

export function addUnion(c: Changes, aId: string, bId: string, kind: UnionKind = 'marriage', startDate = '', endDate = '', place = '', certainty?: Certainty, endKind: UnionEnd = '') {
  // One person is never a couple with themself, whatever the file says.
  if (aId === bId) return
  if (!couple(aId, bId)) c.insert('unions', { id: newId(), aId, bId, kind, startDate, endDate, ...(endKind ? { endKind } : {}), place, placeId: place ? placeLink(place, allPlaces()) : null, ...(certainty ? { certainty } : {}) })
}

export function updateRelation(actor: Actor, type: 'parent' | 'union', id: string, patch: Record<string, string | null | undefined>) {
  requireAccess(actor, 'relation.edit')
  const table = type === 'parent' ? 'parentChild' : 'unions'
  const db = getDb()
  const row = type === 'parent' ? db.select().from(schema.parentChild).where(eq(schema.parentChild.id, id)).get() : db.select().from(schema.unions).where(eq(schema.unions.id, id)).get()
  const ids = !row ? [] : 'parentId' in row ? [row.parentId, row.childId] : [row.aId, row.bId]
  // A marriage's place keeps its link as a card's places do: the record the text means, or the one picked.
  const linked: Record<string, unknown> = { ...patch }
  if (type === 'union' && row && ('place' in patch || 'placeId' in patch)) {
    const u = row as typeof schema.unions.$inferSelect
    linked.placeId = placeLink(patch.place ?? u.place, allPlaces(), 'placeId' in patch ? patch.placeId : u.placeId)
  }
  mutate(actor, { summary: `${say('Link_relation')}: ${Object.values(patch).filter(Boolean).join(', ')}`, personIds: ids }, (c) => {
    c.update(table, id, linked)
    if (row && 'parentId' in row && patch.kind === 'birth' && row.kind !== 'birth') refuseAgent(actor, [{ type: 'parent', parentId: row.parentId, childId: row.childId }])
  })
}

/**
 * Moves one end of a link to another person, as one change: `end` is parent or child of a parent link, or a or b of a union.
 * `also` names more links of the same kind that move with it (the links of one child to both parents). The checks are
 * those of adding the same link new, so nothing can be made that drawing it could not.
 */
export function moveRelation(actor: Actor, type: 'parent' | 'union', id: string, end: 'parent' | 'child' | 'a' | 'b', to: string, also: string[] = []) {
  requireAccess(actor, 'relation.delete')
  const db = getDb()
  getPersonRow(to)
  const moves = [id, ...also].map((linkId) => {
    const row = type === 'parent' ? db.select().from(schema.parentChild).where(eq(schema.parentChild.id, linkId)).get() : db.select().from(schema.unions).where(eq(schema.unions.id, linkId)).get()
    if (!row) throw new OpError(404, 'not found')
    const ends: Record<string, string> = 'parentId' in row ? { parent: row.parentId, child: row.childId } : { a: row.aId, b: row.bId }
    if (!(end in ends)) throw new OpError(400, `${end} is not an end of a ${type} link`)
    const was = ends[end]
    if (was === to) throw new OpError(400, 'the link already ends there')
    let patch: Record<string, string>
    if ('parentId' in row) {
      const parentId = end === 'parent' ? to : row.parentId, childId = end === 'child' ? to : row.childId
      if (parentId === childId) throw new OpError(400, 'same person')
      if (db.select().from(schema.parentChild).where(and(eq(schema.parentChild.parentId, parentId), eq(schema.parentChild.childId, childId))).get()) throw new OpError(400, 'they are already linked')
      // The link itself is leaving, so the check must not count it.
      const up = db.$client.prepare(`
        with recursive up(id) as (select ? union select p.parent_id from parent_child p join up on p.child_id = up.id where p.id != ?)
        select 1 from up where id = ? limit 1`).get(parentId, linkId, childId)
      if (up) throw new OpError(400, 'a person cannot be their own ancestor')
      patch = { parentId, childId }
    } else {
      const aId = end === 'a' ? to : row.aId, bId = end === 'b' ? to : row.bId
      if (aId === bId) throw new OpError(400, 'same person')
      if (db.select().from(schema.unions).where(and(ne(schema.unions.id, linkId), or(and(eq(schema.unions.aId, aId), eq(schema.unions.bId, bId)), and(eq(schema.unions.aId, bId), eq(schema.unions.bId, aId))))).get()) throw new OpError(400, 'they are already a couple')
      patch = { aId, bId }
    }
    const made: NewLink = 'parentId' in row ? { type: 'parent', parentId: patch.parentId, childId: patch.childId, kind: row.kind as ParentKind } : { type: 'union', aId: patch.aId, bId: patch.bId }
    return { linkId, patch, made, was, people: Object.values(ends).concat(Object.values(patch)) }
  })
  const names = [moves[0].was, to].map((i) => label(getPersonRow(i))).join(' → ')
  mutate(actor, { summary: `${say('Link_relation')}: ${names}`, personIds: [...new Set(moves.flatMap((m) => m.people))] }, (c) => {
    for (const m of moves) c.update(type === 'parent' ? 'parentChild' : 'unions', m.linkId, m.patch)
    refuseAgent(actor, moves.map((m) => m.made))
  })
}

/** What making `parentIds` the parents of a child does to the links there are. Asked before the change too, for whoever must agree to a removal. */
export function parentChange(childId: string, parentIds: string[]) {
  const have = getDb().select().from(schema.parentChild).where(eq(schema.parentChild.childId, childId)).all()
  return { drop: have.filter((l) => !parentIds.includes(l.parentId)), add: [...new Set(parentIds)].filter((id) => !have.some((l) => l.parentId === id)) }
}

/**
 * Makes `parentIds` (one or two people) the parents of a child, as one change: the missing links are added and any other
 * parent link is removed, whatever its kind. A link that stays keeps its kind, so an adopted or step parent is not turned
 * into a birth parent by being kept. Unions are not touched.
 */
export function setParents(actor: Actor, childId: string, parentIds: string[]) {
  requireAccess(actor, 'relation.edit')
  const db = getDb()
  const child = getPersonRow(childId)
  const wanted = [...new Set(parentIds)]
  if (wanted.length < 1 || wanted.length > 2) throw new OpError(400, 'a child has one or two parents')
  if (wanted.includes(childId)) throw new OpError(400, 'same person')
  const parents = wanted.map((id) => getPersonRow(id))
  const { drop, add } = parentChange(childId, wanted)
  if (!drop.length && !add.length) throw new OpError(400, 'nothing to change')
  for (const id of add) {
    const up = db.$client.prepare(`
      with recursive up(id) as (select ? union select p.parent_id from parent_child p join up on p.child_id = up.id)
      select 1 from up where id = ? limit 1`).get(id, childId)
    if (up) throw new OpError(400, 'a person cannot be their own ancestor')
  }
  const names = parents.map(label).join(wanted.length === 2 ? ' + ' : '')
  mutate(actor, { summary: `${say('Link_relation')}: ${label(child)} ← ${names}`, personIds: [childId, ...wanted, ...drop.map((l) => l.parentId)] }, (c) => {
    for (const l of drop) c.remove('parentChild', l.id)
    for (const id of add) c.insert('parentChild', { id: newId(), parentId: id, childId, kind: 'birth', certainty: 'family' })
    refuseAgent(actor, add.map((id) => ({ type: 'parent', parentId: id, childId })))
  })
}

export function removeRelation(actor: Actor, type: 'parent' | 'union', id: string) {
  requireAccess(actor, 'relation.delete')
  const db = getDb()
  const row = type === 'parent'
    ? db.select().from(schema.parentChild).where(eq(schema.parentChild.id, id)).get()
    : db.select().from(schema.unions).where(eq(schema.unions.id, id)).get()
  if (!row) throw new OpError(404, 'not found')
  const ids = 'parentId' in row ? [row.parentId, row.childId] : [row.aId, row.bId]
  const names = ids.map((i) => label(db.select().from(schema.persons).where(eq(schema.persons.id, i)).get())).join(' — ')
  mutate(actor, { summary: `${say('Remove relation')}: ${names}`, personIds: ids }, (c) => c.remove(type === 'parent' ? 'parentChild' : 'unions', id))
}

/** Takes a child off several parents as one change, so one undo brings it all back. */
export function removeParentLinks(actor: Actor, ids: string[]) {
  requireAccess(actor, 'relation.delete')
  const db = getDb()
  const rows = ids.map((id) => db.select().from(schema.parentChild).where(eq(schema.parentChild.id, id)).get())
  if (rows.some((r) => !r)) throw new OpError(404, 'not found')
  const people = [...new Set(rows.flatMap((r) => [r!.parentId, r!.childId]))]
  const names = [rows[0]!.childId, ...rows.map((r) => r!.parentId)].map((i) => label(db.select().from(schema.persons).where(eq(schema.persons.id, i)).get())).join(' — ')
  mutate(actor, { summary: `${say('Remove relation')}: ${names}`, personIds: people }, (c) => ids.forEach((id) => c.remove('parentChild', id)))
}
