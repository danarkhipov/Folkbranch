/**
 * The copies of pages this device keeps (doc-provider.ts): an IndexedDB database for every page ever opened here. A copy
 * goes only when all of this holds: the server has confirmed every word of it, nobody has had it open for a week, and the
 * forty used last are kept besides. Anything typed and not yet confirmed stays for good.
 *
 * `:synced` beside a copy is the proof, and says when it was last used: written when the server has everything, taken away
 * at the first keystroke, refreshed while the page stays open. It is removed before anything else is written, which a full
 * store cannot refuse, so a lost write never leaves a proof behind.
 */
import { refusedStorage } from '../util/stored'
import { emptySaved, storeOwes } from './page-store'

export const storeKey = (user: string, page: string) => `fb-page:${user}:${page}`
export const KEEP_PAGES = 40
export const KEEP_MS = 7 * 24 * 3600 * 1000
/** How often an open page says it is still in use. */
const IN_USE_MS = 3600 * 1000

const proof = (user: string, page: string) => `${storeKey(user, page)}:synced`
const typedKey = (user: string, page: string) => `${storeKey(user, page)}:dirty`
/** The same, under a name that a tab of 1.12 left open beside this one does not take away (it clears `:dirty` for what it has not read). */
const owedKey = (user: string, page: string) => `${storeKey(user, page)}:owed`
/** Pages whose `:dirty` this browser would not keep: known to this tab at least. */
const unmarked = new Set<string>()
export function markSynced(user: string, page: string, now = Date.now()) { try { localStorage.setItem(proof(user, page), String(now)) } catch {} }
export function markUnsynced(user: string, page: string) { try { localStorage.removeItem(proof(user, page)) } catch {} }
/** Something was typed that the server has not confirmed. The proof goes first, which also leaves room for the mark in a full store. */
export function markTyped(user: string, page: string) {
  markUnsynced(user, page)
  try { localStorage.setItem(typedKey(user, page), '1'); localStorage.setItem(owedKey(user, page), '1') } catch { unmarked.add(storeKey(user, page)); refusedStorage() }
}
/** The server has confirmed every word of the copy. */
export function markConfirmed(user: string, page: string) { unmarkTyped(user, page); markSynced(user, page) }
export function unmarkTyped(user: string, page: string) {
  unmarked.delete(storeKey(user, page))
  for (const key of [typedKey(user, page), owedKey(user, page)]) try { localStorage.removeItem(key) } catch {}
}
/** The copy is gone, and what was said about it with it. */
export function unmark(user: string, page: string) {
  unmarked.delete(storeKey(user, page))
  for (const mark of ['synced', 'dirty', 'owed', 'epoch']) { try { localStorage.removeItem(`${storeKey(user, page)}:${mark}`) } catch {} }
}
export function isTyped(user: string, page: string) {
  try { if ([typedKey(user, page), owedKey(user, page)].some((key) => localStorage.getItem(key) === '1')) return true } catch {}
  return unmarked.has(storeKey(user, page))
}
/** The pages of this account with text the server has not confirmed. */
export function typedPages(user: string): string[] {
  const prefix = storeKey(user, '')
  let kept: string[] = []
  try { kept = Object.keys(localStorage).filter((k) => k.startsWith(prefix) && /:(dirty|owed)$/.test(k)).map((k) => k.slice(prefix.length, k.lastIndexOf(':'))) } catch {}
  return [...new Set([...kept, ...[...unmarked].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length))])].filter(Boolean)
}

/**
 * Pages of this account that no mark speaks of, and whose store says that something in it may not be sent: the browser would not
 * take the mark (a full localStorage), or a tab was stopped between taking one away and writing the other. They are marked now, as
 * far as the browser lets them be, and answered. Only stores without any mark are opened, one after another; a browser that
 * cannot list its databases finds them when the page is opened.
 */
export async function unknownPages(user: string): Promise<string[]> {
  const prefix = storeKey(user, ''), found: string[] = []
  const names = await indexedDB.databases().catch(() => [])
  for (const { name } of names) {
    const page = name?.startsWith(prefix) ? name.slice(prefix.length) : ''
    if (!page || isTyped(user, page) || localStorage.getItem(proof(user, page)) || !(await storeOwes(name!))) continue
    markTyped(user, page)
    found.push(page)
  }
  return found
}

type Locks = Pick<LockManager, 'request'> | undefined
const browserLocks = (): Locks => (typeof navigator === 'undefined' ? undefined : navigator.locks)

/** Says the page is open in this tab, until the returned function is called. */
export function holdPage(user: string, page: string, locks = browserLocks()) {
  let done = () => {}
  let released = false
  // Where the browser has locks (https and localhost), no other tab can take the copy away while this one holds it.
  void locks?.request(storeKey(user, page), { mode: 'shared' }, () => new Promise<void>((release) => { done = release; if (released) release() })).catch(() => {})
  const beat = setInterval(() => { try { if (localStorage.getItem(proof(user, page))) markSynced(user, page) } catch {} }, IN_USE_MS)
  // Let go before the browser has given it: then as soon as it does, or it would be held for as long as the tab lives.
  return () => { clearInterval(beat); released = true; done() }
}


/** Removes the copies this device no longer needs; answers with their page ids. */
export async function pruneDocs(user: string, { now = Date.now(), clear = emptySaved, locks = browserLocks() }: { now?: number; /** False: something in it was not on the server after all, and it stays. */ clear?: (name: string) => Promise<boolean | void>; locks?: Locks } = {}) {
  const prefix = storeKey(user, '')
  const kept: { page: string; at: number }[] = []
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix) || !key.endsWith(':synced')) continue
      const page = key.slice(prefix.length, -':synced'.length)
      kept.push({ page, at: Number(localStorage.getItem(key)) || now })
    }
  } catch { return [] }
  const old = kept.sort((a, b) => b.at - a.at).slice(KEEP_PAGES).filter((c) => now - c.at > KEEP_MS)
  const gone: string[] = []
  for (const { page } of old) {
    const name = storeKey(user, page)
    const remove = async () => {
      // Asked again inside the lock: typing may have begun since the list was made.
      if (isTyped(user, page) || !localStorage.getItem(proof(user, page))) return
      if (await clear(name) === false) return
      for (const suffix of ['synced', 'epoch']) localStorage.removeItem(`${name}:${suffix}`)
      gone.push(page)
    }
    await (locks ? locks.request(name, { mode: 'exclusive', ifAvailable: true }, async (lock) => { if (lock) await remove() }) : remove()).catch(() => {})
  }
  return gone
}
