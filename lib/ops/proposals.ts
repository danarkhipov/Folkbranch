import { desc, eq, and } from 'drizzle-orm'
import { customAlphabet } from 'nanoid'
import { getDb, schema } from '../db'
import { type PlannedOp } from '../textformat'
import { personName } from '../types'
import { type Action, decide, isAgent } from '../access/policy'
import { type Actor, mutateGroup, newId, OpError, requireAccess, settlePages } from './core'
import * as media from './media'
import * as people from './people'
import { dateStyleNow, localDates, say, tell, withDateFormat } from './settings'
import { normaliseDates } from './dates-input'
import { linksToCheck } from './people'
import { type Ctx, type Def, isTemp, type Loose, nameOfReal } from './op-defs'
import { announceChange } from '../live'
import { OPS } from './registry'
import { cleanText } from './clean-text'
import { withPlaces } from './place-warnings'
export { cleanText } from './clean-text'

const tmpId = customAlphabet('abcdefghijklmnopqrstuvwxyz0123456789', 10)

const MAX_DRAFT_OPS = 5000

/** `seenAt`: the version of the page a new text is to replace, as it stood when the draft was made; none in drafts of earlier versions. */
export interface QueuedOp { op: string; args: any; tempId?: string; text: string; details?: string[]; seenAt?: number }

export interface Proposal {
  id: string
  authorName: string
  authorKind: string
  status: string
  error: string | null
  createdAt: number
  ops: { op: string; text: string; details?: string[]; audio?: boolean }[]
  /** The people the draft touches, by name and id; at most PEOPLE_SHOWN, then `morePeople` counts the rest. */
  people: { id: string; name: string }[]
  morePeople: number
  operations: { op: string; count: number }[]
}

const PEOPLE_SHOWN = 20

const TABLES = { persons: schema.persons, pages: schema.pages, media: schema.media, mediaTags: schema.mediaTags, history: schema.history }

/**
 * A call as it will be carried out. An agent is held to what its tools offer (`agentInput`) whichever way it comes in, so REST and
 * the tools take the same things. Dates arrive in the format the person writes them in and are stored in the one form; a doubtful
 * one is asked about, not guessed.
 */
function readCall(actor: Actor, d: Def, raw: unknown): Loose {
  const dated = normaliseDates(raw, dateStyleNow())
  return cleanText(d.input.parse(isAgent(actor) && d.agentInput ? d.agentInput.parse(dated) : dated) as Loose)
}

/**
 * The line of the table a call is: the operation's own, or the deletion it turns out to be as things stand (`takes`). The
 * assistant asks by it before a call; `dispatch` decides by the same when it runs. A call that cannot be read is refused there.
 */
export function accessOfCall(actor: Actor, name: string, raw: unknown): Action {
  const d = OPS[name]
  try { return d.takes?.(actor, readCall(actor, d, raw))?.as ?? d.access } catch { return d.access }
}

/** An operation in words, and what it would take away besides. */
function wordsOf(actor: Actor, d: Def, args: Loose, ctx: Ctx) {
  const said = d.describe(args, ctx), gone = d.takes?.(actor, args)?.what ?? []
  return { text: said.text, details: [...(said.details ?? []), ...(gone.length ? [`${tell('Delete')}: ${gone.slice(0, 10).join('; ')}${gone.length > 10 ? '; …' : ''}`] : [])].filter(Boolean) }
}

/** In words, what a call would do: shown to the person before they allow it. */
export function describeOp(actor: Actor, name: string, raw: unknown): string {
  const d = OPS[name]
  const parsed = d?.input.safeParse(raw)
  if (!parsed?.success) return ''
  const ctx = (queued: QueuedOp[] = []): Ctx => ({ name: (id) => nameInDraft(String(id), queued) })
  const line = (x: { text: string; details?: string[] }) => [x.text, ...(x.details ?? []).filter(Boolean)].join(', ')
  const args = parsed.data as any
  try {
    if (name === 'undo') return getDb().select({ summary: schema.history.summary }).from(schema.history).where(eq(schema.history.id, args.historyId)).get()?.summary ?? ''
    if (d.expand) {
      const ops = d.expand(actor, args)
      const lines = ops.slice(0, 8).map((o) => line(wordsOf(actor, OPS[o.op], o.args, { name: (id) => String((o.args as any)?.person?.givenName ?? nameInDraft(String(id), [])) })))
      return [`${tell('Operations')}: ${ops.length}`, ...lines, ...(ops.length > 8 ? ['…'] : [])].join('\n')
    }
    return line(wordsOf(actor, d, args, ctx()))
  } catch {
    return ''
  }
}

/** The single entrance for writes. */
export async function dispatch(actor: Actor, name: string, raw: unknown) {
  const d = OPS[name]
  if (!d) throw new OpError(404, 'unknown operation')
  const how = decide(actor, d.access)
  // What a reader tells or suggests is checked and queued where it comes in (suggest.ts), not here.
  if (how === 'deny' || (how === 'review' && !actor.tokenId)) throw new OpError(403, 'forbidden')
  const parsed = readCall(actor, d, raw)
  const refusal = d.refuse?.(actor, parsed)
  if (refusal) throw new OpError(403, refusal)
  if (d.settles) settlePages()

  if (d.expand) {
    const ops = d.expand(actor, parsed)
    if (how === 'review') return withPlaces(parsed, enqueue(actor, ops.map((o) => ({ ...o, args: OPS[o.op].input.parse(o.args) as PlannedOp['args'] }))))
    const { result, historyId, map } = applyOps(actor, ops, {}, d.summary?.(parsed) ?? say('Import and export_transfer'))
    return withPlaces(parsed, { ...result, ...readback(actor, ops, map), historyId })
  }
  // Ids a model got earlier may be temporary ones from a draft that has since been accepted.
  const known = withKnownIds(actor, parsed)
  const args = await (d.prepare ? d.prepare(actor, known) : known)
  // Looked at in the same breath as the write: nothing changes between the two.
  const taking = isAgent(actor) ? d.takes?.(actor, known as Loose) : undefined
  if (decide(actor, taking?.as ?? d.access) === 'review') return withPlaces(args, enqueue(actor, [{ op: name, args: args as PlannedOp['args'] }]))
  return withPlaces(args, d.apply(actor, args))
}

/** What now stands for each new person, read from the graph: the model checks its work against this for free. */
function readback(actor: Actor, ops: PlannedOp[], map: Record<string, string>) {
  const made = ops.flatMap((o) => (o.op === 'create_person' && o.tempId ? [map[o.tempId]] : []))
  if (!made.length) return {}
  const g = people.getGraph(actor)
  const name = (id: string) => { const p = g.persons.find((x) => x.id === id); return p ? personName(p) : id }
  const list = made.map((id) => ({
    name: name(id), id,
    parents: g.parentChild.filter((l) => l.childId === id).map((l) => name(l.parentId)),
    spouses: g.unions.filter((u) => u.aId === id || u.bId === id).map((u) => name(u.aId === id ? u.bId : u.aId)),
  }))
  const hasChild = (id: string) => g.parentChild.some((l) => l.parentId === id)
  return { people: list, check: { unlinked: list.filter((p) => !p.parents.length && !p.spouses.length && !hasChild(p.id)).map((p) => p.name) } }
}

function withKnownIds(actor: Actor, args: unknown) {
  // Every accepted draft of the token is read only for a call that names a temporary id.
  if (!actor.tokenId || !JSON.stringify(args)?.includes('tmp_')) return args
  const db = getDb()
  const rows = db.select({ idMap: schema.proposals.idMap }).from(schema.proposals).where(and(eq(schema.proposals.authorId, actor.tokenId), eq(schema.proposals.status, 'applied'))).all()
  return swapIds(args, Object.assign({}, ...rows.map((r) => JSON.parse(r.idMap))))
}

/** Temporary ids can sit anywhere, including inside a page mention, so the whole value is rewritten. */
function swapIds<T>(args: T, map: Record<string, string>): T {
  const json = JSON.stringify(args)
  if (!json?.includes('tmp_')) return args
  return JSON.parse(json.replace(/tmp_[a-z0-9]+/g, (m) => map[m] ?? m))
}

function draftOf(authorId: string) {
  const p = schema.proposals
  return getDb().select().from(p).where(and(eq(p.authorId, authorId), eq(p.status, 'pending'))).orderBy(desc(p.createdAt)).get()
}

const authorId = (actor: Actor) => actor.tokenId ?? actor.userId

/** How many lines are waiting from this author. */
/** How many of the waiting lines are voice recordings. */
export const pendingVoices = (actor: Actor) => (JSON.parse(draftOf(authorId(actor))?.ops ?? '[]') as QueuedOp[]).filter((o) => o.op === 'create_story' && o.args.audio).length

export const pendingOps = (actor: Actor) => (JSON.parse(draftOf(authorId(actor))?.ops ?? '[]') as unknown[]).length

export function enqueue(actor: Actor, ops: (PlannedOp & { details?: string[] })[]) {
  const db = getDb()
  return db.transaction(() => {
    const author = authorId(actor)
    let draft = draftOf(author)
    if (!draft) {
      const id = newId()
      db.insert(schema.proposals).values({ id, authorId: author, authorKind: actor.tokenId ? 'token' : 'person', authorName: actor.name, createdAt: Date.now() }).run()
      draft = draftOf(author)!
    }
    const queued: QueuedOp[] = JSON.parse(draft.ops)
    if (queued.length + ops.length > MAX_DRAFT_OPS) throw new OpError(413, 'draft is full, wait for review')
    const known = new Set(queued.map((q) => q.tempId))
    const temps: string[] = []
    // A text import plans with its own placeholder ids; they become this draft's temporary ids.
    const renames: Record<string, string> = {}
    for (const o of ops) {
      const d = OPS[o.op]
      const tempId = d.creates ? `tmp_${tmpId()}` : undefined
      if (tempId) {
        if (o.tempId) renames[o.tempId] = tempId
        known.add(tempId)
        temps.push(tempId)
      }
      const args = swapIds(o.args, renames)
      // The card as it was when the draft was made: accepting it later merges lists, and refuses a value someone
      // changed meanwhile instead of writing over it, just as two people editing at once are treated.
      if (o.op === 'update_person' && !args.seen && typeof args.id === 'string' && !args.id.startsWith('tmp_') && args.patch && typeof args.patch === 'object') {
        const row = people.getPersonRow(args.id) as unknown as Record<string, unknown>
        args.seen = Object.fromEntries(Object.keys(args.patch).filter((k) => k in row).map((k) => [k, row[k]]))
      }
      checkRefs(d, args, known)
      // Written in ISO: the line is read later, by someone else, in their own format.
      const said = withDateFormat('iso', () => (isAgent(actor) ? wordsOf(actor, d, args, { name: (id) => nameInDraft(String(id), queued) }) : d.describe(args, { name: (id) => nameInDraft(String(id), queued) })))
      queued.push({ op: o.op, args, tempId, ...(rewrites({ op: o.op, args }) ? { seenAt: pageVersion(String(args.id)) } : {}), text: said.text, details: [...(said.details ?? []), ...(o.details ?? [])] })
    }
    announceChange('proposals')
    db.update(schema.proposals).set({ ops: JSON.stringify(queued), error: null }).where(eq(schema.proposals.id, draft.id)).run()
    return { status: 'pending_review', proposalId: draft.id, ...(temps.length === 1 ? { tempId: temps[0], id: temps[0] } : temps.length ? { tempIds: temps } : {}), message: 'Waiting for a person to accept the draft. Temporary ids work in further calls.' }
  })
}

/** Whether it puts a new name or text over a page that is there already. */
const rewrites = (o: Pick<QueuedOp, 'op' | 'args'>) => o.op === 'update_page' && !isTemp(o.args.id) && (o.args.title !== undefined || o.args.content !== undefined)
const pageVersion = (id: string) => getDb().select({ at: schema.pages.updatedAt }).from(schema.pages).where(eq(schema.pages.id, id)).get()?.at

/**
 * A whole text that waited for a person was written over the page as it was then. What somebody has typed since is not in it, so
 * it is refused rather than put over that: looked at once for the draft, before its own changes of the same page.
 */
function assertPagesAsSeen(ops: QueuedOp[], madeAt: number) {
  for (const o of ops.filter(rewrites)) {
    const now = pageVersion(o.args.id)
    if (now !== undefined && (o.seenAt === undefined ? now > madeAt : now !== o.seenAt)) throw new OpError(409, 'the page changed since this copy was read')
  }
}

function checkRefs(d: Def, args: Record<string, unknown>, known: Set<string | undefined>) {
  for (const [key, table] of Object.entries(d.refs ?? {})) {
    const v = args[key]
    if (typeof v !== 'string' || !v || !table) continue
    if (v.startsWith('tmp_')) {
      if (!known.has(v)) throw new OpError(400, `${key}: unknown temporary id ${v}`)
      continue
    }
    const t = TABLES[table]
    if (!getDb().select({ id: t.id }).from(t).where(eq(t.id, v)).get()) throw new OpError(404, `${key}: ${v} not found`)
  }
}

function nameInDraft(id: string, queued: QueuedOp[]) {
  if (!id.startsWith('tmp_')) return nameOfReal(id)
  const q = queued.find((x) => x.tempId === id)
  if (!q) return id
  if (q.op === 'create_person') return [q.args.person.givenName, q.args.person.surname].filter(Boolean).join(' ')
  return q.args.title ?? q.args.row?.originalName ?? id
}

/** Runs operations in order as one undoable change; any failure rolls back all of them. */
function applyOps(actor: Actor, ops: { op: string; args: any; tempId?: string }[], start: Record<string, string>, summary: string, alsoWrite?: (map: Record<string, string>) => void) {
  const map = { ...start }
  const { result, historyId } = mutateGroup(actor, summary, () => {
    for (const o of ops) {
      const r = OPS[o.op].apply(actor, swapIds(o.args, map))
      if (o.tempId) {
        if (!r?.id) throw new OpError(500, `${o.op} returned no id`)
        map[o.tempId] = r.id
      }
    }
    // Written in the same transaction: the changes and the note that they were made are never found apart.
    alsoWrite?.(map)
    return { applied: ops.length, ids: map }
  }, linksToCheck)
  return { result, historyId, map }
}

/** Who a draft touches, so whoever accepts it sees the people before the changes: a new person's name, or a card's. */
function touched(queued: QueuedOp[]) {
  const ids = new Set<string>()
  const counts = new Map<string, number>()
  for (const q of queued) {
    counts.set(q.op, (counts.get(q.op) ?? 0) + 1)
    if (q.op === 'create_person' && q.tempId) ids.add(q.tempId)
    // The people an operation names by a reference, plus a child's other parent, which no reference declares.
    for (const [key, table] of [...Object.entries(OPS[q.op]?.refs ?? {}), ['otherParentId', 'persons']] as [string, string | undefined][]) {
      if (table !== 'persons') continue
      const v = q.args[key]
      for (const x of Array.isArray(v) ? v : [v]) if (typeof x === 'string' && x) ids.add(x)
    }
  }
  const all = [...ids]
  return {
    people: all.slice(0, PEOPLE_SHOWN).map((id) => ({ id, name: nameInDraft(id, queued) })),
    morePeople: Math.max(0, all.length - PEOPLE_SHOWN),
    operations: [...counts].map(([op, count]) => ({ op, count })),
  }
}

/** `forPeople`: the dates in the lines read as the reader's format writes them. An agent's own list keeps the stored form. */
const toPublic = (forPeople: boolean) => (r: typeof schema.proposals.$inferSelect): Proposal => {
  const queued = JSON.parse(r.ops) as QueuedOp[]
  const show = (s: string) => (forPeople ? localDates(s) : s)
  return {
    id: r.id, authorName: r.authorName, authorKind: r.authorKind, status: r.status, error: r.error, createdAt: r.createdAt,
    ops: queued.map(({ op, text, details, args }) => ({ op, text: show(text), details: details?.map(show), ...(op === 'create_story' && args.audio ? { audio: true } : {}) })),
    ...touched(queued),
  }
}

export function listProposals(actor: Actor): Proposal[] {
  requireAccess(actor, 'draft.review')
  const p = schema.proposals
  return getDb().select().from(p).where(eq(p.status, 'pending')).orderBy(desc(p.createdAt)).all().map(toPublic(true))
}

export function myProposals(actor: Actor): Proposal[] {
  if (!actor.tokenId && actor.role !== 'reader') throw new OpError(400, 'for tokens and readers')
  const p = schema.proposals
  return getDb().select().from(p).where(eq(p.authorId, authorId(actor))).orderBy(desc(p.createdAt)).limit(20).all().map(toPublic(false))
}

function pending(id: string) {
  const r = getDb().select().from(schema.proposals).where(eq(schema.proposals.id, id)).get()
  if (!r) throw new OpError(404, 'not found')
  if (r.status !== 'pending') throw new OpError(409, 'already resolved')
  return r
}

/** A voice waiting for review, so whoever accepts it has heard it. */
export function queuedAudio(actor: Actor, id: string, index: number) {
  requireAccess(actor, 'draft.review')
  const op = (JSON.parse(pending(id).ops) as QueuedOp[])[index]
  if (op?.op !== 'create_story' || !op.args.audio) throw new OpError(404, 'not found')
  return op.args.audio as { filename: string; mime: string }
}

export function acceptProposal(actor: Actor, id: string) {
  requireAccess(actor, 'draft.review')
  const db = getDb()
  const r = pending(id)
  const ops = JSON.parse(r.ops) as QueuedOp[]
  if (ops.some((o) => OPS[o.op]?.settles || o.op === 'update_page')) settlePages()
  // A reader's correction goes in like a model's edit: a changed value keeps its versions and sources.
  const author: Actor = { ...actor, accepted: true, name: `${r.authorName} → ${actor.name}`, ...(r.authorKind === 'token' ? { tokenId: r.authorId } : { assistant: true }) }
  try {
    assertPagesAsSeen(ops, r.createdAt)
    const { historyId } = applyOps(author, ops, {}, `${r.authorName}: ${ops.length} ${say('changes')}`, (map) => {
      db.update(schema.proposals).set({ status: 'applied', idMap: JSON.stringify(map), resolvedAt: Date.now(), resolvedBy: actor.name, error: null }).where(eq(schema.proposals.id, id)).run()
    })
    // Which entry of the history it was is known only now; without it the draft is still accepted.
    try { db.update(schema.proposals).set({ historyId }).where(eq(schema.proposals.id, id)).run() } catch (e) { console.error(e) }
    announceChange('proposals')
    return { applied: ops.length, historyId }
  } catch (e) {
    // Nothing was applied. The draft stays, with the reason, so a person can drop the bad line.
    const message = e instanceof Error ? e.message : String(e)
    db.update(schema.proposals).set({ error: message }).where(eq(schema.proposals.id, id)).run()
    announceChange('proposals')
    throw new OpError(409, message)
  }
}

export async function rejectProposal(actor: Actor, id: string) {
  requireAccess(actor, 'draft.review')
  const r = pending(id)
  await discardFiles(JSON.parse(r.ops))
  getDb().update(schema.proposals).set({ status: 'rejected', resolvedAt: Date.now(), resolvedBy: actor.name }).where(eq(schema.proposals.id, id)).run()
  announceChange('proposals')
}

export async function removeProposalOp(actor: Actor, id: string, index: number) {
  requireAccess(actor, 'draft.review')
  const r = pending(id)
  const ops = JSON.parse(r.ops) as QueuedOp[]
  if (!ops[index]) throw new OpError(404, 'not found')
  const [removed] = ops.splice(index, 1)
  await discardFiles([removed])
  getDb().update(schema.proposals).set(ops.length ? { ops: JSON.stringify(ops), error: null } : { ops: '[]', status: 'rejected', resolvedAt: Date.now(), resolvedBy: actor.name }).where(eq(schema.proposals.id, id)).run()
  announceChange('proposals')
}

async function discardFiles(ops: QueuedOp[]) {
  await Promise.all([
    ...ops.filter((o) => o.op === 'upload_photo').map((o) => media.discardUpload(o.args.row.id)),
    ...ops.filter((o) => o.op === 'create_story' && o.args.audio).map((o) => media.discardUpload(o.args.audio.id)),
  ])
}
