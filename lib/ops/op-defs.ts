import { and, desc, eq, gt, inArray, like } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, schema } from '../db'
import { markdownToBlocks } from '../markdown'
import { presumedLiving } from '../life'
import { samePerson } from '../same-person'
import { type PlannedOp } from '../textformat'
import type { Action } from '../access/policy'
import * as claims from '../claims'
import { FACTS_PER_CARD, lifeYears, personName, SOURCES_PER_CARD, yearOf, type ClaimField, type ParentKind, type Person } from '../types'
import { type Actor, isAgent, newId, OpError } from './core'
import { problemsOfNew, refusal, tooYoung, type NewLink } from '../relation-rules'
import { markerInput } from './genogram'
import * as people from './people'
import { assertSafeContent, getPage } from './pages'
import { tell } from './app-config'
export { tell }
import { assertAgentKeepsVisibility } from './privacy'
import type { Taken } from './takes-away'

export const certainty = z.enum(['documented', 'family', 'assumed'])

export const personInput = z.object({
  givenName: z.string().max(120), surname: z.string().max(120), maidenName: z.string().max(120), patronymic: z.string().max(120), otherNames: z.string().max(300).describe('Nicknames and other spellings'), sex: z.enum(['M', 'F', 'U']),
  birthDate: z.string().max(120).describe('Free text: "1890", "~1876", "1890-03-12"'), birthPlace: z.string().max(200),
  deathDate: z.string().max(120), deathPlace: z.string().max(200),
  birthPlaceId: z.string().max(40).nullable(), deathPlaceId: z.string().max(40).nullable(), living: z.boolean(), keepPrivate: z.boolean(), noChildren: z.boolean(), neverMarried: z.boolean(), certainty,
  tags: z.array(z.string().min(1).max(40)).max(30).describe('Groups or labels, e.g. "The Walkers", "Front line"'),
  facts: z.array(z.object({
    id: z.string().max(40).optional(),
    kind: z.string().max(80).describe('What happened: "Occupation", "Move", "Service"'),
    date: z.string().max(60), place: z.string().max(120), placeId: z.string().max(40).nullable().optional(), note: z.string().max(800), source: z.string().max(300).optional(),
    fields: z.record(z.string().max(40), z.string().max(200)).optional(),
    people: z.array(z.object({ personId: z.string().max(40).nullable(), name: z.string().max(120), role: z.string().max(60) })).max(20).optional(),
  })).max(FACTS_PER_CARD),
  sources: z.array(z.object({
    title: z.string().max(200).describe('Archive, book or who told it'), ref: z.string().max(120).describe('Fond, inventory, file'),
    page: z.string().max(40), url: z.string().max(500), id: z.string().max(40).optional(),
    reliability: z.enum(['original', 'copy', 'transcript', 'witness', 'hearsay', 'guess']).optional().describe('What kind of evidence the source is'),
    record: z.string().max(80).optional(),
    date: z.string().max(60).optional(),
    transcription: z.string().max(4000).optional(),
    repositoryId: z.string().max(40).optional(),
  })).max(SOURCES_PER_CARD),
  claims: z.array(z.object({
    id: z.string().max(40), field: z.enum(['birthDate', 'birthPlace', 'deathDate', 'deathPlace', 'givenName', 'patronymic', 'surname', 'maidenName']), value: z.string().max(120),
    sourceId: z.string().max(40).nullable(), status: z.enum(['accepted', 'possible', 'rejected']), reason: z.string().max(200), at: z.number(),
  })).max(200).describe('Versions of a value; the person field holds the accepted one'),
  markers: z.array(markerInput).max(60).describe('Genogram markers; replaces the list'),
}).partial()

export const claimField = z.enum(['birthDate', 'birthPlace', 'deathDate', 'deathPlace', 'givenName', 'patronymic', 'surname', 'maidenName'])

const factShape = personInput.shape.facts.unwrap().element.shape
export const factDetails = {
  fields: factShape.fields.describe('Extra fields by stored key, e.g. Часть and Звание for Воинская служба'),
  people: factShape.people.describe('Participants with role and name. Use a card id from search_people or null for a name only.'),
}

export const sourceInput = z.object({
  title: z.string().min(1).max(200).describe('Archive, book or who told it'), ref: z.string().max(120).optional().describe('Fond, inventory, file'),
  page: z.string().max(40).optional(), url: z.string().max(500).optional(),
  reliability: z.enum(['original', 'copy', 'transcript', 'witness', 'hearsay', 'guess']).default('copy'),
  ...personInput.shape.sources.unwrap().element.pick({ record: true, date: true, transcription: true }).shape,
  repositoryId: z.string().max(40).optional().describe('The archive this source is kept in: an id from list_archives'),
})

export const relationType = z.enum(['father', 'mother', 'son', 'daughter', 'spouse'])

/** What an agent sends: versions and sources change through add_version, so a model cannot rewrite them whole. */
// Who may see a card and what is known to be absent are a person's calls, not an agent's.
// Links to place records are not offered either: a model names the right one by writing what it belongs to
// ("Ivanovka, Tver Governorate"), the server links it, and the tools stay small.
const notForAgents = { claims: true, sources: true, keepPrivate: true, noChildren: true, neverMarried: true, birthPlaceId: true, deathPlaceId: true, markers: true } as const
const agentFacts = personInput.shape.facts.unwrap().element.omit({ placeId: true }).array().max(FACTS_PER_CARD).optional()
export const agentCreate = personInput.omit(notForAgents).extend({ facts: agentFacts }).strict()

export const agentPatch = personInput.omit(notForAgents).extend({ facts: agentFacts.describe('Replaces the whole list: one left out is deleted. To add one, use add_fact.') }).strict()

export const relationInput = z.object({ type: relationType.describe('New person is to `to`'), to: z.string(), otherParentId: z.string().nullish(), unionKind: z.enum(['marriage', 'civil']).optional().describe('For a spouse'), startDate: z.string().max(60).optional().describe('Spouse: union began'), endDate: z.string().max(60).optional().describe('Spouse: union ended'), endKind: z.enum(['divorced', 'separated', 'widowed']).optional() })
export const createPersonInput = z.object({ person: personInput, relation: relationInput.optional(), notDuplicate: z.boolean().optional() })
export const updatePersonInput = z.object({ id: z.string(), patch: personInput, seen: z.record(z.string(), z.unknown()).optional() })

export const box = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0).max(1), h: z.number().min(0).max(1) })

export const blocks = z.array(z.record(z.string(), z.unknown())).describe('BlockNote blocks: type paragraph, heading (props.level 1–3), bulletListItem, numberedListItem, checkListItem, toggleListItem (children), quote, codeBlock (props.language), divider, image, table or pageLink (props.pageId). Read get_page raw before editing to preserve structure.')

export const markdown = z.string().describe('Page text in Markdown. Mention a person as [@Name](person:ID), a photo as ![caption](/api/v1/media/ID/file?size=medium). End a paragraph with [not verified](unverified:) to mark it unverified, or cite a source of the person as [label](source:SOURCE_ID).')
export const createPageInput = z.object({ personId: z.string(), title: z.string().optional(), parentPageId: z.string().nullish(), icon: z.string().optional(), markdown: markdown.optional(), content: blocks.optional() })
export const updatePageInput = z.object({ id: z.string(), title: z.string().optional(), icon: z.string().optional(), markdown: markdown.optional(), content: blocks.optional(), baseUpdatedAt: z.number().optional() })
export const movePageInput = z.object({ id: z.string(), parentPageId: z.string().nullable().optional(), position: z.number().optional() })

/** Input that has passed its schema, as an operation's functions take it. */
export type Loose = Record<string, any>

type Table = 'persons' | 'pages' | 'media' | 'mediaTags' | 'history'

export interface Ctx { name: (id: unknown) => string }

export interface Def<S extends z.ZodType = z.ZodType> {
  /** The line of lib/access/policy.ts this operation is: who may do it, and whether it waits for a person first. */
  access: Action
  description: string
  input: S
  /** What this call would take away as things stand, when an edit can: it then counts as that deletion (lib/ops/takes-away.ts). */
  takes?: (actor: Actor, args: Loose) => Taken | undefined
  /** Top-level ids to check when queuing, so a model hears about a bad id right away. */
  refs?: Partial<Record<string, Table>>
  /** Turns the validated input into what apply needs; runs before queuing. */
  prepare?: (actor: Actor, args: any) => unknown | Promise<unknown>
  apply: (actor: Actor, args: any) => any
  describe: (args: any, ctx: Ctx) => { text: string; details?: string[] }
  /**
   * It reads, copies, compares, deletes or takes back pages as they are stored, or the history they are in: what is being typed
   * into open pages is written first (settlePages). A new text of a page needs none: it is merged with the typing.
   */
  settles?: boolean
  /** The result's id can be referred to by a temporary id until the draft is accepted. */
  creates?: boolean
  /** Why this call is not for whoever makes it, or undefined: said before anyone is asked to allow it. */
  refuse?: (actor: Actor, args: Record<string, unknown>) => string | undefined
  /** Replaces the operation by several smaller ones. */
  expand?: (actor: Actor, args: any) => PlannedOp[]
  /** What agents see instead of `input`, when people may send more than a model should. */
  agentInput?: z.ZodObject
  /** The history entry for an expanded operation. */
  summary?: (args: any) => string
}

export const def = <S extends z.ZodType>(d: Def<S>) => d as Def

export function personFor(actor: Actor, id: string) {
  const p = people.findPerson(actor, id)
  if (!p || p.hidden) throw new OpError(404, `person ${id} not found`)
  return p
}

export { isAgent }

export const isTemp = (id: unknown) => typeof id === 'string' && id.startsWith('tmp_')

export const assertDates = people.assertDates

const WRONG_SEX: Record<string, string> = {
  father: '{name} has the wrong sex to be a father. Check who is who, or correct their sex first.',
  mother: '{name} has the wrong sex to be a mother. Check who is who, or correct their sex first.',
  son: '{name} has the wrong sex to be a son. Check who is who, or correct their sex first.',
  daughter: '{name} has the wrong sex to be a daughter. Check who is who, or correct their sex first.',
}

/** People or models would get a chart that lies; better a refusal the model can explain. */
export function assertLink(a: Actor, type: string, to: string, other: { id?: string; sex?: string; birthDate?: string; name: string }, kind = 'birth') {
  if (type === 'spouse') return
  personFor(a, to)
  const parentIsOther = type === 'father' || type === 'mother'
  const wantsMale = type === 'father' || type === 'son'
  if (other.sex && other.sex !== 'U' && (other.sex === 'M') !== wantsMale) throw new OpError(400, WRONG_SEX[type] ?? WRONG_SEX.father, { name: other.name })
  // The new person has no card yet, or is named here as they would be linked.
  const otherId = other.id ?? NEW
  const g = people.getGraph(a)
  const problem = problemsOfNew(
    { ...g, persons: [...g.persons.filter((p) => p.id !== otherId), { id: otherId, sex: other.sex as Person['sex'], birthYear: yearOf(other.birthDate ?? '') }] },
    [{ type: 'parent', parentId: parentIsOther ? otherId : to, childId: parentIsOther ? to : otherId, kind: kind as ParentKind }],
  )[0]
  if (problem) throw new OpError(400, refusal(problem, nameIn(g, { [otherId]: other.name })))
}

/** The id of a person not yet added, while their link is judged. */
const NEW = 'tmp_new_person'
const nameIn = (g: ReturnType<typeof people.getGraph>, extra: Record<string, string> = {}) => (id: string) => {
  const p = g.persons.find((x) => x.id === id)
  return extra[id] ?? (p && !p.hidden ? personName(p) : 'someone')
}

/** An import runs its links without the checks of a single add_relation, so the same ones run on the whole plan first. */
export function assertPlanSound(a: Actor, ops: PlannedOp[]) {
  const g = people.getGraph(a)
  const persons = new Map(g.persons.map((p) => [p.id, { id: p.id, sex: p.sex, birthYear: p.birthYear, name: personName(p) }]))
  for (const o of ops) {
    const p = (o.args as any).person
    if (o.op === 'create_person' && o.tempId) {
      assertDates(p.birthDate, p.deathDate)
      persons.set(o.tempId, { id: o.tempId, sex: p.sex ?? 'U', birthYear: yearOf(p.birthDate ?? ''), name: [p.givenName, p.surname].filter(Boolean).join(' ') })
    }
  }
  const links: NewLink[] = ops.flatMap((o): NewLink[] => {
    const x = o.args as any
    if (o.op !== 'add_relation') return []
    return x.type === 'son' ? [{ type: 'parent', parentId: x.to, childId: x.other, kind: x.kind ?? 'birth' }] : x.type === 'spouse' ? [{ type: 'union', aId: x.to, bId: x.other }] : []
  })
  const name = (id: string) => persons.get(id)?.name ?? 'someone'
  // Two parents of one sex are left to the text: a file may well say so.
  const [problem] = problemsOfNew({ ...g, persons: [...persons.values()] }, links).filter((p) => p.code !== 'second-parent')
  if (!problem) return
  if (problem.code === 'young-parent') throw new OpError(400, '{parent} ({a}) is too young to be the parent of {child} ({b}). In this format an indented line is a child; a spouse goes on a line A + B. Otherwise check the text, and ask if unsure.', { parent: name(problem.parentId), a: problem.parentBorn, child: name(problem.childId), b: problem.childBorn })
  if (problem.code === 'third-parent') throw new OpError(400, '{child} would have more than two parents', { child: name(problem.childId) })
  throw new OpError(400, refusal(problem, name))
}

export function assertSpouses(a: Actor, one: string, two: string) {
  const g = people.getGraph(a)
  const problem = problemsOfNew(g, [{ type: 'union', aId: one, bId: two }])[0]
  if (problem) throw new OpError(400, refusal(problem, nameIn(g)))
}

export function checkNewPerson(a: Actor, x: { person: Loose; relation?: { type: string; to: string; otherParentId?: string | null }; notDuplicate?: boolean }) {
  if (!isAgent(a)) return x
  const p = x.person
  // Versions and removals refer to a source by id, so every source has one from the start.
  if (p.sources) p.sources = p.sources.map((s: { id?: string }) => ({ ...s, id: s.id ?? newId() }))
  if (!p.givenName?.trim() && !p.surname?.trim()) throw new OpError(400, 'a person needs a given name or a surname: {"person":{"givenName":"John","surname":"Walker","birthDate":"1900"},"relation":{"type":"father","to":"<id>"}}')
  assertDates(p.birthDate, p.deathDate)
  // A new card is shown as living unless it records a death or is a century old; an agent cannot say otherwise,
  // or a living relative's name, year and place would be on show to readers (the same rule as for a change).
  if (p.living === false) {
    if (presumedLiving(yearOf(p.birthDate ?? ''), { date: p.deathDate, year: p.deathYear })) throw new OpError(403, 'an agent cannot choose who is shown as living; leave `living` out, and a card with no death and a birth within 110 years is shown as living until a person says otherwise')
  }
  const name = [p.givenName, p.surname].filter(Boolean).join(' ')
  const r = x.relation
  if (r && !isTemp(r.to)) {
    assertLink(a, r.type, r.to, { sex: p.sex ?? (r.type === 'father' || r.type === 'son' ? 'M' : r.type === 'spouse' ? undefined : 'F'), birthDate: p.birthDate, name })
    if (r.otherParentId && !isTemp(r.otherParentId)) personFor(a, r.otherParentId)
  }
  if (x.notDuplicate) return x
  const adding = { ...p, givenName: p.givenName ?? '', birthYear: yearOf(p.birthDate ?? '') }
  const twins = people.getGraph(a).persons.filter((o) => !o.hidden && samePerson(o, adding))
  if (twins.length) throw new OpError(409, `Not added: this may be someone already in the archive: ${twins.map((o) => `${personFull(o)} (id ${o.id}${o.birthPlace ? `, ${o.birthPlace}` : ''})`).join('; ')}. Ask the person whether it is one of them. Only if they say it is someone new, call again with notDuplicate true.`)
  return x
}

/** Someone edited this person after the assistant read them. It reads again, then decides; it never writes over that blind. */
export function assertUnchanged(a: Actor, id: string) {
  if (!a.since || isTemp(id)) return
  const h = schema.history
  const newer = getDb().select({ actorName: h.actorName, userId: h.userId }).from(h).where(and(gt(h.at, a.since), like(h.personIds, `%"${id}"%`))).orderBy(desc(h.at)).all()
    .find((e) => !(e.userId === a.userId && e.actorName.includes('→')))
  if (!newer) return
  a.since = Date.now()
  throw new OpError(409, `${newer.actorName} has just changed this person. Read them again, then decide whether your change still applies.`)
}

/** A new birth year must leave every birth parent old enough, and every birth child young enough. */
export function assertAgeToRelatives(a: Actor, id: string, name: string, birthDate: string | undefined) {
  const year = birthDate === undefined ? null : yearOf(birthDate)
  if (!year) return
  const g = people.getGraph(a)
  const [problem] = tooYoung(g, id, year)
  if (!problem) return
  const who = (x: string, role: string) => { const p = g.persons.find((q) => q.id === x); return x === id ? name : p && !p.hidden ? personName(p) : role }
  throw new OpError(400, '{parent} ({a}) would be too young to be the parent of {child} ({b}). Check the year, or the link with remove_relation.', { parent: who(problem.parentId, 'the parent'), a: problem.parentBorn, child: who(problem.childId, 'the child'), b: problem.childBorn })
}

export function checkPatch(a: Actor, id: string, patch: Loose) {
  if (!isAgent(a) || isTemp(id)) return
  assertUnchanged(a, id)
  if (!Object.keys(patch).length) throw new OpError(400, 'nothing to change: the patch is empty')
  const cur = personFor(a, id)
  const given = patch.givenName ?? cur.givenName, surname = patch.surname ?? cur.surname
  if (!given?.trim() && !surname?.trim()) throw new OpError(400, 'a person needs a given name or a surname')
  assertDates(patch.birthDate ?? cur.birthDate, patch.deathDate ?? cur.deathDate, [patch.birthDate, patch.deathDate])
  assertAgeToRelatives(a, id, personName(cur), patch.birthDate)
  assertAgentKeepsVisibility(a, cur, patch)
  if (patch.living === true && (patch.deathDate ?? cur.deathDate)) throw new OpError(400, 'someone with a death date cannot be marked living')
}

/** A value with versions changes through them, so the card and its versions never disagree. */
export function withVersions(p: Person, patch: Loose) {
  let out = { ...patch }
  let cur = p
  for (const field of [...claims.CLAIM_FIELDS, ...claims.NAME_FIELDS]) {
    if (patch[field] === undefined || !cur.claims.some((c) => c.field === field)) continue
    // What a document says must not vanish because a model retyped the field: its source keeps a version of its own.
    const accepted = cur.claims.find((c) => c.field === field && c.status === 'accepted')
    if (accepted?.sourceId && accepted.value !== patch[field]) cur = { ...cur, claims: [...cur.claims, { ...accepted, id: newId(), status: 'possible' as const, at: Date.now() }] }
    const change = claims.editValue(cur, field, patch[field])
    out = { ...out, ...change }
    cur = { ...cur, ...change } as Person
  }
  return out
}

export function assertVersion(p: Person, field: ClaimField, id: string) {
  if (!claims.versions(p, field).some((c) => c.id === id)) throw new OpError(404, `version ${id} not found for ${field}`)
}

/** A mention names a person who is in the archive and a citation a source that is on some card: a link to nothing is refused in words. Ids a draft has yet to create (tmp_) are checked when it is applied. */
function pageLinks(content: unknown) {
  const people = new Set<string>(), sources = new Set<string>()
  const walk = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(walk)
    if (!n || typeof n !== 'object') return
    const o = n as { type?: unknown; props?: { personId?: unknown; sourceId?: unknown } }
    const { personId, sourceId } = o.props ?? {}
    if (o.type === 'mention' && typeof personId === 'string' && personId && !personId.startsWith('tmp_')) people.add(personId)
    if (o.type === 'citation' && typeof sourceId === 'string' && sourceId && !sourceId.startsWith('tmp_')) sources.add(sourceId)
    Object.values(o).forEach(walk)
  }
  walk(content)
  return { people, sources }
}

function assertLinksExist(actor: Actor, content: unknown, pageId?: string) {
  const { people, sources } = pageLinks(content)
  // A deleted source or person must not lock a page. Only grandfather references on this very page.
  let previous: ReturnType<typeof pageLinks> | undefined
  const existing = () => previous ??= pageLinks(pageId && !isTemp(pageId) ? JSON.parse(getPage(actor, pageId).content) : [])
  if (people.size) {
    const known = new Set(getDb().select({ id: schema.persons.id }).from(schema.persons).where(inArray(schema.persons.id, [...people])).all().map((r) => r.id))
    const missing = [...people].find((id) => !known.has(id) && !existing().people.has(id))
    if (missing) throw new OpError(404, `person ${missing} not found: mention only people in the archive, as [@Name](person:ID) with an id from search_people`)
  }
  if (sources.size) {
    const known = new Set(getDb().select({ sources: schema.persons.sources }).from(schema.persons).all().flatMap((r) => (JSON.parse(r.sources ?? '[]') as { id?: string }[]).map((x) => x.id)))
    const missing = [...sources].find((id) => !known.has(id) && !existing().sources.has(id))
    if (missing) throw new OpError(404, `source ${missing} not found: cite a source of the person as [label](source:ID) with an id from get_person (sources), or add it with add_source first`)
  }
}

export function pageContent(actor: Actor, args: { id?: string; markdown?: string; content?: unknown[] }) {
  const { markdown: md, ...rest } = args
  const content = md !== undefined ? markdownToBlocks(md) : args.content
  if (content !== undefined) { assertSafeContent(actor, content); assertLinksExist(actor, content, args.id) }
  return { ...rest, ...(content !== undefined ? { content } : {}) }
}

export const REL: Record<string, string> = { father: 'father', mother: 'mother', son: 'son', daughter: 'daughter', spouse: 'spouse' }

const personFull = (p: { givenName: string; patronymic: string; surname: string; birthDate: string; deathDate: string }) => {
  const name = [p.givenName, p.patronymic, p.surname].filter(Boolean).join(' ')
  const years = lifeYears(p as Person)
  return years ? `${name} (${years})` : name
}

/** With patronymic and years: on a confirmation card two namesakes must look different. */
export function nameOfReal(id: string) {
  const p = getDb().select().from(schema.persons).where(eq(schema.persons.id, id)).get()
  return p ? personFull(p) || tell('Untitled') : id
}

export function pageName(id: string, c: Ctx) {
  if (id.startsWith('tmp_')) return c.name(id)
  return getDb().select({ title: schema.pages.title }).from(schema.pages).where(eq(schema.pages.id, id)).get()?.title || tell('Untitled')
}
