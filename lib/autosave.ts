/**
 * The local draft of a page's text: what the editor holds that the server has not confirmed. It lives only in this browser
 * (localStorage, which can be written while a tab is closing; IndexedDB cannot), and nothing in the archive refers to it.
 * A draft is written while there are unsaved changes and removed only after the server confirmed exactly that text.
 * The queue that sends the text is in lib/save-queue.ts.
 */
export interface PageText { title: string; content: unknown }
/**
 * `user` is who typed it: on a shared computer nobody else is offered it. `base` is the page's version the text was typed on top of,
 * `baseHash` a short fingerprint of the saved text it was typed on top of (so a version raised by a move or an icon is no change of
 * text), `at` when it was kept. Drafts kept by older versions have no `user`, `baseHash` or `at`.
 */
export interface Draft extends PageText { base: number; user?: string; baseHash?: string; at?: number }
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const PREFIX = 'page-draft:'
const draftKey = (id: string) => `${PREFIX}${id}`
/** A draft older than this is dropped the next time pages are opened. */
export const DRAFT_MAX_AGE_MS = 30 * 24 * 3600 * 1000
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
  try { raw = store.getItem(draftKey(id)) } catch {}
  raw ??= memory.get(id) ?? null
  try {
    const draft: Draft | null = raw ? JSON.parse(raw) : null
    return draft && (!draft.user || !user || draft.user === user) ? draft : null
  } catch {
    return null
  }
}

/** Keeps a draft. Never throws: a store that is full or closed only means the text stays in memory. */
export function saveDraft(id: string, draft: Draft, store: Store = localStorage) {
  const raw = JSON.stringify({ ...draft, at: draft.at ?? Date.now() })
  memory.set(id, raw)
  if (raw.length > DRAFT_MAX_CHARS) { try { store.removeItem(draftKey(id)) } catch {}; return }
  try { store.setItem(draftKey(id), raw) } catch {}
}

/** Text typed on this device that never reached the server, for any page. */
export function draftsLeft(store: Pick<Storage, 'key' | 'length'> = localStorage) {
  try {
    return Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k): k is string => !!k?.startsWith(PREFIX))
  } catch {
    return []
  }
}

export function clearDraft(id: string, store: Store = localStorage) {
  memory.delete(id)
  try { store.removeItem(draftKey(id)) } catch {}
}

/** Forgets what is in this tab's memory only (for the tests). */
export const forgetMemoryDrafts = () => memory.clear()

/** Drops drafts older than 30 days (the ones from versions that did not stamp them are stamped now, and age from here). */
export function purgeStaleDrafts(now = Date.now(), store: Storage = localStorage) {
  try {
    for (const k of draftsLeft(store)) {
      let draft: Draft | null = null
      try { draft = JSON.parse(store.getItem(k) ?? 'null') } catch {}
      if (!draft) { store.removeItem(k); continue }
      if (draft.at === undefined) store.setItem(k, JSON.stringify({ ...draft, at: now }))
      else if (now - draft.at > DRAFT_MAX_AGE_MS) { store.removeItem(k); memory.delete(k.slice(PREFIX.length)) }
    }
  } catch {}
}

const REBASED = 'folkbranch:page-rebased'
/** Tells an open editor of this page that its version went up from a move, an icon or a rename, not from new text. */
export function announceRebase(id: string, version: unknown, title?: string) {
  if (typeof version === 'number' && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(REBASED, { detail: { id, version, title } }))
}
/** Listens for `announceRebase` about one page; returns the way to stop. */
export function onRebase(id: string, fn: (version: number, title?: string) => void) {
  const listen = (e: Event) => { const d = (e as CustomEvent<{ id: string; version: number; title?: string }>).detail; if (d.id === id) fn(d.version, d.title) }
  window.addEventListener(REBASED, listen)
  return () => window.removeEventListener(REBASED, listen)
}
