// A person's card: made, changed and deleted. Reading the graph is in people-read.ts, the links between people in
// people-links.ts; both are given out here too, so the rest of the app keeps one door.
import { eq, isNull, and, or } from 'drizzle-orm'
import { getDb, schema } from '../db'
import type { Certainty, Claim, Fact, Marker, Person, Sex, Source } from '../types'
import { personName, yearOf } from '../types'
import { placeLink } from '../places'
import { presumedLiving } from '../life'
import { type Actor, Changes, mutate, newId, OpError, requireAccess, dropStoriesAboutNobody } from './core'
import { linksOf } from '../relation-rules'
import { say } from './app-config'
import { reconcile } from './merge'
import { assertAgentKeepsVisibility, hiddenFor } from './privacy'
import { renameChronicleMentions } from './chronicle-mentions'
import { checkMarkers } from './marker-check'
import { impossibleDate } from './date-range'
import { tieRowsOf } from './ties'
import { allPlaces, getPersonRow, label, PERSON_JSON } from './people-read'
import { link, refuseAgent, type LinkOptions, type QuickRelation } from './people-links'

export { hiddenFor }
export { impossibleDate }
export { allPlaces, canSeePerson, factKeys, findPerson, getGraph, getPersonRow, graphForPage, graphTag, hiddenPeople, seesStory, visiblePersonIds } from './people-read'
export { addParent, addUnion, linkPeople, linksToCheck, moveRelation, parentChange, removeParentLinks, removeRelation, setParents, updateRelation, type LinkOptions, type QuickRelation } from './people-links'

/** A chart that shows a death before a birth lies, whichever way the card was saved. */
export function assertDates(birth?: string | null, death?: string | null, written: (string | null | undefined)[] = [birth, death]) {
  // The calendar is asked about what is being written only: a date an older version stored does not block the other one.
  for (const d of written) { const bad = impossibleDate(d); if (bad) throw new OpError(400, '{date} is not a day on the calendar', { date: (d ?? '').trim() }) }
  const b = yearOf(birth ?? ''), d = yearOf(death ?? '')
  if (b && d && d < b) throw new OpError(400, 'death year {d} is before birth year {b}', { d, b })
}

export interface PersonInput {
  givenName?: string
  surname?: string
  maidenName?: string
  patronymic?: string
  otherNames?: string
  sex?: Sex
  birthDate?: string
  birthPlace?: string
  deathDate?: string
  deathPlace?: string
  birthPlaceId?: string | null
  deathPlaceId?: string | null
  living?: boolean
  keepPrivate?: boolean
  noChildren?: boolean
  neverMarried?: boolean
  certainty?: Certainty
  tags?: string[]
  facts?: Fact[]
  sources?: Source[]
  claims?: Claim[]
  markers?: Marker[]
}

export function normalize(input: PersonInput) {
  const { tags, facts, sources, claims, markers, ...rest } = input
  const row: Record<string, unknown> = { ...rest, updatedAt: Date.now() }
  if (tags !== undefined) row.tags = JSON.stringify(tags)
  if (facts !== undefined) row.facts = JSON.stringify(facts)
  if (sources !== undefined) row.sources = JSON.stringify(sources)
  if (claims !== undefined) row.claims = JSON.stringify(claims)
  if (markers !== undefined) row.markers = JSON.stringify(markers)
  if (input.birthDate !== undefined) row.birthYear = yearOf(input.birthDate)
  if (input.deathDate !== undefined) row.deathYear = yearOf(input.deathDate)
  return row
}

/**
 * Each place written on a card keeps beside it the record it means: the one that answers to the text, or the one the
 * person picked among several of one name. A link that no longer fits the text is dropped, so a corrected place is
 * never held to the old village. Only what this write touches is looked at; the text itself is never changed.
 */
export function linkPlaces(input: PersonInput, before?: Person): PersonInput {
  const touches = ['birthPlace', 'birthPlaceId', 'deathPlace', 'deathPlaceId', 'facts'].some((k) => k in input)
  // A new card that names no place has nothing to link.
  if (!touches || (!before && !input.birthPlace && !input.deathPlace && !input.facts?.some((f) => f.place || f.placeId))) return input
  const all = allPlaces()
  const out = { ...input }
  for (const f of ['birth', 'death'] as const) {
    const text = `${f}Place` as const, link = `${f}PlaceId` as const
    if (!(text in input) && !(link in input)) continue
    out[link] = placeLink(input[text] ?? before?.[text] ?? '', all, link in input ? input[link] : before?.[link])
  }
  if (input.facts) {
    const was = new Map((before?.facts ?? []).filter((f) => f.id).map((f) => [f.id, f.placeId]))
    out.facts = input.facts.map((f) => {
      const placeId = placeLink(f.place ?? '', all, f.placeId !== undefined ? f.placeId : f.id ? was.get(f.id) : null)
      const { placeId: _, ...rest } = f
      return placeId ? { ...rest, placeId } : rest
    })
  }
  return out
}

export function insertPerson(c: Changes, input: PersonInput) {
  // Asked only when there is something to check: it reads the archive's kinds, and an import makes thousands of cards.
  if (input.markers?.length) checkMarkers(input.markers)
  const id = newId()
  const row = normalize(linkPlaces(input))
  const birthYear = (row.birthYear as number | null) ?? null
  const deathYear = (row.deathYear as number | null) ?? null
  const living = input.deathDate ? false : input.living ?? presumedLiving(birthYear, { year: deathYear })
  c.insert('persons', { id, ...row, living })
  return id
}

/** Creates a person, optionally linked to an existing one through a relation. */
export function createPerson(
  actor: Actor,
  input: PersonInput,
  relation?: { type: QuickRelation; to: string; otherParentId?: string | null } & LinkOptions,
) {
  requireAccess(actor, 'person.edit')
  const name = [input.givenName, input.surname].filter(Boolean).join(' ')
  const personIds = relation ? [relation.to] : []
  if (relation) {
    // The other end must exist, or the chart and the kinship walk carry a link to nobody.
    if (!relation.to.startsWith('tmp_')) getPersonRow(relation.to)
    if (relation.otherParentId && !relation.otherParentId.startsWith('tmp_')) getPersonRow(relation.otherParentId)
  }
  checkMarkers(input.markers, { was: [] })
  return mutate(actor, { summary: `${say('Add')}: ${name}`, personIds }, (c) => {
    const sex: Sex | undefined = relation?.type === 'father' || relation?.type === 'son' ? 'M' : relation?.type === 'mother' || relation?.type === 'daughter' ? 'F' : undefined
    const id = insertPerson(c, { ...input, sex: input.sex ?? sex })
    // A reader's history leaves out entries naming nobody, so the new person must be named here.
    personIds.push(id)
    if (relation) {
      link(c, relation.type, relation.to, id, relation.otherParentId, { kind: relation.kind, certainty: relation.certainty, unionKind: relation.unionKind, startDate: relation.startDate, endDate: relation.endDate, endKind: relation.endKind })
      refuseAgent(actor, linksOf(relation.type, relation.to, id, relation.otherParentId, relation.kind))
    }
    return getPersonRow(id)
  })
}

export const FIELD: Record<string, string> = {
  givenName: 'Given name', surname: 'Surname', maidenName: 'Maiden name', patronymic: 'Patronymic', otherNames: 'Other names', tags: 'Group or label', facts: 'Facts', sources: 'Sources_plural', claims: 'Versions', markers: 'Genogram markers', sex: 'Sex', birthDate: 'Birth', birthPlace: 'Birthplace',
  deathDate: 'Death', deathPlace: 'Place of death', living: 'Living_male', keepPrivate: 'Hidden from readers', noChildren: 'Had no children', neverMarried: 'Never married', certainty: 'Certainty',
}

export function updatePerson(actor: Actor, id: string, input: PersonInput, seen?: Record<string, unknown>) {
  requireAccess(actor, 'person.edit')
  const p = getPersonRow(id)
  return mutate(actor, { summary: `${label(p)}: ${Object.keys(input).map((k) => say(FIELD[k] ?? k)).join(', ')}`, personIds: [id], key: `person:${id}` }, (c) => {
    // Read here, inside the write: nothing can slip in between the comparison and the change.
    const current = getPersonRow(id)
    const merged = seen ? reconcile(current, input as Record<string, unknown>, seen) as PersonInput : input
    checkMarkers(merged.markers, { was: (PERSON_JSON(current) as Person).markers ?? [] })
    const row = normalize(linkPlaces(merged, PERSON_JSON(current) as Person))
    // Only an edit of a date is checked: a card saved wrong by an older version can still have its other fields fixed.
    if ('birthDate' in row || 'deathDate' in row) assertDates((row.birthDate ?? p.birthDate) as string, (row.deathDate ?? p.deathDate) as string, [row.birthDate as string | undefined, row.deathDate as string | undefined])
    // A date of death wins over the "living" switch, whichever of the two is being written.
    if ((input.deathDate || input.living) && (row.deathDate ?? current.deathDate)) row.living = false
    assertAgentKeepsVisibility(actor, current, row)
    const updated = c.update('persons', id, row) as Person
    renameChronicleMentions(c, id, personName(current), personName(updated))
    return updated
  }) as Person
}

export function deletePerson(actor: Actor, id: string) {
  requireAccess(actor, 'person.delete')
  const db = getDb()
  const p = getPersonRow(id)
  mutate(actor, { summary: `${say('Delete person')}: ${label(p)}`, personIds: [id] }, (c) => {
    for (const r of db.select().from(schema.parentChild).where(or(eq(schema.parentChild.parentId, id), eq(schema.parentChild.childId, id))).all()) c.remove('parentChild', r.id)
    for (const r of db.select().from(schema.unions).where(or(eq(schema.unions.aId, id), eq(schema.unions.bId, id))).all()) c.remove('unions', r.id)
    for (const r of tieRowsOf(id)) c.remove('ties', r.id)
    for (const r of db.select().from(schema.mediaTags).where(eq(schema.mediaTags.personId, id)).all()) c.remove('mediaTags', r.id)
    for (const r of db.select().from(schema.pages).where(eq(schema.pages.personId, id)).all()) {
      // A page of another person nested below goes to the top level, rather than pointing at a page that is gone.
      for (const ch of db.select().from(schema.pages).where(eq(schema.pages.parentPageId, r.id)).all())
        if (ch.personId !== id) c.update('pages', ch.id, { parentPageId: null })
      c.remove('pages', r.id)
    }
    for (const r of db.select().from(schema.storyPeople).where(eq(schema.storyPeople.personId, id)).all()) c.remove('storyPeople', r.id)
    for (const r of db.select().from(schema.contacts).where(eq(schema.contacts.personId, id)).all()) c.remove('contacts', r.id)
    dropStoriesAboutNobody(c)
    // Accounts and invitations let go of the card, and a link asking for a story about this person is closed, so nothing points at a
    // card that is gone. An undo gives each one back that nobody has changed since (pointers.ts).
    for (const r of db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.personId, id)).all()) c.update('user', r.id, { personId: null })
    for (const r of db.select({ id: schema.invites.id }).from(schema.invites).where(eq(schema.invites.personId, id)).all()) c.update('invites', r.id, { personId: null })
    for (const r of db.select({ id: schema.storyRequests.id }).from(schema.storyRequests).where(and(eq(schema.storyRequests.personId, id), isNull(schema.storyRequests.revokedAt))).all()) c.update('storyRequests', r.id, { revokedAt: Date.now() })
    c.remove('persons', id)
  })
}

export function setAvatar(actor: Actor, personId: string, mediaId: string | null, crop: unknown) {
  requireAccess(actor, 'photo.edit')
  const p = getPersonRow(personId)
  mutate(actor, { summary: `${label(p)}: ${say('Set as avatar')}`, personIds: [personId] }, (c) =>
    c.update('persons', personId, { avatarMediaId: mediaId, avatarCrop: crop ? JSON.stringify(crop) : null, updatedAt: Date.now() }),
  )
}
