/**
 * The local draft of a page's text: what the editor holds that the server has not confirmed. It lives only in this browser
 * (localStorage, which can be written while a tab is closing; IndexedDB cannot), and nothing in the archive refers to it.
 * A draft is written while there are unsaved changes and removed only after the server confirmed exactly that text.
 * The queue that sends the text is in lib/save-queue.ts.
 */
import { refusedStorage } from './util/stored'

export interface PageText { title: string; content: unknown }
/**
 * `user` is who typed it: on a shared computer nobody else is offered it. `base` is the page's version the text was typed on top of,
 * `baseHash` a short fingerprint of the saved text it was typed on top of (so a version raised by a move or an icon is no change of
 * text), `at` when it was kept. Drafts kept by older versions have no `user`, `baseHash` or `at`.
 */
export interface Draft extends PageText {
  base: number; user?: string; baseHash?: string; at?: number
  /** Which run of typing it is of: a later text of the same run holds the earlier one. */
  line?: string
  /** Whose page it was, for bringing the text back when the page is gone. */
  personId?: string
}
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const PREFIX = 'page-draft:'
const draftKey = (id: string) => `${PREFIX}${id}`
// Where a draft waits while its author is signed out, and where one is kept while another account's holds the page's place: by account, so nobody else's typing lands on it.
const keptKey = (user: string, id: string) => `kept-draft:${user}:${id}`
/** Past this many characters a draft is not mirrored to the browser (its quota is a few MB for everything); it stays in memory. */
const DRAFT_MAX_CHARS = 2_500_000

/** Where a draft goes when the browser's store refuses it (a full quota, a private window): this tab's memory, so closing a card and reopening it still finds it. */
const memory = new Map<string, string>()

/** A fingerprint of a text (cyrb53): short, and enough to tell whether the saved text is the one a draft was typed on. */
export function hashText(s: string) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

export function loadDraft(id: string, user?: string, store: Store = localStorage): Draft | null {
  let raw: string | null = null
  try { raw = store.getItem(placeOf(id, user, store)) } catch {}
  const mine = (d: Draft | null) => (d && (!d.user || !user || d.user === user) ? d : null)
  const kept = mine(parsed(raw)), here = mine(parsed(memory.get(id) ?? null))
  // The browser may have kept only an older one (no room for the newest): the newest is in this tab.
  return kept && here ? ((here.at ?? 0) >= (kept.at ?? 0) ? here : kept) : kept ?? here
}
function parsed(raw: string | null): Draft | null {
  try { return raw ? JSON.parse(raw) : null } catch { return null }
}

/**
 * Keeps a draft. Never throws: a store that is full or closed only means the text stays in memory, and the app says so once
 * (`onStorageRefused`). A draft is text that never reached the server, so it is not dropped for its age or anything else:
 * only the server's answer removes it (a sign-out sets it aside, `setAsideDrafts`).
 */
export function saveDraft(id: string, draft: Draft, store: Store = localStorage) {
  const raw = JSON.stringify({ ...draft, at: draft.at ?? Date.now() })
  memory.set(id, raw)
  // Too long for the browser's store: the newest stays in memory, and what was kept before stays too, for a crash.
  if (raw.length > DRAFT_MAX_CHARS) return refusedStorage()
  try {
    const place = placeOf(id, draft.user, store)
    if (!place) throw new Error('taken')
    store.setItem(place, raw)
  } catch { refusedStorage() }
}

/**
 * Where this account's draft of the page is: the page's place, unless another account's text is there. That one is never moved
 * or written over, for a full browser could then hold neither; this account's goes under its own name. What it left at a
 * sign-out is first put back in the page's place, where an earlier version of the app finds it too, or stays where it is when
 * there is no room. An empty name: the place is another's, and nobody says whose this one is.
 */
function placeOf(id: string, user: string | undefined, store: Store): string {
  const place = draftKey(id), raw = store.getItem(place), owner = parsed(raw)?.user
  if (raw && owner && user !== owner) return user ? keptKey(user, id) : ''
  const kept = raw || !user ? null : store.getItem(keptKey(user, id))
  if (!user || !kept) return place
  try { store.setItem(place, kept) } catch { return keptKey(user, id) }
  store.removeItem(keptKey(user, id))
  return place
}

/** At sign-out: this account's drafts (and those from versions that named no author) are set aside for it, none removed. */
export function setAsideDrafts(user: string, store: Storage = localStorage) {
  for (const k of draftsLeft(store)) {
    try {
      const draft = JSON.parse(store.getItem(k) ?? 'null') as Draft | null
      if (!draft || (draft.user && draft.user !== user)) continue
      const id = k.slice(PREFIX.length)
      // One waits there from an earlier sign-out: this one stays in the page's place, with its author's name.
      if (store.getItem(keptKey(user, id))) { store.setItem(k, JSON.stringify({ ...draft, user })); continue }
      store.setItem(keptKey(user, id), JSON.stringify({ ...draft, user }))
      store.removeItem(k)
      memory.delete(id)
    } catch { /* stays under its page, offered to the same account as before */ }
  }
}

/** The pages that hold text of this account that never reached the server: offered there, or left at a sign-out. */
export function draftPages(user: string, store: Storage = localStorage): string[] {
  try {
    const all = Array.from({ length: store.length }, (_, i) => store.key(i) ?? '')
    const open = draftsLeft(store).filter((k) => { const d = parsed(store.getItem(k)); return !!d && (!d.user || d.user === user) })
    return [...new Set([...open.map((k) => k.slice(PREFIX.length)), ...all.filter((k) => k.startsWith(keptKey(user, ''))).map((k) => k.slice(keptKey(user, '').length))])]
  } catch {
    return []
  }
}
export const ownDrafts = (user: string, store: Storage = localStorage) => draftPages(user, store).length

/** Drafts this browser would not keep, or not to the last word: the rest lives in this tab's memory alone. */
export function unkeptDrafts(store: Store = localStorage) {
  return [...memory].filter(([id, raw]) => {
    try {
      const kept = parsed(store.getItem(placeOf(id, parsed(raw)?.user, store)))
      return !kept || (kept.at ?? 0) < (parsed(raw)?.at ?? 0)
    } catch { return true }
  }).length
}

/** Text typed on this device that never reached the server, for any page. */
export function draftsLeft(store: Pick<Storage, 'key' | 'length'> = localStorage) {
  try {
    return Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k): k is string => !!k?.startsWith(PREFIX))
  } catch {
    return []
  }
}

/** Removes this account's draft of the page, the one `loadDraft` gives; another account's stays. */
export function clearDraft(id: string, user?: string, store: Store = localStorage) {
  memory.delete(id)
  try { const place = placeOf(id, user, store); if (place) store.removeItem(place) } catch {}
}

/** Forgets what is in this tab's memory only (for the tests). */
export const forgetMemoryDrafts = () => memory.clear()

const REBASED = 'folkbranch:page-rebased'
/** Tells an open editor of this page that its version went up from a move, an icon or a rename, not from new text. */
type Revision = { updatedAt: number; previous: number; previousTitle?: string }
export function announceRebase(id: string, result: unknown, title?: string) {
  const r = result as Revision | undefined
  if (typeof r?.updatedAt === 'number' && typeof r.previous === 'number' && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(REBASED, { detail: { id, ...r, title } }))
  }
}
export function onRebase(id: string, fn: (r: Revision & { title?: string }) => void) {
  const listen = (e: Event) => { const d = (e as CustomEvent).detail; if (d.id === id) fn(d) }
  window.addEventListener(REBASED, listen)
  return () => window.removeEventListener(REBASED, listen)
}
