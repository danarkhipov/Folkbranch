import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { normalizeIcon } from '../icons'
import { announceChange } from '../live'
import { remapPageLinks } from '../page-links'
import type { Page, PageMeta } from '../types'
import { personName } from '../types'
import { rootOf } from '../page-root'
import { GUARDED_WEIGHT, pageWeight } from '../page-text'
import { unsafeAddress } from '../safe-link'
import { wholeChanges } from './history-rows'
import { rowsOf } from './page-root'
import { type Actor, Changes, isAgent, mutate, newId, OpError, requireAccess, seesOnlyPublic, settlePages } from './core'
import { getPersonRow, hiddenFor, hiddenPeople } from './people'
import { say, tell } from './app-config'


function assertPersonVisible(actor: Actor, personId: string) {
  if (hiddenFor(actor, getPersonRow(personId))) throw new OpError(404, 'not found')
}

export function listPages(actor: Actor, personId: string): PageMeta[] {
  assertPersonVisible(actor, personId)
  const p = schema.pages
  return getDb().select({ id: p.id, personId: p.personId, parentPageId: p.parentPageId, title: p.title, icon: p.icon, position: p.position, updatedAt: p.updatedAt })
    .from(p).where(eq(p.personId, personId)).orderBy(asc(p.position)).all().map((r) => ({ ...r, icon: normalizeIcon(r.icon) }))
}

function row(id: string) {
  const r = getDb().select().from(schema.pages).where(eq(schema.pages.id, id)).get()
  if (!r) throw new OpError(404, 'not found')
  return r
}

// Cursor and text updates need the same access check, without fetching the page body.
export function assertPageVisible(actor: Actor, id: string) {
  const page = getDb().select({ personId: schema.pages.personId }).from(schema.pages).where(eq(schema.pages.id, id)).get()
  if (!page) throw new OpError(404, 'not found')
  assertPersonVisible(actor, page.personId)
}

/** Only for the pictures already in the text: their ids are known to whoever reads it. */
function pictureSizes(content: string): Page['pictures'] {
  const ids = [...new Set([...content.matchAll(/\/media\/([A-Za-z0-9_-]+)\/file/g)].map((m) => m[1]))]
  if (!ids.length) return {}
  const m = schema.media
  return Object.fromEntries(getDb().select({ id: m.id, width: m.width, height: m.height }).from(m).where(inArray(m.id, ids)).all().filter((r) => r.width && r.height).map((r) => [r.id, [r.width, r.height]]))
}

/**
 * A page for a program that is about to work on it: with what is being typed there now. For a person's window it is not asked:
 * the editor has the words already, and every such writing has all windows read the page again, which would ask for the next one.
 */
export function readPage(actor: Actor, id: string): Page {
  if (isAgent(actor)) { assertPageVisible(actor, id); settlePages(id) }
  return getPage(actor, id)
}

export function getPage(actor: Actor, id: string): Page {
  const page = row(id)
  assertPersonVisible(actor, page.personId)
  // An icon an older version stored (an emoji) is read as the Lucide icon it stands for; the row is rewritten only when the page is saved.
  const read = { ...page, icon: normalizeIcon(page.icon), pictures: pictureSizes(page.content) }
  return seesOnlyPublic(actor) ? { ...read, content: scrubMentions(hiddenPeople(actor), page.content) } : read
}

/** A mention stores the person's name; whoever may not see a relative must not learn it. */

function scrubMentions(hidden: Set<string>, content: string) {
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk)
    if (node && typeof node === 'object') {
      const o = node as Record<string, any>
      if (o.type === 'mention' && hidden.has(o.props?.personId)) return { ...o, props: { ...o.props, personId: '', label: tell('Hidden_neuter') } }
      return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, walk(v)]))
    }
    return node
  }
  return JSON.stringify(walk(JSON.parse(content)))
}

/** Every page this actor may read, for searching across them. */
export function* iterateReadablePages(actor: Actor): Generator<Page> {
  const hidden = hiddenPeople(actor)
  const rows = getDb().$client.prepare(`
    select id, person_id as personId, parent_page_id as parentPageId, title, icon, position, content, updated_at as updatedAt
    from pages
  `).iterate() as Iterable<Page>
  for (const p of rows) {
    if (hidden.has(p.personId)) continue
    yield { ...p, icon: normalizeIcon(p.icon), content: seesOnlyPublic(actor) ? scrubMentions(hidden, p.content) : p.content }
  }
}

export function readablePages(actor: Actor): Page[] {
  return [...iterateReadablePages(actor)]
}

export function insertPage(c: Changes, input: { personId: string; title: string; content?: unknown; icon?: string; parentPageId?: string | null; position?: number }) {
  if (input.parentPageId) assertSamePerson(input.parentPageId, input.personId)
  const id = newId()
  c.insert('pages', {
    id,
    personId: input.personId,
    parentPageId: input.parentPageId ?? null,
    title: input.title,
    icon: normalizeIcon(input.icon),
    position: input.position ?? Date.now(),
    content: JSON.stringify(input.content ?? []),
    updatedAt: Date.now(),
  })
  return id
}

/**
 * What the text of a page may point at, asked by every way a page is written: REST, the tools, a draft, shared editing. A
 * token may only embed our own photos: an outside image would report every viewer to a stranger.
 */
export function assertSafeContent(actor: Actor, content: unknown) {
  const bad = unsafeAddress(content)
  if (bad) throw new OpError(400, bad.kind === 'link' ? 'link not allowed: {url}' : 'url not allowed: {url}', { url: bad.value.slice(0, 200) })
  if (actor.tokenId && embeds(content).some((url) => !url.startsWith('/api/v1/media/'))) throw new OpError(400, 'files in a page must be uploaded with upload_photo first')
}

function embeds(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(embeds)
  if (!node || typeof node !== 'object') return []
  const url = (node as { props?: { url?: unknown } }).props?.url
  return [...(typeof url === 'string' && url ? [url] : []), ...Object.values(node).flatMap(embeds)]
}

/** The largest document a page can hold, as stored text. */
export const MAX_PAGE_BYTES = 8 * 1024 * 1024
const MAX_TITLE = 1000

/**
 * The shape and the size of what a request writes, the same for a new page and a changed one: the text as it is stored, when
 * one is given. A page already longer than this stays as it is and is read as before.
 */
function checkedText(actor: Actor, title: unknown, content: unknown): string | undefined {
  if (title !== undefined && (typeof title !== 'string' || title.length > MAX_TITLE)) throw new OpError(422, 'the title is not valid text')
  if (content === undefined) return undefined
  if (!Array.isArray(content) || !content.every((b) => b && typeof b === 'object' && !Array.isArray(b))) throw new OpError(422, 'the text of a page is a list of blocks')
  const stored = JSON.stringify(content)
  if (new TextEncoder().encode(stored).byteLength > MAX_PAGE_BYTES) throw new OpError(413, 'the page is too large to save')
  assertSafeContent(actor, content)
  return stored
}

export function createPage(actor: Actor, input: { personId: string; title?: string; parentPageId?: string | null; icon?: string; content?: unknown[] }) {
  requireAccess(actor, 'page.edit')
  const title = input.title ?? ''
  checkedText(actor, title, input.content)
  const person = getPersonRow(input.personId)
  return mutate(actor, { summary: `${personName(person)}: ${say('New page')}`, personIds: [input.personId] }, (c) => row(insertPage(c, { ...input, title })))
}

const onlyAnEmptyLine = (content: unknown) => {
  const [first, ...more] = content as { type?: string; content?: unknown[]; children?: unknown[] }[]
  return !more.length && first?.type === 'paragraph' && !first.content?.length && !first.children?.length
}

/**
 * One change to a page, atomic: the check of the version, the check that the text is not emptied by mistake and the write happen in
 * one transaction, and a request that is malformed, too large or stale is refused before the stored row is touched. A request that
 * asks for what the page already is changes nothing (no new version, no history entry), so asking twice, as a retry after a lost
 * answer does, is the same as asking once.
 */
export function updatePage(actor: Actor, id: string, input: { title?: string; icon?: string; content?: unknown; parentPageId?: string | null; position?: number; baseUpdatedAt?: number; intentional?: boolean; separate?: boolean }) {
  requireAccess(actor, 'page.edit')
  const { baseUpdatedAt, intentional, separate, ...patch } = input
  // The shape and the size first: nothing below runs on a request that is not a page's text.
  const content = checkedText(actor, patch.title, patch.content)
  const first = row(id)
  const person = getPersonRow(first.personId)
  let updatedAt = first.updatedAt
  mutate(actor, {
    summary: `${personName(person)}: «${patch.title ?? first.title ?? say('Untitled')}»`,
    personIds: [first.personId],
    // Edits of the text merge into one entry per burst. `separate` (the overwrite after a conflict) is a step of its own, so the text it replaces stays one undo away.
    key: separate ? undefined : `page:${id}`,
    silentWhenUnchanged: true,
  }, (c) => {
    const page = row(id)
    const same = (patch.title === undefined || patch.title === page.title)
      // The empty paragraph an editor puts into a blank page is no text: the page stays as it was made.
      && (content === undefined || content === page.content || (page.content === '[]' && onlyAnEmptyLine(patch.content)))
      && (patch.icon === undefined || (normalizeIcon(patch.icon) === page.icon && page.icon === normalizeIcon(page.icon)))
      && (patch.parentPageId === undefined || patch.parentPageId === page.parentPageId)
      && (patch.position === undefined || patch.position === page.position)
    // Already what was asked for: nothing to write, whatever version the asker had seen.
    if (same) { updatedAt = page.updatedAt; return }
    if (baseUpdatedAt !== undefined && baseUpdatedAt !== page.updatedAt) throw new OpError(409, 'the page changed since this copy was read')
    if (patch.parentPageId) {
      assertSamePerson(patch.parentPageId, page.personId)
      if (isDescendant(id, patch.parentPageId)) throw new OpError(400, 'cannot nest a page inside itself')
    }
    // A page that holds text is not emptied by a request that does not say it means to (a client with a broken copy, an agent that sent nothing).
    if (content !== undefined && !intentional && pageWeight(patch.content) === 0 && pageWeight(JSON.parse(page.content)) >= GUARDED_WEIGHT) throw new OpError(422, 'this would empty a page that has text: say so with intentional')
    updatedAt = Math.max(Date.now(), page.updatedAt + 1)
    const set: Record<string, unknown> = { ...patch, updatedAt }
    // Any icon written is the Lucide form; a page an older version made is brought over when it is saved, not before.
    if (patch.icon !== undefined) set.icon = normalizeIcon(patch.icon)
    else if (page.icon !== normalizeIcon(page.icon)) set.icon = normalizeIcon(page.icon)
    if (content !== undefined) set.content = content
    c.update('pages', id, set)
  })
  return { updatedAt }
}

/** A page belongs to one person's biography, so its parent must be one of that person's pages. */
function assertSamePerson(parentPageId: string, personId: string) {
  if (row(parentPageId).personId !== personId) throw new OpError(400, 'cannot nest a page under a page of another person')
}

// An older version could leave pages in a loop, each inside the other (the migration keeps them as they are), so both walks
// remember where they have been.
function isDescendant(ancestor: string, candidate: string) {
  let cur: string | null = candidate
  const seen = new Set<string>()
  while (cur && !seen.has(cur)) {
    if (cur === ancestor) return true
    seen.add(cur)
    cur = row(cur).parentPageId
  }
  return false
}

/** This page and everything under it, as it stands now. */
export function subtreeIds(id: string): string[] {
  const db = getDb()
  const owner = row(id).personId
  // Older versions allowed a page under another person's page; it is not this person's to delete, so it stays out.
  const seen = new Set([id])
  const below = (pid: string): string[] => db.select({ id: schema.pages.id, personId: schema.pages.personId }).from(schema.pages).where(eq(schema.pages.parentPageId, pid)).all()
    .filter((ch) => ch.personId === owner && !seen.has(ch.id)).flatMap((ch) => { seen.add(ch.id); return [ch.id, ...below(ch.id)] })
  return [id, ...below(id)]
}

/** A page as a draft saw it: its version and the subtree that existed then. */
export function snapshot(id: string) {
  const r = getDb().select({ updatedAt: schema.pages.updatedAt }).from(schema.pages).where(eq(schema.pages.id, id)).get()
  return { pageIds: subtreeIds(id), pageUpdatedAt: r?.updatedAt }
}

/** A copy of a page with everything under it, set right after the original as one change: one history entry, one undo. */
export function duplicatePage(actor: Actor, id: string, title?: string) {
  requireAccess(actor, 'page.edit')
  const db = getDb()
  const page = row(id)
  const person = getPersonRow(page.personId)
  const name = title?.trim() || `${page.title || say('Untitled')}`
  // A parent that is not this person's page (an older version allowed it) leaves the page at the top level, as the tree shows it.
  const ids = subtreeIds(id)
  // A parent that is itself inside the copied page (a loop) would take the copy into the loop: it goes to the top instead.
  const parent = page.parentPageId && !ids.includes(page.parentPageId) && db.select({ personId: schema.pages.personId }).from(schema.pages).where(eq(schema.pages.id, page.parentPageId)).get()?.personId === page.personId ? page.parentPageId : null
  const next = db.select({ id: schema.pages.id, position: schema.pages.position }).from(schema.pages)
    .where(and(eq(schema.pages.personId, page.personId), parent ? eq(schema.pages.parentPageId, parent) : isNull(schema.pages.parentPageId)))
    .orderBy(asc(schema.pages.position)).all().find((p) => p.position > page.position && p.id !== id)
  return mutate(actor, { summary: `${personName(person)}: ${say('New page')} «${name}»`, personIds: [page.personId] }, (c) => {
    const copies = new Map<string, string>()
    // Parents come before their children, so each copy finds its parent's copy already made.
    for (const pid of ids) {
      const src = row(pid)
      const top = pid === id
      copies.set(pid, insertPage(c, {
        personId: src.personId,
        title: top ? name : src.title,
        icon: src.icon,
        content: JSON.parse(src.content),
        parentPageId: top ? parent : copies.get(src.parentPageId!) ?? null,
        position: top ? (next ? (page.position + next.position) / 2 : page.position + 1) : src.position,
      }))
    }
    // A link to a page inside the copied ones now points at its copy.
    for (const [from, copy] of copies) {
      const src = JSON.parse(row(from).content)
      const content = remapPageLinks(src, copies)
      if (JSON.stringify(content) !== JSON.stringify(src)) c.update('pages', copy, { content: JSON.stringify(content) })
    }
    return row(copies.get(id)!)
  })
}

/**
 * A page made a moment ago by this very person and still blank, with nothing written after it: leaving it behind is clutter, and
 * a delete of it leaves no trace either, as if "New page" had never been pressed.
 */
function unmadePage(actor: Actor, id: string, ids?: string[]) {
  if (ids && ids.length > 1) return false
  const page = row(id)
  if (page.title !== '' || page.icon !== '' || page.content !== '[]' || subtreeIds(id).length > 1) return false
  const db = getDb()
  const { id: hid, userId, tokenId, undoneAt, undoOf } = schema.history
  const newest = db.select({ id: hid, userId, tokenId, undoneAt, undoOf, changes: wholeChanges }).from(schema.history).orderBy(desc(schema.history.at), desc(sql`rowid`)).limit(1).get()
  if (!newest?.changes || newest.undoneAt || newest.undoOf || newest.userId !== actor.userId || (newest.tokenId ?? undefined) !== actor.tokenId) return false
  const changes = JSON.parse(newest.changes) as { table: string; id: string; before: unknown }[]
  if (changes.length !== 1 || changes[0].table !== 'pages' || changes[0].id !== id || changes[0].before !== null) return false
  db.transaction(() => {
    db.delete(schema.pages).where(eq(schema.pages.id, id)).run()
    db.delete(schema.history).where(eq(schema.history.id, newest.id)).run()
  })
  announceChange('pages')
  return true
}

/** `ids` is the subtree as a draft saw it: pages written under it later stay, at the top level. */
export function deletePage(actor: Actor, id: string, ids?: string[], baseUpdatedAt?: number, ifBlank?: boolean) {
  requireAccess(actor, 'page.delete')
  const db = getDb()
  const page = row(id)
  if (baseUpdatedAt !== undefined && baseUpdatedAt !== page.updatedAt) throw new OpError(409, 'the page changed since this copy was read')
  // The editor's "a blank new page is not kept": it goes only while it is still blank, so text another window or a restored draft put in is never deleted with it.
  if (ifBlank && (page.title.trim() !== '' || pageWeight(JSON.parse(page.content)) > 0 || subtreeIds(id).length > 1)) throw new OpError(409, 'the page is no longer blank')
  if (!actor.assistant && unmadePage(actor, id, ids)) return
  // The root is the person's main page, the one every other page lives in: it goes only when it is the last page they have.
  const others = rowsOf(db, page.personId).filter((r) => r.id !== id)
  if (others.length && rootOf(others.concat([{ id, parentPageId: page.parentPageId, position: page.position }]))?.id === id) throw new OpError(400, 'the main page cannot be deleted while the person has other pages: delete or move them first')
  const person = getPersonRow(page.personId)
  const drop = new Set(ids ?? subtreeIds(id))
  mutate(actor, { summary: `${personName(person)}: ${say('Delete')} «${page.title}»`, personIds: [page.personId] }, (c) => {
    for (const pid of drop) {
      // A child that was not in the draft is kept, inside the root, rather than left pointing nowhere.
      for (const ch of db.select().from(schema.pages).where(eq(schema.pages.parentPageId, pid)).all())
        if (!drop.has(ch.id)) c.update('pages', ch.id, { parentPageId: null })
      c.remove('pages', pid)
    }
  })
}
