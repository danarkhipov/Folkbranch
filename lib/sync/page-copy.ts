/**
 * This device's copy of one page edited together: its words (page-store.ts) and the marks beside them in localStorage, which
 * can be read at once and without opening anything. `:epoch` says which of the server's states the copy belongs to, `:dirty`
 * and `:owed` that something in it was typed here and is not confirmed, `:synced` (page-cache.ts) that all of it is.
 *
 * The copy may be the only place a text exists, so it goes in one order: everything in it is read, also what other tabs have
 * put there since; those words are kept elsewhere; and then it is emptied, in one step that is refused when a word was added
 * after the reading or when the copy is of another state by now. Stopped anywhere on the way, the next visit begins again.
 */
import * as Y from 'yjs'
import { holdPage, isTyped, markConfirmed, markSynced, markTyped, storeKey, unmark, unmarkTyped } from './page-cache'
import { pageStore, type Step } from './page-store'
import { within } from './session'
import { refusedStorage } from '../util/stored'

/** More updates than this are folded into one when the page is opened. */
const FOLD = 200
/** When a disk that refused is tried again, ms. */
const AGAIN_MS = 5000
/** The words are of a state nobody wrote down: never taken for the server's. */
const UNKNOWN = '?'

/** Copies that could not be let go: the page opened next in this tab leaves them as they are and keeps nothing itself. */
const leftAlone = new Set<string>()

/** `all`: everything stored is in the document; `unreadable`: it cannot be known; `taken`: what is stored is another state's now. */
export type Read = 'all' | 'unreadable' | 'taken'

/** Everything stored, and whose it is. Many updates become one on the way. */
async function whole(s: Step, marked: () => string | null) {
  const updates = await s.after(0)
  // Written by an earlier version, which kept the state's name in the mark alone.
  const of = s.epoch ?? (s.last ? marked() ?? UNKNOWN : undefined)
  if (of && !s.epoch) s.note('epoch', of)
  const born = s.last ? s.born ?? begun(s) : undefined
  // Whether an earlier version had sent it all nobody knows for sure: it is sent when the server says so, not before.
  const sent = s.sent ?? 0
  let last = s.last
  if (updates.length > FOLD) { last = await s.add(Y.mergeUpdates(updates)); s.dropTo(s.last); s.note('sent', sent >= s.last ? last : 0) } else if (s.last && s.sent === undefined) s.note('sent', 0)
  return { updates, epoch: of ?? null, born, last, owes: sent < s.last }
}
/** A store with nothing in it is begun: from now on it is another one than before. */
function begun(s: Step) { const born = Math.random().toString(36).slice(2); s.note('born', born); return born }
/** What this copy has read of the store: every update up to `upTo` of the store so named. */
interface Seen { born: string | undefined; upTo: number }
const readAll = (s: Step, seen: Seen) => s.born === seen.born && s.last === seen.upTo
interface Unstored { update: Uint8Array; saved: boolean }
/** Puts what was typed or heard into the store; answers with what is read of it now, null when it is another state's. `waits`: something typed here is not answered for. */
async function append(s: Step, seen: Seen, epoch: string, doc: Y.Doc, batch: Unstored[], waits: () => boolean): Promise<Seen | null> {
  // Nothing is here (a new page, or a store that was emptied or deleted meanwhile): the whole text goes in.
  if (!s.last) { const upTo = await s.add(Y.encodeStateAsUpdate(doc)); s.note('epoch', epoch); s.note('sent', 0); return { born: begun(s), upTo } }
  if (s.epoch !== epoch) return null
  if (!batch.length) return seen
  // Emptied or deleted by another tab and begun again since this one looked: what the new words were typed after is not there, and without it they could not be read.
  const anew = s.born !== seen.born
  const upTo = await s.add(anew ? Y.encodeStateAsUpdate(doc) : Y.mergeUpdates(batch.map((b) => b.update)))
  if (s.sent === s.last && batch.every((b) => b.saved) && !(anew && waits())) s.note('sent', upTo)
  else if (s.sent === undefined) s.note('sent', 0)
  // Others have written there too: that is still to be read.
  return anew ? { born: s.born, upTo: 0 } : readAll(s, seen) ? { born: s.born, upTo } : seen
}
/** The server has everything that was read. `more`: that is not all there is. */
function noteSent(s: Step, seen: Seen, epoch: string | null): 'more' | 'all' {
  if (s.last && (!readAll(s, seen) || s.epoch !== epoch)) return 'more'
  if (s.last) s.note('sent', s.last)
  return 'all'
}
/** Empties what was read. `another`: a tab has started over already, and what is stored now is its, not this copy. */
function emptyRead(s: Step, seen: Seen, epoch: string | null): 'gone' | 'more' | 'another' {
  if (!s.last) return 'gone'
  if (s.epoch !== epoch) return 'another'
  if (!readAll(s, seen)) return 'more'
  s.empty()
  return 'gone'
}

export function openCopy(user: string, page: string, doc: Y.Doc, onTaken: () => void) {
  const name = storeKey(user, page)
  const apart = leftAlone.delete(name) || typeof indexedDB === 'undefined'
  const letGo = apart ? () => {} : holdPage(user, page)
  const store = pageStore(name, () => { if (!closed && api.waits()) void inTurn(() => flush(true)) })
  const marked = () => { try { return localStorage.getItem(`${name}:epoch`) } catch { return null } }
  const known = !apart && marked() !== null
  /** An earlier visit left something unsent. */
  const owed = !apart && isTyped(user, page)
  let epoch = apart ? null : marked()
  let dirtyApart = false
  let read: boolean | null = apart ? true : null
  let refused = false, taken = false, closed = false
  /** All of this is in the document. */
  let seen: Seen = { born: undefined, upTo: 0 }
  let unstored: Unstored[] = [], onWay = false
  let retry: ReturnType<typeof setTimeout> | undefined
  let planned = false
  const me = {}

  /** One thing at a time, in the order asked. */
  let turn: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => { const next = turn.then(work); turn = next.catch(() => {}); return next }
  const refuse = () => { if (!refused) { refused = true; refusedStorage(); api.changed() } }
  const lose = (): Read => { if (!taken) { taken = true; onTaken() } return 'taken' }
  const put = (updates: Uint8Array[]) => { if (updates.length) Y.applyUpdate(doc, Y.mergeUpdates(updates), me) }

  const loading = inTurn(async () => {
    if (apart) return true
    const got = await store.step((s) => whole(s, marked))
    if (closed) return true
    // The page went on without waiting for this disk, and in another state than the one that is kept here.
    if (got.epoch && got.epoch !== epoch && doc.store.clients.size) { read = true; lose(); return true }
    if (got.epoch || !doc.store.clients.size) epoch = got.epoch
    put(got.updates)
    seen = { born: got.born, upTo: got.last }
    // The store knows it even when the mark was refused, or taken away by a tab that had not read it.
    if (got.owes) markTyped(user, page)
    return true
  })
  const loaded = within(loading)
  void loading.then(() => { read = true }, () => { read = false })
  void loaded.then((all) => { read ??= all })

  /** What was typed or heard goes to the disk; what the disk refuses waits here and is tried again. `whole`: the store went, and the text with it. */
  async function flush(whole = false): Promise<void> {
    if ((!unstored.length && !whole) || taken || !epoch) return
    if (!read) { refuse(); return again() }
    const batch = unstored, mine = epoch
    unstored = []
    onWay = true
    try {
      const key = await store.step((s) => append(s, seen, mine, doc, batch, api.waits))
      if (!key) { unstored = [...batch, ...unstored]; lose(); return }
      seen = key
      if (refused) { refused = false; api.changed() }
      // Said again now that it is there: another tab may have taken the mark away while this was on its way.
      if (api.waits()) api.typed()
    } catch {
      unstored = [...batch, ...unstored]
      refuse()
      again()
    } finally { onWay = false }
  }
  function again() { if (!closed) { clearTimeout(retry); retry = setTimeout(() => void inTurn(() => flush()), AGAIN_MS) } }

  doc.on('update', (update: Uint8Array, origin: unknown) => {
    if (apart || origin === me || closed) return
    unstored.push({ update, saved: origin === 'server' })
    if (!planned) { planned = true; void inTurn(() => { planned = false; return flush() }) }
  })

  const api = {
    loaded,
    /** The same, as known now; null while it is being read. */
    read: () => read,
    /** Whether a copy may be here that the server's answer has to be compared with. */
    expected: () => known,
    /** Whether an update of the document came from this store rather than from the person. */
    from: (origin: unknown) => origin === me,
    epoch: () => epoch,
    setEpoch(value: string) {
      epoch = value
      if (!apart) try { localStorage.setItem(`${name}:epoch`, value) } catch {}
    },
    /** Something typed here is not confirmed by the server: survives a reload, so the next visit knows. */
    dirty: () => (apart ? dirtyApart : isTyped(user, page)),
    typed() { if (apart) dirtyApart = true; else markTyped(user, page) },
    /** Whether something typed in this tab waits for the server (told by the provider). */
    waits: () => false as boolean,
    /** Called when the disk refuses, and when it takes the words after all (set by the provider). */
    changed: () => {},
    /** Whether what is typed outlives this tab. */
    kept: () => !apart && !refused,
    /** Something heard or typed is not on the disk. */
    behind: () => onWay || unstored.length > 0,
    /** Resolves once what was typed so far is on the disk, or the disk would not take it. */
    stored: () => within(turn.then(() => apart || !unstored.length)),
    /** Brings in what other tabs of this browser have stored since. */
    catchUp: (): Promise<Read> => (apart ? Promise.resolve('all') : within(inTurn(async () => {
      await flush()
      if (taken) return 'taken'
      if (!read) return 'unreadable'
      const got = await store.step(async (s) => (!s.last ? { updates: [], seen, owes: false } : s.epoch !== epoch ? null : { updates: readAll(s, seen) ? [] : await s.after(s.born === seen.born ? seen.upTo : 0), seen: { born: s.born, upTo: s.last }, owes: (s.sent ?? 0) < s.last }))
      if (!got) return lose()
      put(got.updates)
      seen = got.seen
      if (got.owes) markTyped(user, page)
      return 'all'
    }), 'unreadable' as Read)),
    /** The server has every word of the document as it is now. False: a word was stored since it was read, and may not be in it. */
    async confirm(): Promise<boolean> {
      if (!unstored.length) refused = false
      if (apart) { dirtyApart = false; return true }
      if (!read) { if (!owed) markConfirmed(user, page); return true }
      const upTo = seen
      // The mark goes first: taken away after the note, it could be the one of a word typed in between. The proof comes last: stopped
      // between the two, the page has neither, and is looked into at the next start (`unknownPages`).
      unmarkTyped(user, page)
      const how = await within(inTurn(() => store.step((s) => noteSent(s, upTo, epoch))), 'failed' as const)
      if (how === 'all') { if (!isTyped(user, page)) markSynced(user, page) }
      // What cannot be written down is asked again at the next visit.
      else markTyped(user, page)
      return how !== 'more'
    },
    /** Empties the copy once its words are kept elsewhere. `more`: words were added after they were read. */
    async empty(): Promise<'gone' | 'more' | 'failed'> {
      if (apart) return 'gone'
      const how = await within(inTurn(() => store.step((s) => emptyRead(s, seen, epoch))), 'failed' as const)
      // By now the marks may be of another tab, which has started over and types: those of another state are not this copy's to take away.
      if (how === 'gone' && (marked() === epoch || marked() === null)) unmark(user, page)
      return how === 'another' ? 'gone' : how
    },
    /** Not when it is another state's by now: that one is the next opening's own. */
    leaveAlone() { if (!taken) leftAlone.add(name) },
    /** Resolves when it is over: what is on its way to the disk arrives first. */
    async close() {
      if (closed) return
      letGo()
      await inTurn(async () => { await flush(); closed = true; clearTimeout(retry); store.close() })
    },
  }
  return api
}
export type PageCopy = ReturnType<typeof openCopy>
