/**
 * Saving a page's text, as one queue per page.
 *
 * Rules, in order of importance:
 *  1. Text is never dropped. It is mirrored to a local draft while it is unsaved, and the draft goes only after the server
 *     confirmed exactly that text. A failure keeps the text where it is, in the editor and in the draft.
 *  2. One request at a time. Whatever is typed while one is in flight is sent next; the newest text always wins and is what is
 *     finally saved. An answer to an older request only moves the version forward: it never touches the text.
 *  3. A failure that may pass (no network, a timeout, a 5xx, 408, 425, 429) is retried by itself, with growing pauses and jitter:
 *     1, 2, 4, 8, 15 seconds, then every 30 for as long as the tab is open, and at once when the network returns, the tab is shown
 *     again or the person asks. A `Retry-After` is honoured. One that will not pass (401, 403, 404, 413, 422, other 4xx) is not
 *     retried blindly: the text stays, and the person is told why. A 409 means the page changed elsewhere: it waits for a choice.
 *  4. Leaving (a page switched, a card closed) does not cancel anything: the queue is detached from the editor and goes on
 *     until the text is saved. Opening the page again picks the same queue up.
 */
import { clearDraft, hashText, loadDraft, saveDraft, type PageText } from './autosave'
import { BACKOFF_MS, STEADY_MS, classify, retryDelay, type SaveFailure } from './sync/retry'

export type SaveState =
  | { kind: 'idle' }
  | { kind: 'dirty' }
  | { kind: 'saving' }
  | { kind: 'saved' }
  /** A try failed for a reason that may pass; the next try is at `retryAt`. */
  | { kind: 'retrying'; attempt: number; retryAt: number }
  /** The planned tries are used up; it still tries every 30 seconds. The person is offered a way to copy the text out. */
  | { kind: 'stalled'; attempt: number; retryAt: number }
  | { kind: 'auth' }
  | { kind: 'rejected'; status: number }
  | { kind: 'conflict' }

export interface SendContext { signal: AbortSignal; keepalive: boolean }

export { BACKOFF_MS, STEADY_MS, classify, type SaveFailure } from './sync/retry'

export interface QueueOptions {
  id: string
  user?: string
  /** The version of the page the text is typed on top of. */
  base: number
  /** A fingerprint of the saved text it stands on (see `hashText`). */
  baseHash?: string
  /** Whose page it is: kept with the draft. */
  personId?: string
  read: () => PageText
  /** Sends the text on top of `base`, or over whatever is there when null. Resolves to the new version. */
  send: (text: PageText, base: number | null, ctx: SendContext) => Promise<number>
  onState: (s: SaveState) => void
  store?: Storage
  /** A pause in typing before a save, ms. */
  delay?: number
  /** A request with no answer after this long is given up and tried again, ms. */
  timeout?: number
  backoff?: number[]
  steady?: number
  random?: () => number
  /** Whether a request of this text may be sent as `keepalive` (survives the tab closing). */
  keepalive?: (text: PageText) => boolean
}

const live = new Map<string, SaveQueue>()
const troubleListeners = new Set<(id: string, state: SaveState) => void>()
/** Tells when a page whose editor is closed could not be saved for a reason that needs the person (so a closed card never fails in silence). */
export function onDetachedTrouble(fn: (id: string, state: SaveState) => void) { troubleListeners.add(fn); return () => { troubleListeners.delete(fn) } }

/** The server has no such page: whether its draft is in the recovery list now. Fetched when it is needed: this file loads with the app. */
const aside = async ({ user, id }: QueueOptions) => !!user && import('./sync/gone-drafts').then((m) => m.keepGoneDraft(user, id)).catch(() => false)

export function createSaveQueue(o: QueueOptions) {
  const delay = o.delay ?? 700, timeout = o.timeout ?? 30000, backoff = o.backoff ?? BACKOFF_MS, steady = o.steady ?? STEADY_MS, random = o.random ?? Math.random
  const store = o.store, line = Math.random().toString(36).slice(2)
  let read = o.read, onState = o.onState
  let base = o.base, baseHash = o.baseHash
  let rev = 0, savedRev = 0
  let sending = false, closed = false, attempt = 0, overwriting = false, /** What was typed is in the recovery list. */ gone = false
  /** A version the page is known to have reached without a change to its text (it was moved, or got an icon). */
  let floor = 0
  let state: SaveState = { kind: 'idle' }
  let timer: ReturnType<typeof setTimeout> | undefined
  let mirrorTimer: ReturnType<typeof setTimeout> | undefined
  let current: AbortController | undefined
  let waiters: (() => void)[] = []

  const dirty = () => rev > savedRev
  const set = (s: SaveState) => { state = s; onState(s) }
  const blocked = () => state.kind === 'auth' || state.kind === 'rejected' || state.kind === 'conflict'
  const settle = () => { const w = waiters; waiters = []; w.forEach((f) => f()) }
  const keep = () => {
    clearTimeout(mirrorTimer)
    mirrorTimer = undefined
    if (dirty()) saveDraft(o.id, { ...read(), base, baseHash, user: o.user, line, personId: o.personId }, store)
  }
  const later = (ms: number) => {
    clearTimeout(timer)
    timer = setTimeout(() => { void run() }, ms)
  }
  /** Once the text is saved and nobody has the editor open, the queue has nothing left to do. */
  const retire = () => { if (closed && !dirty() && !sending && live.get(o.id) === queue) live.delete(o.id) }

  async function run(force = false) {
    clearTimeout(timer)
    if (sending || !dirty() || (blocked() && !force)) return
    sending = true
    const mine = rev
    const text = read()
    keep()
    set({ kind: 'saving' })
    const ac = new AbortController()
    current = ac
    const cut = setTimeout(() => ac.abort(), timeout)
    try {
      const version = await o.send(text, overwriting ? null : base, { signal: ac.signal, keepalive: o.keepalive?.(text) ?? false })
      base = Math.max(version, floor)
      baseHash = hashText(JSON.stringify(text.content))
      attempt = 0
      overwriting = gone = false
      if (rev === mine) {
        savedRev = rev
        clearDraft(o.id, o.user, store)
        set({ kind: 'saved' })
      }
    } catch (e) {
      const why = classify(e), status = (e as SaveFailure).status
      keep()
      if (status === 404 && await aside(o)) { gone = true; if (rev === mine) savedRev = rev }
      if (why === 'conflict' || why === 'auth') set({ kind: why })
      else if (why === 'rejected') set(gone && closed ? { kind: 'idle' } : { kind: 'rejected', status: status! })
      else {
        attempt++
        const wait = retryDelay(attempt, { retryAfter: (e as SaveFailure).retryAfter, random, backoff, steady })
        set({ kind: attempt <= backoff.length ? 'retrying' : 'stalled', attempt, retryAt: Date.now() + wait })
        later(wait)
      }
      return
    } finally {
      clearTimeout(cut)
      current = undefined
      sending = false
      if (!dirty() || state.kind !== 'saving') settle()
      retire()
    }
    // Typed while that save was on its way: the newest text goes now.
    if (dirty()) void run()
  }

  const queue = {
    /** The text changed. */
    change() {
      rev++
      // Mirrored while typing, not only at the moment of sending: a crash inside the pause must not cost the words.
      mirrorTimer ??= setTimeout(keep, 250)
      if (state.kind === 'idle' || state.kind === 'saved' || state.kind === 'dirty') {
        if (state.kind !== 'dirty') set({ kind: 'dirty' })
        later(delay)
      }
    },
    /** Sends what there is now, without waiting for a pause in typing (a blur, a tab being hidden, a card closing). */
    flush() {
      if (!dirty() || sending || blocked() || state.kind === 'retrying' || state.kind === 'stalled') return
      void run()
    },
    /** Tries now: the network returned, the tab was shown, or the person pressed Retry. A refusal is tried again only when asked by the person. */
    retry(manual = false) {
      if (!dirty() || state.kind === 'conflict' || (state.kind === 'rejected' && !manual)) return
      void run(true)
    },
    /** Writes this text over the newer one, after the person chose so. */
    overwrite() {
      if (!dirty()) rev++
      overwriting = true
      void run(true)
    },
    /** Holds the text back: the page was seen to have changed elsewhere. Nothing is sent until `overwrite` or `discard`. */
    holdForConflict() { if (dirty()) { clearTimeout(timer); set({ kind: 'conflict' }) } },
    /** Drops this text, after the person chose the newer one (or put a copy of it elsewhere). */
    discard() {
      savedRev = rev
      clearTimeout(timer); clearTimeout(mirrorTimer); mirrorTimer = undefined
      current?.abort()
      attempt = 0
      clearDraft(o.id, o.user, store)
      set({ kind: 'idle' })
      retire()
      settle()
    },
    /** The page's version went up without a change to its text (a move, an icon, or an answer for text this copy already holds). */
    rebase(version: number) {
      floor = Math.max(floor, version)
      base = Math.max(base, version)
    },
    /** The saved text this copy stands on is `content` at `version`: the page was read again, or a draft typed on an older version was brought back. */
    setBase(version: number, content?: string, hash?: string) {
      base = version
      floor = Math.min(floor, version)
      baseHash = hash ?? (content === undefined ? baseHash : hashText(content))
    },
    /** The tab is going away: the draft is written now (synchronously) and the text is sent with whatever time is left. */
    hide() {
      keep()
      queue.flush()
    },
    version: () => base,
    /** A request is out. */
    busy: () => sending,
    baseHash: () => baseHash,
    dirty,
    state: () => state,
    /** There is text that is not on the server and a send is not simply about to happen: leaving would lose it from sight. */
    unsent: () => dirty() && state.kind !== 'idle' && state.kind !== 'dirty' && state.kind !== 'saving',
    /** The text as it is now. */
    peek: () => read(),
    /** The editor is gone: the queue goes on alone until the text is saved. */
    detach() {
      closed = true
      const last = read()
      read = () => last
      let said = ''
      const trouble = (s: SaveState) => {
        const bad = s.kind === 'auth' || s.kind === 'rejected' || s.kind === 'conflict' || s.kind === 'stalled'
        if (bad && said !== s.kind) troubleListeners.forEach((f) => f(o.id, s))
        if (bad) said = s.kind
        else if (s.kind === 'saved' || s.kind === 'idle') said = ''
      }
      onState = trouble
      // The card was closed with the problem on screen: it is said once more, because the screen is gone.
      if (dirty() && !gone) trouble(state)
      keep()
      if (gone || (!blocked() && state.kind !== 'retrying' && state.kind !== 'stalled')) void run(gone)
      if (dirty()) live.set(o.id, queue)
      else retire()
    },
    /** A page opened again while its queue is still working: the new editor takes it over. */
    attach(next: { read: () => PageText; onState: (s: SaveState) => void }) {
      closed = false
      read = next.read
      onState = next.onState
      onState(state)
    },
    /** Resolves when the text is saved or the queue cannot go on without somebody (not while it waits to try again). */
    settled(): Promise<void> {
      if (!sending && (!dirty() || blocked())) return Promise.resolve()
      return new Promise((r) => waiters.push(r))
    },
    /** Stops everything; for the tests. */
    dispose() { clearTimeout(timer); clearTimeout(mirrorTimer); current?.abort(); live.delete(o.id) },
  }
  return queue
}
export type SaveQueue = ReturnType<typeof createSaveQueue>

/** The queue of a page whose editor was closed while its text was still unsaved. */
export const detachedQueue = (id: string) => live.get(id)
export const takeQueue = (id: string) => live.get(id)

/**
 * Sends what every page still holds, the ones just closed too, before something else reads the archive (an undo, a restore, a
 * sign-out). Resolves when each queue has saved or cannot go on; gives up waiting after `ms` and leaves the drafts as they are.
 */
export async function flushSaves(ms = 4000) {
  const queues = [...new Set([...openQueues, ...live.values()])]
  await Promise.race([
    Promise.all(queues.map((q) => { q.flush(); return q.settled() })),
    new Promise((r) => setTimeout(r, ms)),
  ])
}
/** Queues with an editor open (see `track`). Detached ones are in `live`. */
const openQueues = new Set<SaveQueue>()
export function track(q: SaveQueue) { openQueues.add(q); return () => { openQueues.delete(q) } }
/** Whether any page has text not saved yet. */
export const unsavedPages = () => [...openQueues, ...live.values()].filter((q) => q.dirty()).length

/** The draft a page has kept, for the editor to offer. */
export { loadDraft }
