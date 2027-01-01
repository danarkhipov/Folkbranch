// The words that travel with a person in a family file: notes and pages, which whoever sees the person may read, and the
// lines no field of a card takes, which may hold anything (a cause of death, an address, a remark about someone living)
// and so are kept for the editors, as a story marked "Editors only". An editor may show it to readers there.
import { and, eq, like } from 'drizzle-orm'
import { getDb, schema } from '../db'
import type { ImportedPerson } from '../gedcom'
import { pageLines } from '../page-text'
import { type Actor, type Changes, newId } from './core'
import { insertPage } from './pages'
import { say } from './app-config'

/** Tells a story made of a file's lines from one somebody told, whatever it is renamed to. */
const FROM_FILE = 'gedcom-'
/** A story takes 20,000 characters when an editor saves it again, to show it to readers for one. */
const STORY_CHARS = 19_000

const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })

const fileStories = (personId?: string) => {
  const s = schema.stories, p = schema.storyPeople
  return getDb().select({ personId: p.personId, body: s.body }).from(s).innerJoin(p, eq(p.storyId, s.id))
    .where(and(like(s.id, `${FROM_FILE}%`), eq(p.role, 'about'), personId ? eq(p.personId, personId) : undefined)).all()
}

/**
 * The words a file has for a person. A card that has pages or lines already is given only what they do not hold yet:
 * nothing of the file is dropped, nothing of the card is written over, and the same file read again adds nothing.
 */
export function writeText(c: Changes, actor: Actor, personId: string, p: ImportedPerson) {
  writeNotes(c, personId, p.notes.flatMap((n) => n.split('\n')).filter((l) => l.trim()))
  writeKept(c, actor, personId, p.kept ?? [])
}

/** Notes are a biography. Told apart line by line, so a file this app wrote adds nothing a second time. */
function writeNotes(c: Changes, personId: string, notes: string[]) {
  if (!notes.length) return
  const pages = getDb().select({ title: schema.pages.title, content: schema.pages.content }).from(schema.pages).where(eq(schema.pages.personId, personId)).all()
  if (pages.length) {
    const have = new Set(pages.flatMap((page) => [page.title, ...pageLines(JSON.parse(page.content))]).map((l) => l.trim()))
    if (notes.every((l) => have.has(l.trim()))) return
  }
  insertPage(c, { personId, title: pages.length ? say('From the file') : say('Biography'), content: notes.map(paragraph) })
}

function writeKept(c: Changes, actor: Actor, personId: string, kept: string[]) {
  if (!kept.length) return
  const have = new Set(fileStories(personId).flatMap((s) => s.body.split('\n')).map((l) => l.trim()))
  if (kept.every((l) => have.has(l.trim()))) return
  const parts: string[] = ['']
  for (const line of kept.flatMap((l) => l.match(new RegExp(`.{1,${STORY_CHARS}}`, 'gu')) ?? [])) {
    const last = parts.length - 1
    if (parts[last] && parts[last].length + line.length >= STORY_CHARS) parts.push(line)
    else parts[last] += (parts[last] ? '\n' : '') + line
  }
  const now = Date.now()
  // Listed newest first: the first part is made last.
  for (const [i, body] of parts.entries()) {
    const id = FROM_FILE + newId()
    c.insert('stories', { id, keepPrivate: true, title: say('From the file'), body, createdBy: actor.name, createdAt: now - i, updatedAt: now })
    c.insert('storyPeople', { id: newId(), storyId: id, personId, role: 'about' })
  }
}

/** Each person's pages as text, one note a page, in the order of the pages. */
export function pageNotes() {
  const notes = new Map<string, string[]>()
  const p = schema.pages
  const plain = say('Biography')
  for (const page of getDb().select({ personId: p.personId, title: p.title, content: p.content }).from(p).orderBy(p.position).all()) {
    const lines = pageLines(JSON.parse(page.content))
    if (!lines.some((l) => l.trim())) continue
    const text = [...(page.title === plain ? [] : [page.title]), ...lines].join('\n').trim()
    notes.set(page.personId, [...(notes.get(page.personId) ?? []), text])
  }
  return notes
}

/** The kept lines of each person, for a file made by an editor with nobody hidden. */
export function keptNotes() {
  const notes = new Map<string, string[]>()
  for (const s of fileStories()) if (s.body.trim()) notes.set(s.personId, [...(notes.get(s.personId) ?? []), s.body])
  return notes
}
