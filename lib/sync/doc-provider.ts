/**
 * A page edited together, in the browser: its Yjs document, kept in IndexedDB (page-copy.ts) so it survives a reload, a closed
 * tab and a lost network, and kept in step with the server over plain HTTP (lib/api/routes/sync.ts): Server-Sent Events bring
 * what others typed, a POST takes what was typed here.
 *
 * Nothing typed is lost: every edit is in IndexedDB at once, and on every (re)connection the server says what it holds (its
 * state vector) and this side sends everything it lacks, so a POST lost on the way only means the next connection sends it.
 * An edit counts as saved only when the server has answered for it. If the server made the page's state anew (a new
 * `epoch`), this copy cannot be merged into it: what was typed here and not saved is kept aside (the recovery list in
 * Settings) and the page starts over from the server. If the server says that it has no such page any more, the unsent text
 * is kept aside too, and the asking stops. Either way the device's copy goes only once the recovery list holds the text
 * (page-copy.ts); a line that is down, a session that ended or another role leave the text where it is.
 */
import * as Y from 'yjs'
import { Awareness, applyAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness'
import { DOC_FRAGMENT, DOC_TITLE } from '../page-schema'
import { retryDelay, type SaveFailure } from './retry'
import { archiveHeard, clientId, reportDoc, serverNow, type KeptWhy } from './session'
import { typedPages } from './page-cache'
import { partWith } from './page-aside'
import { openCopy, type PageCopy } from './page-copy'
import { cursors, typedWords } from './page-words'
import { sawServer, subscribeUpdate, writesAllowed } from './version'
import { errorOf } from '../http'
import { timeLimit } from '../util/time-limit'
/** `gone`: the server has no such page any more; what was not saved is in the recovery list. */
export type DocPhase = 'loading' | 'ready' | 'offline-new' | 'gone'
export interface DocHandle {
  doc: Y.Doc
  awareness: Awareness
  /** Whether there is a state to edit: from this device, or from the server. Before that the editor waits. */
  phase: () => DocPhase
  /** Edits typed here that the server has not answered for. */
  pending: () => boolean
  subscribe: (fn: () => void) => () => void
  /** Sends what is waiting and asks the server to write the page now (before an undo, leaving); given up after `ms`. */
  flush: (ms?: number) => Promise<void>
  destroy: () => void
}

const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

/** The least time between two tries that a look at the window brings about, ms. */
const CALM_MS = 10_000
/** When a page that could not be parted with is tried again, ms. */
const PART_AGAIN_MS = 5000

/** What the server says when a line comes up: its state of the page, and what it lacks of ours. */
interface Init { epoch: string; update: string; stateVector: string; failed?: boolean; awareness?: string; server?: Parameters<typeof sawServer>[0] }

async function tellServer(pageId: string, body: Record<string, unknown>, keepalive: boolean) {
  const text = JSON.stringify(body)
  // An edit that arrived although nobody heard so is sent again: Yjs knows its own, and it is there once.
  const res = await fetch(`/api/v1/sync/doc/${encodeURIComponent(pageId)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: text, keepalive, ...(keepalive ? {} : { signal: timeLimit(text) }) })
  if (!res.ok) throw await errorOf(res)
  return res.json()
}

/** Resolves to true once `done` holds, asked again whenever something changes; to false after `ms`. */
const until = (listeners: Set<() => void>, done: () => boolean, ms: number) => new Promise<boolean>((resolve) => {
  const end = (how: boolean) => { clearTimeout(timer); listeners.delete(look); resolve(how) }
  const look = () => { if (done()) end(true) }
  const timer = setTimeout(() => end(false), ms)
  listeners.add(look)
  look()
})

/** Asked again until it works. Meanwhile the tab says that the words are here alone, and asks before it closes. */
async function keepTrying(opening: string, part: () => Promise<boolean>) {
  do {
    reportDoc(opening, { pending: true, offline: true, kept: false, stored: async () => false, retry: () => {} })
    await new Promise((r) => setTimeout(r, PART_AGAIN_MS))
  } while (!(await part()))
}

/** A page is not done with before its last words are on the disk: until then a sign-out counts it, and waits. */
function closeCopy(opening: string, copy: PageCopy) {
  const over = copy.close(), done = () => reportDoc(opening, null)
  if (!copy.behind()) return done()
  reportDoc(opening, { pending: true, offline: true, kept: copy.kept(), stored: copy.stored, retry: () => {} })
  void over.then(done, done)
}

export function openDoc(pageId: string, user: { id: string; name: string; color: string }, onReset: () => void, opts: { quiet?: boolean; personId?: string } = {}): DocHandle {
  const doc = new Y.Doc()
  // A closing editor may still be sending its last edits when this tab reopens the same page.
  const connectionId = `${clientId}-${doc.clientID}`
  const awareness = new Awareness(doc)
  const listeners = new Set<() => void>(), tell = () => listeners.forEach((l) => l())
  let phase: DocPhase = 'loading'
  let connected = false, source: EventSource | null = null
  let attempt = 0, tried = 0, destroyed = false, met = false
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  /** The editor is gone, but what was typed is not saved yet: this goes on alone until it is. */
  let detached = false
  /** The server's page is not the one this document was made from: nothing more is sent or heard here. */
  let leaving = false, part = async () => true
  /** Everything typed was answered for; this device's store is being looked through once more. */
  let checking = false
  /** The archive this page is of. The first page of a visit can be open before the app has heard which that is. */
  let archive = archiveHeard(user.id)
  let error: string | undefined
  /** The server has words of this opening that it may not have written into the page yet (it waits for a pause in typing). */
  let unwritten = false
  // A journal acknowledgement cannot clear a failed page write. Only the server can.
  let persistenceFailed = false

  const live = () => connected && !destroyed
  const hasText = () => doc.getXmlFragment(DOC_FRAGMENT).length > 0 || doc.getText(DOC_TITLE).length > 0
  const typed = typedWords({
    post: (update) => post({ update: b64(update) }).then(() => { unwritten = true }),
    live, changed: () => report(), answered: () => void allSent(),
    turned: (status) => { if (status === 409) reconnect(); else void askWhy() },
  })
  const pointer = cursors(awareness, (update) => post({ awareness: b64(update) }), live)
  const behind = () => typed.pending() || copy.behind()
  /** Typed here (now, or at an earlier visit) and not answered for by the server. */
  const unsent = () => typed.pending() || ((checking || !connected) && copy.dirty())
  const trouble = () => typed.refusal() ?? error
  const report = () => {
    if (destroyed) return
    archive ??= archiveHeard(user.id)
    // Said again with every step: another tab with nothing waiting may have taken the mark away.
    if (typed.pending()) copy.typed()
    // Under this opening's own name: a page closed with text on its way and opened again is two, until the first is done.
    reportDoc(connectionId, {
      pending: unsent(), offline: !connected, kept: copy.kept(), stored: copy.stored,
      error: trouble() ?? (persistenceFailed ? 'persistence' : undefined),
      retry: (asked) => {
        if (asked) attempt = 0
        // A window looked at again and again is no reason to ask a server in trouble again and again.
        else if (Date.now() - tried < CALM_MS) return
        if (!connected) connect()
        else if (persistenceFailed && !typed.pending()) void post({ flush: true }).catch(() => {})
        else void typed.send()
      },
    })
    tell()
  }
  const setPhase = (p: DocPhase) => { if (phase !== p) { phase = p; tell() } }

  // Before the store listens: what it does with an edit must not decide whether the edit is sent.
  doc.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin === 'server' || destroyed) return
    // Read from this device while connecting: the server says what it lacks of it. Read later (a slow disk, another tab's words), it goes like typing.
    if (copy.from(origin) && !connected) return
    typed.add(update)
  })
  // This device's copy: what was typed here before, offline or not, is back before anything is shown.
  const copy = openCopy(user.id, pageId, doc, () => void startOver(null))
  Object.assign(copy, { waits: typed.pending, changed: () => report() })
  /** Kept from an earlier visit, and of a known state: editable at once, also offline. A mark with no text is no page to show. */
  const fromHere = () => { if (copy.epoch() && hasText() && phase !== 'ready' && !leaving && !destroyed) setPhase('ready') }
  void copy.loaded.then(fromHere)
  void Promise.race([copy.loaded, new Promise((r) => setTimeout(r, 1500))]).then(connect)

  const post = (body: Record<string, unknown>, keepalive = false) => tellServer(pageId, { client: connectionId, epoch: copy.epoch() ?? '', ...body }, keepalive)

  /** On a line that is up: what waits goes, or it is seen that nothing does. */
  const catchUp = () => void (typed.pending() ? typed.send() : allSent())
  /** The server has answered for everything typed here: the mark goes, once this device's store holds nothing this document lacks. */
  async function allSent() {
    if (checking) return
    checking = true
    // Again while other tabs are writing: a word stored after the reading is not in this document. And only on a line that is up: what is read without one was not sent.
    do await copy.catchUp()
    while (live() && !leaving && !typed.pending() && !(await copy.confirm()))
    checking = false
    if (destroyed || leaving) return
    if (typed.pending()) return catchUp()
    report()
    if (detached && connected) void finish()
  }

  function hangUp() {
    source?.close()
    source = null
    connected = false
    clearTimeout(retryTimer)
    report()
  }
  function reconnect() {
    hangUp()
    retryTimer = setTimeout(connect, retryDelay(++attempt))
  }

  /** Refused, and an EventSource does not say why: asked as an ordinary request. Only a page that is gone ends the trying. */
  async function askWhy() {
    hangUp()
    const why = await post({}).then(() => null, (e: Error & SaveFailure) => e)
    const now = why?.status === 404 ? await serverNow() : null
    if (destroyed || leaving || source) return
    // Deleted by someone, every word saved: the history brings it back. Gone with a restore, nothing could: it is kept whole.
    const restored = archive !== null && archive !== now?.epoch
    if (now?.collab) return void letGo('gone', null, restored ? 'restored' : 'deleted', restored).then(over)
    if ((why?.status === 401 || why?.status === 403) && unsent()) error = why.message
    reconnect()
  }
  /** The page is taken from the editor and parted with (page-aside.ts). False: this device's copy is still here, as it was. */
  async function letGo(next: DocPhase, theirs: Uint8Array | null, why: KeptWhy, whole = true, unsent = () => behind() || copy.dirty()) {
    leaving = true
    hangUp()
    setPhase(next)
    // The editor closes, and puts down what it was still holding (a word being composed).
    await new Promise((r) => setTimeout(r))
    part = () => partWith({ copy, doc, user: user.id, pageId, theirs, whole, unsent, personId: opts.personId, why })
    return part()
  }
  /** Parted with, or not: words that neither the copy nor the recovery list could take are in this document alone, and it stays until one of them does. */
  const over = (safe: boolean) => void (safe || !copy.behind() ? destroy() : keepTrying(connectionId, part).then(destroy))

  /**
   * The page starts over from the server: its state was made anew (a restore, a replacing import, a rebuilt cache), or another tab
   * of this browser has done so already (`theirs` is null): that one has kept what was stored, and this one keeps what it had not sent.
   */
  async function startOver(theirs: Uint8Array | null) {
    if (destroyed || leaving) return
    const safe = await (theirs ? letGo('loading', theirs, 'restored') : letGo('loading', null, 'restored', false, behind))
    if (!safe && !detached) copy.leaveAlone()
    over(safe)
    if (!detached) onReset()
  }
  function connect() {
    if (destroyed || leaving || source) return
    tried = Date.now()
    const sv = b64(Y.encodeStateVector(doc))
    source = new EventSource(`/api/v1/sync/doc/${encodeURIComponent(pageId)}?client=${encodeURIComponent(connectionId)}&sv=${encodeURIComponent(sv)}`)
    const hear = <T>(event: string, fn: (data: T) => void) => source!.addEventListener(event, (e) => fn(JSON.parse((e as MessageEvent).data)))
    hear<Init>('init', (data) => {
      sawServer(data.server ?? null)
      // Compared with all of this device's copy: a slow disk is waited for, then the server is asked again.
      if (copy.expected() && copy.read() === null) { hangUp(); void copy.loaded.then(connect); return }
      if (copy.epoch() !== data.epoch && (hasText() || (copy.epoch() && (copy.dirty() || !copy.read())))) return void startOver(fromB64(data.update))
      copy.setEpoch(data.epoch)
      Y.applyUpdate(doc, fromB64(data.update), 'server')
      if (data.awareness) applyAwarenessUpdate(awareness, fromB64(data.awareness), 'server')
      persistenceFailed = !!data.failed
      connected = met = true
      attempt = 0
      error = undefined
      typed.fresh()
      setPhase('ready')
      // Everything the server lacks, typed here at any time (also before a reload, or while the line was down).
      const missing = Y.encodeStateAsUpdate(doc, fromB64(data.stateVector))
      if (missing.length > 2) typed.owe(missing)
      // Tell the others who is here.
      if (awareness.getLocalState()) void pointer.send(doc.clientID)
      report()
      catchUp()
    })
    hear<{ failed: boolean }>('persistence', ({ failed }) => { persistenceFailed = failed; report() })
    hear<{ update: string }>('update', ({ update }) => Y.applyUpdate(doc, fromB64(update), 'server'))
    hear<{ update: string }>('awareness', ({ update }) => applyAwarenessUpdate(awareness, fromB64(update), 'server'))
    // The server's own word of what is wrong, before it ends the line.
    source.addEventListener('error', (e) => { try { error = JSON.parse((e as MessageEvent).data).error } catch { /* the line itself, below */ } })
    source.onerror = () => {
      if (destroyed || leaving) return
      const wasConnected = connected
      connected = false
      // Cut off, this copy no longer knows who else is here: their cursors and the "editing" chip go until the line is back.
      removeAwarenessStates(awareness, [...awareness.getStates().keys()].filter((id) => id !== doc.clientID), 'server')
      if (phase === 'loading') setPhase('offline-new')
      if (source?.readyState === EventSource.CLOSED) void askWhy()
      else if (!wasConnected) reconnect()
      else report()
    }
  }

  if (!opts.quiet) awareness.setLocalStateField('user', { name: user.name, color: user.color })
  const offVersion = subscribeUpdate(() => { if (writesAllowed()) void typed.send() })

  function hideCursor() {
    if (!connected || !awareness.getLocalState()) return
    removeAwarenessStates(awareness, [doc.clientID], 'local')
    void pointer.send(doc.clientID)
  }

  function destroy() {
    if (destroyed) return
    clearTimeout(retryTimer)
    offVersion()
    // The others stop seeing this cursor at once, not after the half-minute timeout.
    hideCursor()
    destroyed = true
    pointer.stop()
    // A last try for what waits, also when the tab is closing; the rest is in IndexedDB for the next visit.
    const rest = typed.stop()
    if (rest && connected) void post({ update: b64(rest) }, true).catch(() => {})
    source?.close(); awareness.destroy()
    closeCopy(connectionId, copy)
    doc.destroy()
    flushers.delete(handle)
    tell()
  }

  /** The editor is gone and the server has every word: the page is written, so that an undo pressed next finds them there, and this lets go. */
  async function finish() {
    if (connected && unwritten) await post({ flush: true }).catch(() => {})
    destroy()
  }
  /** The editor closes: saved text lets go; unsaved text keeps its line open until the server has it. */
  function release() {
    if (destroyed || detached) return
    detached = true
    if (leaving) return
    // Not with a line that broke: the page may be gone with a restore, and this copy the last there is. That is heard first.
    if ((connected || !met) && !typed.pending() && !checking && !copy.dirty() && !(copy.expected() && copy.read() === null)) return void finish()
    hideCursor()
    report()
    if (connected) catchUp()
  }

  const handle: DocHandle = {
    doc,
    awareness,
    phase: () => phase,
    pending: typed.pending,
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn) } },
    async flush(ms = 4000) {
      void typed.send()
      // Until the server has answered for everything, or cannot be asked without somebody.
      const now = await until(listeners, () => destroyed || !!trouble() || !writesAllowed() || !unsent(), ms)
      if (now && connected && !destroyed) await post({ flush: true }).then(() => { unwritten = false }, () => {})
    },
    destroy: release,
  }
  flushers.add(handle)
  return handle
}

/**
 * Pages typed on this device whose text the server has not confirmed (the tab was closed offline): opened quietly at the
 * start of the app, they send what they hold when the network allows, then let go.
 */
export function resumeDirtyDocs(user: { id: string; name: string; color: string }, pages = typedPages(user.id)) {
  for (const pageId of pages) openDoc(pageId, user, () => {}, { quiet: true }).destroy()
}

/** Every page here whose words may still be on their way: the open ones, and the closed ones until the server has their text. */
const flushers = new Set<DocHandle>()
/** All of them written now (before an undo or a rollback reads the archive), for at most `ms`. */
export async function flushDocs(ms = 4000) {
  await Promise.race([Promise.all([...flushers].map((h) => h.flush(ms))), new Promise((r) => setTimeout(r, ms))])
}
