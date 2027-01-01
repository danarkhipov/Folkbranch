// Two cards that turn out to be one person. Everything either card held survives on the one that stays: a value
// that lost becomes a version, nothing is thrown away, and one undo brings both cards back as they were.
import { eq, or, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { cardCertainty, mergeClaims } from '../claims'
import { getDb, schema } from '../db'
import { isLiving } from '../life'
import { relationIndex } from '../relation-rules'
import { likeness, NEAR_YEARS } from '../same-person'
import { foldText } from '../util/fold'
import { uniteMarkers } from '../genogram'
import { personName, yearOf, type Claim, type ClaimField, type Fact, type Marker, type Source } from '../types'
import { type Actor, Changes, mutate, mutateGroup, newId, OpError, requireAccess, settlePages } from './core'
import { rootOf } from '../page-root'
import { getPersonRow } from './people'
import { rowsOf, settleRoot } from './page-root'
import { moveTies } from './ties'
import { mapChronicleStrings, replaceDefaultMention } from './chronicle-mentions'
import { getSetting, say, tell, setSetting } from './app-config'

export const MERGE_FIELDS = ['givenName', 'patronymic', 'surname', 'maidenName', 'birthDate', 'birthPlace', 'deathDate', 'deathPlace', 'sex', 'otherNames'] as const
export type MergeField = (typeof MERGE_FIELDS)[number]
const VERSIONED: ClaimField[] = ['givenName', 'patronymic', 'surname', 'maidenName', 'birthDate', 'birthPlace', 'deathDate', 'deathPlace']
const NOT_SAME = 'notDuplicates'
const MAX_CANDIDATES = 100
/** The score from which two cards are offered as one person. */
const ENOUGH = 6

type Row = typeof schema.persons.$inferSelect
const list = <T>(s: string | null) => JSON.parse(s ?? '[]') as T[]
const blank = (f: MergeField, v: unknown) => !v || (f === 'sex' && v === 'U')

/** Who is above and below someone, as if the two cards were already one. */
function relatives(keepId: string, dropId: string) {
  const db = getDb()
  const one = (id: string) => (id === dropId ? keepId : id)
  const up = new Map<string, string[]>(), down = new Map<string, string[]>()
  for (const l of db.select().from(schema.parentChild).all()) {
    const parent = one(l.parentId), child = one(l.childId)
    up.set(child, [...(up.get(child) ?? []), parent])
    down.set(parent, [...(down.get(parent) ?? []), child])
  }
  const walk = (next: Map<string, string[]>) => {
    const seen = new Set<string>()
    const stack = [...(next.get(keepId) ?? [])]
    while (stack.length) {
      const id = stack.pop()!
      if (seen.has(id)) continue
      seen.add(id)
      stack.push(...(next.get(id) ?? []))
    }
    return seen
  }
  return { above: walk(up), below: walk(down) }
}

/** Why these two cannot be one person, in words, or null when they can. */
function whyNot(keepId: string, dropId: string) {
  if (keepId === dropId) return tell('It is the same card')
  const { above, below } = relatives(keepId, dropId)
  if (above.has(keepId) || below.has(keepId)) return tell('One is an ancestor of the other: a person would become their own ancestor')
  if ([...above].some((id) => below.has(id))) return tell('A person would be both ancestor and descendant of one relative')
  const u = schema.unions
  const unions = getDb().select().from(u).where(or(eq(u.aId, keepId), eq(u.bId, keepId), eq(u.aId, dropId), eq(u.bId, dropId))).all()
  const partners = unions.map((x) => ({ a: x.aId === dropId ? keepId : x.aId, b: x.bId === dropId ? keepId : x.bId }))
  if (partners.some((p) => p.a === p.b)) return tell('They are spouses: a person cannot be married to themself')
  const spouses = partners.map((p) => (p.a === keepId ? p.b : p.a))
  if (spouses.some((id) => above.has(id) || below.has(id))) return tell('A person would be married to their own ancestor or descendant')
  // Whether the card that stays may be a partner of each of its partners-to-be is the shared rule of links, asked of the links as the merge leaves them.
  const pc = schema.parentChild
  const stays = (id: string) => (id === dropId ? keepId : id)
  const links = getDb().select().from(pc).where(inArray(pc.childId, [keepId, dropId, ...spouses])).all().map((l) => ({ ...l, parentId: stays(l.parentId), childId: stays(l.childId) }))
  const problems = relationIndex({ persons: [], parentChild: links, unions: [] })
  if (spouses.some((id) => problems({ type: 'union', aId: keepId, bId: id }).length)) return tell('After the merge the person would be married to their own relative')
  return null
}

function counts(id: string) {
  const db = getDb()
  const pc = schema.parentChild, u = schema.unions
  return {
    parents: db.select({ id: pc.id }).from(pc).where(eq(pc.childId, id)).all().length,
    children: db.select({ id: pc.id }).from(pc).where(eq(pc.parentId, id)).all().length,
    unions: db.select({ id: u.id }).from(u).where(or(eq(u.aId, id), eq(u.bId, id))).all().length,
    pages: db.select({ id: schema.pages.id }).from(schema.pages).where(eq(schema.pages.personId, id)).all().length,
    photos: db.select({ id: schema.mediaTags.id }).from(schema.mediaTags).where(eq(schema.mediaTags.personId, id)).all().length,
    stories: db.select({ id: schema.storyPeople.id }).from(schema.storyPeople).where(eq(schema.storyPeople.personId, id)).all().length,
    contacts: db.select({ id: schema.contacts.id }).from(schema.contacts).where(eq(schema.contacts.personId, id)).all().length,
  }
}

const birthParents = (id: string) => getDb().select().from(schema.parentChild).where(eq(schema.parentChild.childId, id)).all().filter((l) => l.kind === 'birth').map((l) => l.parentId)

/** What the merge would do, for a person to read before saying yes. */
export function previewMerge(actor: Actor, keepId: string, dropId: string) {
  requireAccess(actor, 'editors.read')
  const keep = getPersonRow(keepId), drop = getPersonRow(dropId)
  const warnings: string[] = []
  const parents = new Set([...birthParents(keepId), ...birthParents(dropId)])
  if (parents.size > 2) warnings.push(tell('The person will have more than two birth parents. Check them after merging.'))
  if (keep.sex !== drop.sex && !blank('sex', keep.sex) && !blank('sex', drop.sex)) warnings.push(tell('The cards give different sexes'))
  const a = keep.birthYear, b = drop.birthYear
  if (a && b && Math.abs(a - b) > 10) warnings.push(`${tell('Birth years differ by')} ${Math.abs(a - b)}`)
  const accounts = getDb().select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.personId, dropId)).all()
  if (accounts.length) warnings.push(tell('An account is linked to the card going away: it moves to the one that stays'))
  return {
    blocked: whyNot(keepId, dropId),
    warnings,
    fields: MERGE_FIELDS.map((field) => ({ field, keep: String(keep[field] ?? ''), drop: String(drop[field] ?? '') })),
    keep: { id: keepId, name: personName(keep as never), updatedAt: keep.updatedAt, ...counts(keepId) },
    drop: { id: dropId, name: personName(drop as never), updatedAt: drop.updatedAt, ...counts(dropId) },
  }
}

const input = z.object({
  keepId: z.string().max(40),
  dropId: z.string().max(40),
  choose: z.partialRecord(z.enum(MERGE_FIELDS), z.enum(['keep', 'drop'])).default({}),
  seen: z.object({ keep: z.number(), drop: z.number() }),
})

const sameFact = (f: Fact) => JSON.stringify([f.kind, f.date, f.place, f.note, f.source ?? ''])
const sameSource = (s: Source) => s.id ?? JSON.stringify([s.title, s.ref, s.page, s.url])
/** One marker of a kind for one span of years: the same marker on both cards is kept once, with the kept card's note. */
const unite = <T>(a: T[], b: T[], key: (x: T) => string) => { const seen = new Set(a.map(key)); return [...a, ...b.filter((x) => !seen.has(key(x)))] }

/** A mention in a text names the person by id, wherever it sits in the document. */
const renamed = (content: string, dropId: string, keepId: string) => (content.includes(dropId) ? content.split(`"personId":"${dropId}"`).join(`"personId":"${keepId}"`) : content)

function movePeopleLinks(c: Changes, keepId: string, dropId: string) {
  const db = getDb()
  const pc = schema.parentChild
  for (const [col, other] of [['parentId', 'childId'], ['childId', 'parentId']] as const) {
    const mine = new Set(db.select().from(pc).where(eq(pc[col], keepId)).all().map((l) => l[other]))
    for (const l of db.select().from(pc).where(eq(pc[col], dropId)).all()) {
      if (mine.has(l[other])) c.remove('parentChild', l.id)
      else c.update('parentChild', l.id, { [col]: keepId })
    }
  }
  const u = schema.unions
  const pair = (x: { aId: string; bId: string }) => (x.aId === keepId ? x.bId : x.aId)
  const mine = new Map(db.select().from(u).where(or(eq(u.aId, keepId), eq(u.bId, keepId))).all().map((x) => [pair(x), x]))
  for (const x of db.select().from(u).where(or(eq(u.aId, dropId), eq(u.bId, dropId))).all()) {
    const partner = x.aId === dropId ? x.bId : x.aId
    const twin = mine.get(partner)
    if (!twin) {
      c.update('unions', x.id, x.aId === dropId ? { aId: keepId } : { bId: keepId })
      continue
    }
    // The same marriage twice becomes one, and what only the second one knew stays.
    const fill: Record<string, string> = {}
    for (const k of ['startDate', 'endDate', 'endKind', 'place'] as const) if (!twin[k] && x[k]) fill[k] = x[k]
    if (fill.place && x.placeId) fill.placeId = x.placeId
    c.remove('unions', x.id)
    if (Object.keys(fill).length) c.update('unions', twin.id, fill)
  }
  // Relationship lines follow the person too; one between the two cards has nobody left to join.
  moveTies(c, keepId, dropId)
}

function moveContent(c: Changes, keepId: string, dropId: string, keepName: string, dropName: string, chosenName: string) {
  const db = getDb()
  // Keep a chronicle's person references and explicit mentions attached to the surviving card.
  // Tracked updates make the entire change reversible with the merge.
  const { id, people: peopleColumn, title: titleColumn, body: bodyColumn, updatedAt } = schema.chronicle
  for (const row of db.select({ id, people: peopleColumn, title: titleColumn, body: bodyColumn, updatedAt }).from(schema.chronicle).all()) {
    let lines: { personId: string }[], titleValue: unknown, bodyValue: unknown
    try {
      const parsed: unknown = JSON.parse(row.people)
      titleValue = JSON.parse(row.title); bodyValue = JSON.parse(row.body)
      if (!Array.isArray(parsed) || parsed.some((line) => !line || typeof line !== 'object' || typeof line.personId !== 'string')) throw new Error('invalid people')
      lines = parsed
    } catch {
      // Leave an unrelated damaged entry untouched. If it may name the person, do not silently orphan it.
      if ([row.people, row.title, row.body].some((value) => value.includes(dropId) || value.includes('\\u'))) throw new OpError(409, 'A damaged chronicle entry may reference this person; repair it before merging')
      continue
    }
    const relabel = (value: unknown) => replaceDefaultMention(replaceDefaultMention(value, keepId, keepName, chosenName), dropId, dropName, chosenName)
    const transform = (value: unknown) => mapChronicleStrings(relabel(value), (text) => text.replaceAll(`person:${dropId})`, `person:${keepId})`))
    const people = JSON.stringify((transform(lines) as typeof lines).map((line) => line.personId === dropId ? { ...line, personId: keepId } : line))
    const text = (raw: string, value: unknown) => {
      const next = JSON.stringify(transform(value))
      return next === JSON.stringify(value) ? raw : next
    }
    const title = text(row.title, titleValue), body = text(row.body, bodyValue)
    if (people !== row.people || title !== row.title || body !== row.body) {
      c.update('chronicle', row.id, { people, title, body, updatedAt: Math.max(Date.now(), row.updatedAt + 1) })
    }
  }
  // Both had a main page: the kept person's stays the root, and the other's, with what is inside it, goes inside it.
  const keepRoot = rootOf(rowsOf(db, keepId))?.id
  for (const p of db.select({ id: schema.pages.id }).from(schema.pages).where(eq(schema.pages.personId, dropId)).all()) c.update('pages', p.id, { personId: keepId })
  settleRoot(c, db, keepId, keepRoot)
  for (const p of db.select({ id: schema.pages.id, content: schema.pages.content }).from(schema.pages).all()) {
    const next = renamed(p.content, dropId, keepId)
    if (next !== p.content) c.update('pages', p.id, { content: next })
  }
  const t = schema.mediaTags
  const onPhoto = new Map(db.select().from(t).where(eq(t.personId, keepId)).all().map((x) => [x.mediaId, x]))
  for (const x of db.select().from(t).where(eq(t.personId, dropId)).all()) {
    const twin = onPhoto.get(x.mediaId)
    if (!twin) { c.update('mediaTags', x.id, { personId: keepId }); continue }
    // Marked twice on one photo: the frame someone drew is what stays.
    if (twin.x === null && x.x !== null) c.update('mediaTags', twin.id, { x: x.x, y: x.y, w: x.w, h: x.h })
    c.remove('mediaTags', x.id)
  }
  const s = schema.storyPeople
  const told = new Set(db.select().from(s).where(eq(s.personId, keepId)).all().map((x) => `${x.storyId}:${x.role}`))
  for (const x of db.select().from(s).where(eq(s.personId, dropId)).all()) {
    if (told.has(`${x.storyId}:${x.role}`)) c.remove('storyPeople', x.id)
    else c.update('storyPeople', x.id, { personId: keepId })
  }
  // A living relative's phone and address are kept out of every export, so a merge is the only chance to carry them over.
  const kept = db.select({ id: schema.contacts.id }).from(schema.contacts).where(eq(schema.contacts.personId, keepId)).get()
  for (const x of db.select({ id: schema.contacts.id }).from(schema.contacts).where(eq(schema.contacts.personId, dropId)).all()) {
    if (kept) c.remove('contacts', x.id)
    else c.update('contacts', x.id, { personId: keepId })
  }
}

/** Accounts, invitations, story links, saved views and waiting drafts follow the person; an undo takes back each one nobody has changed since (pointers.ts). */
function movePointers(c: Changes, keepId: string, dropId: string) {
  const db = getDb()
  for (const [name, table] of [['user', schema.user], ['invites', schema.invites], ['storyRequests', schema.storyRequests]] as const) {
    for (const r of db.select({ id: table.id }).from(table).where(eq(table.personId, dropId)).all()) c.update(name, r.id, { personId: keepId })
  }
  for (const v of db.select().from(schema.views).all()) {
    const pins = JSON.parse(v.pins) as Record<string, number>
    const collapsed = JSON.parse(v.collapsed) as string[]
    if (v.focusId !== dropId && !(dropId in pins) && !collapsed.includes(dropId)) continue
    if (dropId in pins) { pins[keepId] ??= pins[dropId]; delete pins[dropId] }
    c.update('views', v.id, { focusId: v.focusId === dropId ? keepId : v.focusId, pins: JSON.stringify(pins), collapsed: JSON.stringify([...new Set(collapsed.map((id) => (id === dropId ? keepId : id)))]) })
  }
  // A draft waiting for review may name the card that is going away.
  for (const p of db.select({ id: schema.proposals.id, ops: schema.proposals.ops }).from(schema.proposals).where(eq(schema.proposals.status, 'pending')).all()) {
    if (p.ops.includes(dropId)) c.update('proposals', p.id, { ops: p.ops.split(dropId).join(keepId) })
  }
}

/** A person's say, always: no model and no token is offered this. */
export function mergePeople(actor: Actor, raw: unknown) {
  requireAccess(actor, 'person.merge')
  const { keepId, dropId, choose, seen } = input.parse(raw)
  settlePages()
  const summary = `${say('Merge')}: ${personName(getPersonRow(dropId) as never)} → ${personName(getPersonRow(keepId) as never)}`
  const { historyId } = mutateGroup(actor, summary, () => mutate(actor, { summary, personIds: [keepId, dropId] }, (c) => {
    // Read inside the write: what was shown for confirmation must still be true.
    const keep = getPersonRow(keepId), drop = getPersonRow(dropId)
    if (keep.updatedAt !== seen.keep || drop.updatedAt !== seen.drop) throw new OpError(409, tell('The card has just been changed. Look at the comparison again.'))
    const why = whyNot(keepId, dropId)
    if (why) throw new OpError(409, why)
    const chosen: Record<string, unknown> = {}
    for (const f of MERGE_FIELDS) {
      const pick = choose[f] ?? (blank(f, keep[f]) ? 'drop' : 'keep')
      chosen[f] = pick === 'drop' && !blank(f, drop[f]) ? drop[f] : keep[f]
    }
    // A chosen place keeps the record it was linked to on its own card, so a village of a common name stays itself.
    for (const [text, link] of [['birthPlace', 'birthPlaceId'], ['deathPlace', 'deathPlaceId']] as const) {
      const from = chosen[text] === drop[text] && chosen[text] !== keep[text] ? drop : keep
      chosen[link] = chosen[text] === from[text] ? from[link] ?? null : null
    }
    // Other names are not a choice between two: a card keeps every name it was ever known by.
    chosen.otherNames = [...new Set([keep.otherNames, drop.otherNames].filter(Boolean))].join(', ')
    const sources = unite(list<Source>(keep.sources), list<Source>(drop.sources), sameSource)
    const claims = mergeClaims(list<Claim>(keep.claims), list<Claim>(drop.claims), VERSIONED.map((field) => ({ field, keep: String(keep[field] ?? ''), drop: String(drop[field] ?? ''), chosen: String(chosen[field] ?? '') })), newId)
    const row: Record<string, unknown> = {
      ...chosen,
      birthYear: yearOf(String(chosen.birthDate ?? '')),
      deathYear: yearOf(String(chosen.deathDate ?? '')),
      living: isLiving({ living: keep.living && drop.living, deathDate: String(chosen.deathDate ?? '') || keep.deathDate || drop.deathDate }),
      // Either card's caution stays: a card hidden from readers, or known to have no children, does not become ordinary or unknown.
      keepPrivate: keep.keepPrivate || drop.keepPrivate,
      noChildren: keep.noChildren || drop.noChildren,
      neverMarried: keep.neverMarried || drop.neverMarried,
      certainty: cardCertainty({ ...keep, ...chosen, sources, claims } as never),
      avatarMediaId: keep.avatarMediaId ?? drop.avatarMediaId,
      avatarCrop: keep.avatarMediaId ? keep.avatarCrop : drop.avatarCrop,
      tags: JSON.stringify([...new Set([...list<string>(keep.tags), ...list<string>(drop.tags)])]),
      facts: JSON.stringify(unite(list<Fact>(keep.facts), list<Fact>(drop.facts), sameFact)),
      sources: JSON.stringify(sources),
      claims: JSON.stringify(claims),
      markers: JSON.stringify(uniteMarkers(list<Marker>(keep.markers), list<Marker>(drop.markers))),
      updatedAt: Math.max(Date.now(), keep.updatedAt + 1),
    }
    movePeopleLinks(c, keepId, dropId)
    moveContent(c, keepId, dropId, personName(keep), personName(drop), personName({ givenName: String(chosen.givenName ?? ''), surname: String(chosen.surname ?? '') }))
    c.update('persons', keepId, row)
    c.remove('persons', dropId)
    movePointers(c, keepId, dropId)
  }))
  return { keepId, historyId }
}

const pairKey = (a: string, b: string) => [a, b].sort().join('|')
const notSame = () => new Set(JSON.parse(getSetting(NOT_SAME) ?? '[]') as string[])

type Candidate = Pick<Row, 'id' | 'givenName' | 'surname' | 'maidenName' | 'patronymic' | 'sex' | 'birthYear' | 'deathYear'>
/** A card is compared with at most this many neighbours of one group: only a family of namesakes reaches it, and it keeps the search linear. */
const NEIGHBOURS = 200
/** How many comparisons are made between two turns given to everything else the server is doing. */
const BEAT = 2000

/**
 * The groups outside which no two cards can score enough: a surname shared and given names that begin alike, or the same
 * given name and birth year under any surname. Within a group only years near enough are compared, so the work grows with
 * the family, not with its square.
 */
function groups(people: Candidate[]) {
  const out = new Map<string, Candidate[]>()
  const add = (key: string, p: Candidate) => { const b = out.get(key); if (b) b.push(p); else out.set(key, [p]) }
  for (const p of people) {
    const given = foldText(p.givenName)
    for (const s of new Set([p.surname, p.maidenName].map(foldText).filter(Boolean))) {
      if (given) add(`s:${s}:${given.slice(0, 3)}`, p)
      // With no given name, only the surname and the year can speak for a card.
      if (p.birthYear) add(`y:${s}:${p.birthYear}`, p)
    }
    if (p.birthYear && given) add(`b:${given}:${p.birthYear}`, p)
  }
  return out
}

/** Pairs of one group worth comparing: those with near birth years, and those where a year is missing. */
function* pairs(key: string, group: Candidate[]): Generator<[Candidate, Candidate]> {
  if (key.startsWith('y:')) {
    const nameless = group.filter((p) => !foldText(p.givenName))
    for (const a of nameless) for (const b of group.slice(0, NEIGHBOURS)) if (a !== b) yield [a, b]
    return
  }
  const dated = group.filter((p) => p.birthYear).sort((a, b) => a.birthYear! - b.birthYear!)
  for (let i = 0; i < dated.length; i++) for (let j = i + 1; j < Math.min(dated.length, i + 1 + NEIGHBOURS) && dated[j].birthYear! - dated[i].birthYear! <= NEAR_YEARS; j++) yield [dated[i], dated[j]]
  const undated = group.filter((p) => !p.birthYear)
  for (let i = 0; i < undated.length; i++) {
    for (const b of undated.slice(i + 1, i + 1 + NEIGHBOURS)) yield [undated[i], b]
    for (const b of dated.slice(0, NEIGHBOURS)) yield [undated[i], b]
  }
}

/** Async, so a large archive does not stop the server from answering others while it is searched. */
export async function duplicateCandidates(actor: Actor) {
  requireAccess(actor, 'editors.read')
  const db = getDb()
  const t = schema.persons
  const people: Candidate[] = db.select({ id: t.id, givenName: t.givenName, surname: t.surname, maidenName: t.maidenName, patronymic: t.patronymic, sex: t.sex, birthYear: t.birthYear, deathYear: t.deathYear }).from(t).all()
  const skip = notSame()
  const links = db.select().from(schema.parentChild).all()
  const linked = new Set(links.map((l) => pairKey(l.parentId, l.childId)))
  for (const u of db.select().from(schema.unions).all()) linked.add(pairKey(u.aId, u.bId))
  const parentsOf = Map.groupBy(links, (l) => l.childId)
  type Found = { a: string; b: string; score: number; why: string[] }
  const found = new Map<string, Found>()
  const best = () => [...found].sort((x, y) => y[1].score - x[1].score)
  let compared = 0
  for (const [key, group] of groups(people)) {
    if (group.length < 2) continue
    for (const [a, b] of pairs(key, group)) {
      if (++compared % BEAT === 0) await new Promise((done) => setTimeout(done))
      const { score, why } = likeness(a, b)
      // A shared parent adds one point: nothing further off can reach the line.
      if (score < ENOUGH - 1) continue
      const pair = pairKey(a.id, b.id)
      if (a.id === b.id || found.has(pair) || linked.has(pair) || skip.has(pair)) continue
      const sharedParent = (parentsOf.get(a.id) ?? []).some((l) => (parentsOf.get(b.id) ?? []).some((m) => m.parentId === l.parentId))
      const total = score + (sharedParent ? 1 : 0)
      if (total >= ENOUGH) found.set(pair, { a: a.id, b: b.id, score: total, why })
      // A family of namesakes could list millions: only the best are kept.
      if (found.size > MAX_CANDIDATES * 50) { const kept = best().slice(0, MAX_CANDIDATES); found.clear(); for (const [k, v] of kept) found.set(k, v) }
    }
  }
  return best().slice(0, MAX_CANDIDATES).map(([, v]) => ({ ...v, why: v.why.map(say) }))
}

/** "These are two different people" is remembered, so the same pair is not offered again. */
export function dismissDuplicate(actor: Actor, a: string, b: string) {
  requireAccess(actor, 'person.merge')
  setSetting(NOT_SAME, JSON.stringify([...notSame(), pairKey(a, b)]))
}
