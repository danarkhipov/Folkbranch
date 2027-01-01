/** A page's text on its way to the recovery list, when the server's page is no longer the one it was typed into. */
import * as Y from 'yjs'
import { hashText } from '../autosave'
import { refusedStorage } from '../util/stored'
import { keptCopy } from './kept-page'
import type { PageCopy } from './page-copy'
import { announceRestored, dropAside, keepAside, listAside, within, type KeptWhy } from './session'

/** Whose page it is, for "Restore as a new page" in the recovery list. */
const personOf = (pageId: string): Promise<string | undefined> => fetch(`/api/v1/pages/${encodeURIComponent(pageId)}`, { signal: AbortSignal.timeout(3000) }).then((r) => (r.ok ? r.json() : null)).then((p) => p?.personId, () => undefined)

/** Whether everything written under `a` is in `b`: how much each has of every hand that typed. */
const inside = (a: Map<number, number>, b: Map<number, number>) => [...a].every(([hand, much]) => (b.get(hand) ?? 0) >= much)

/**
 * The entries of this page that already hold the text whole, and those that the text holds whole: tabs that part with one page
 * one after another, and a parting begun again, leave one entry and not several. An entry is never written over: its key is
 * made from its text, so two tabs with different words cannot take each other's place. `person`: whose page they say it was; a tab
 * that only finishes an earlier visit does not know, and one with the page open does.
 */
async function entriesOf(user: string, pageId: string, doc: Y.Doc) {
  const mine = Y.decodeStateVector(Y.encodeStateVector(doc)), smaller: string[] = []
  let has: { key: string; value: Record<string, unknown> } | null = null, person: string | undefined
  for (const { key, value, unkept } of await within(listAside(user), [])) {
    const kept = (value as { value?: { pageId?: unknown; state?: unknown; personId?: string } } | null)?.value
    if (unkept || kept?.pageId !== pageId || typeof kept.state !== 'string') continue
    try {
      const theirs = Y.decodeStateVector(Y.encodeStateVectorFromUpdate(Uint8Array.from(atob(kept.state), (c) => c.charCodeAt(0))))
      if (inside(mine, theirs)) has = { key, value: kept }
      else if (inside(theirs, mine)) smaller.push(key)
      else continue
      person ||= kept.personId
    } catch { /* an entry of another making */ }
  }
  return { has, smaller, person }
}

/** Openings this tab has told of. Another tab may have kept the words first; whoever looks at this one is told here all the same. */
const told = new Set<string>()
function tellOnce(o: { user: string; pageId: string; epoch: string | null; why: KeptWhy }) {
  const key = [o.user, o.pageId, o.epoch].join()
  if (!told.has(key)) { told.add(key); announceRestored(o.why) }
}

/**
 * Keeps this device's text of a page when it is not what the server holds now (`theirs`; null: it has no such page) or was not
 * sent. Resolves to whether nothing would be lost now. The same text is one entry however often it is tried.
 */
async function setAside(o: { user: string; pageId: string; epoch: string | null; doc: Y.Doc; theirs: Uint8Array | null; unsent: boolean; personId?: string; why: KeptWhy }) {
  const value = keptCopy(o.doc, o.theirs, o.pageId, o.unsent)
  if (!value) return true
  const { has, smaller, person } = await entriesOf(o.user, o.pageId, o.doc)
  if (has) {
    // Only added to: refused, the entry is as it was.
    if (o.personId && !has.value.personId) await within(keepAside(o.user, has.key, 'page', { ...has.value, personId: o.personId }))
    tellOnce(o)
    return true
  }
  const personId = o.personId || person || (o.theirs ? await personOf(o.pageId) : undefined)
  const key = `page:${o.pageId}:${o.epoch}:${hashText(JSON.stringify([value.title, value.prosemirror]))}`
  if (!(await within(keepAside(o.user, key, 'page', personId ? { ...value, personId } : value)))) { refusedStorage(); return false }
  for (const old of smaller) if (old !== key) await dropAside(o.user, old)
  tellOnce(o)
  return true
}

/**
 * Parts with this device's copy of a page: everything stored is read, what tabs closed since have put there too; the words are
 * kept; and only then does the copy go, unless a word was added meanwhile, and then all of it again. True: nothing is lost and
 * the copy is gone, or stays because every word is saved. False: it could not be done, and the copy is as it was.
 */
export async function partWith({ copy, unsent, whole, ...o }: { copy: PageCopy; /** The page is kept, unless the server has the same, even when every word of it was saved. */ whole: boolean; doc: Y.Doc; user: string; pageId: string; theirs: Uint8Array | null; unsent: () => boolean; personId?: string; why: KeptWhy }): Promise<boolean> {
  for (;;) {
    const read = await copy.catchUp()
    if (read === 'unreadable') return false
    if (!whole && !unsent()) return true
    if (!(await setAside({ ...o, epoch: copy.epoch(), unsent: unsent() }))) return false
    const how = read === 'taken' ? 'gone' : await copy.empty()
    if (how !== 'more') return how === 'gone'
  }
}
