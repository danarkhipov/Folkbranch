// Browsers with several tabs, for the walk of tests/sync-tabs.test.ts: the app's own sync code, bundled once and started
// anew in every tab with that tab's own globals, over one localStorage and one IndexedDB a browser. Nothing happens by
// itself: timers, IndexedDB, the network and the lines to the server all wait in one queue, and a seeded choice says which
// goes next, so every order of steps can come up and the same seed gives the same walk. A tab can be killed between any two
// steps: nothing of it runs any more, and what it had not finished writing is undone, as in a browser.
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { forceCloseDatabase, IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import * as Y from 'yjs'

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any -- the innards of a fake database and of a bundle

export function seeded(seed: number) {
  let a = seed >>> 0
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  return { next, int: (n: number) => Math.floor(next() * n), chance: (p: number) => next() < p, pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] }
}
export type Random = ReturnType<typeof seeded>

/** The code of every tab, from this repository or from another version's folder (`root`). */
export async function bundleApp(root: string) {
  // Versions before 1.13 had no such file.
  const cache = existsSync(path.join(root, 'lib/sync/page-cache.ts'))
  const { outputFiles } = await build({
    stdin: { resolveDir: root, loader: 'ts', contents: `
      export * as Y from 'yjs'
      export * as provider from './lib/sync/doc-provider'
      export * as index from './lib/sync'
      export * as leaving from './lib/sign-out'
      export * as session from './lib/sync/session'
      ${cache ? "export * as cache from './lib/sync/page-cache'" : ''}
    ` },
    bundle: true, write: false, format: 'iife', globalName: 'App', platform: 'browser', target: 'es2022', logLevel: 'silent',
    tsconfigRaw: { compilerOptions: { paths: { '@/*': ['./*'] }, baseUrl: root } as Any }, nodePaths: [fileURLToPath(new URL('../../node_modules', import.meta.url))],
    alias: { '@': root }, define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_FOLKBRANCH_BUILD': '"sim"', 'process.env.NEXT_PUBLIC_DEMO_RENDER_WORKER_JS': '""' },
  })
  return outputFiles[0].text
}

const realImmediate = globalThis.setImmediate
/** Everything a step started and did not have to wait for has run. */
export const drain = () => new Promise<void>((r) => realImmediate(() => r()))

interface Task { at: number; run: () => void; tab?: Tab; dead?: boolean }

export class World {
  now = 1_800_000_000_000
  tasks: Task[] = []
  /** The steps of one database keep their order, for a browser tells a connection of a deletion after it was opened; two databases do not wait for each other. */
  private disk = new Map<string, Task[]>()
  private lane = ''
  random: Random
  private steps = 0
  /** A disk that takes its time, ms a step. */
  slowDisk = 0
  constructor(random: Random) { this.random = random }
  /** Steps asked of the disk while it was slow are still to come. */
  diskBehind() { return [...this.disk.values()].some((l) => (l.at(-1)?.at ?? 0) > this.now + 50) }
  /** What a browser is asked of one database here goes into that one's order. */
  within<T>(lane: string, ask: () => T): T { const was = this.lane; this.lane = lane; try { return ask() } finally { this.lane = was } }
  later(run: () => void, ms = 0, tab?: Tab): Task { const t = { at: this.now + ms, run, tab }; this.tasks.push(t); return t }
  /** One waiting thing happens: any that is due. False when nothing waits within `ms`. */
  async step(ms = Infinity) {
    this.tasks = this.tasks.filter((t) => !t.dead && !t.tab?.dead)
    const awake = this.tasks.filter((t) => !t.tab?.frozen)
    const waiting = [...[...this.disk.values()].map((l) => l[0]), ...awake]
    if (!waiting.length) return false
    let due = waiting.filter((t) => t.at <= this.now)
    if (!due.length) {
      const next = Math.min(...waiting.map((t) => t.at))
      if (next - this.now > ms) return false
      this.now = next
      due = waiting.filter((t) => t.at <= this.now)
    }
    const task = this.random.pick(due)
    const [lane, steps] = [...this.disk].find(([, l]) => l[0] === task) ?? ['']
    if (steps) { steps.shift(); if (!steps.length) this.disk.delete(lane) } else this.tasks.splice(this.tasks.indexOf(task), 1)
    this.within(lane, task.run)
    await drain()
    if (++this.steps > 150_000) throw new Error('the walk never comes to rest')
    return true
  }
  /** Time passes. */
  async pass(ms: number, each?: () => void) {
    const end = this.now + ms
    while (await this.step(end - this.now)) each?.()
    this.now = Math.max(this.now, end)
  }
  /** While the world runs, the fake IndexedDB's own steps wait in the same queue. */
  start() {
    // A promise of a tab that nobody hears is that tab's business, as in a browser.
    this.hearers = process.listeners('unhandledRejection')
    process.removeAllListeners('unhandledRejection')
    process.on('unhandledRejection', (e) => { this.unheard.push(e) })
    globalThis.setImmediate = ((fn: () => void) => { const l = this.disk.get(this.lane) ?? []; this.disk.set(this.lane, l); l.push({ at: Math.max(this.now + 1 + (this.slowDisk ? this.random.int(this.slowDisk) : 0), l.at(-1)?.at ?? 0), run: fn }) }) as Any
  }
  async stop() {
    globalThis.setImmediate = realImmediate
    await drain()
    process.removeAllListeners('unhandledRejection')
    for (const h of this.hearers) process.on('unhandledRejection', h as Any)
  }
  private hearers: unknown[] = []
  unheard: unknown[] = []
}

/** One browser: what its tabs share. */
export class Device {
  world: World
  name: string
  idb = new IDBFactory()
  data = new Map<string, string>()
  tabs: Tab[] = []
  /** Who the session cookie is of. */
  session: string | null = null
  offline = false
  /** The disk takes no more. */
  diskFull = false
  /** Nearly full: a record longer than this is refused, a shorter one still goes in. */
  room = Infinity
  /** One transaction in ten is given up by the browser itself. */
  flaky = false
  /** localStorage takes no more. */
  marksFull = false
  /** Web Locks: only on https and localhost. */
  locks: Map<string, { mode: string; tab: Tab }[]> | null
  channels = new Set<{ name: string; tab: Tab; onmessage: ((e: { data: unknown }) => void) | null }>()
  constructor(world: World, name: string, withLocks: boolean) { this.world = world; this.name = name; this.locks = withLocks ? new Map() : null }

  storage() {
    const { data } = this
    const s = {
      get length() { return data.size },
      key: (i: number) => [...data.keys()][i] ?? null,
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { if (this.marksFull && String(v).length > (data.get(k)?.length ?? -1)) throw new DOMException('full', 'QuotaExceededError'); data.set(k, String(v)) },
      removeItem: (k: string) => void data.delete(k),
    }
    return new Proxy(s, { ownKeys: () => [...data.keys()], getOwnPropertyDescriptor: (_t, k) => (data.has(String(k)) ? { enumerable: true, configurable: true, value: data.get(String(k)) } : undefined) })
  }
  /** What a store of a database holds now. */
  private records(db: string, store: string): Any[] {
    return [...((this.idb as Any)._databases.get(db)?.rawObjectStores.get(store)?.records.values() ?? [])].map((r: Any) => r.value)
  }
  databases(): string[] { return [...(this.idb as Any)._databases.keys()] }
  private read = new Map<string, { updates: unknown[]; text: string }>()
  /** The words of the page copies kept here, by account. */
  pageCopies(user?: string) {
    return this.databases().filter((d) => d.startsWith(`fb-page:${user ?? ''}`)).map((d) => {
      const updates = this.records(d, 'updates'), was = this.read.get(d)
      if (was && was.updates.length === updates.length && was.updates.at(-1) === updates.at(-1)) return { db: d, text: was.text }
      const doc = new Y.Doc()
      for (const u of updates) Y.applyUpdate(doc, u)
      const text = textIn(doc)
      this.read.set(d, { updates, text })
      return { db: d, text }
    })
  }
  /** A page's copy as v1.12.0 leaves it: y-indexeddb's updates, no notes beside them, and its marks. Before the world starts. */
  async earlierCopy(user: string, page: string, epoch: string, updates: Uint8Array[], unsent: boolean) {
    const name = `fb-page:${user}:${page}`
    await new Promise<void>((done, fail) => {
      const r = this.idb.open(name, 1)
      r.onupgradeneeded = () => { r.result.createObjectStore('updates', { autoIncrement: true }); r.result.createObjectStore('custom') }
      r.onerror = fail
      r.onsuccess = () => { const tx = r.result.transaction('updates', 'readwrite'); for (const u of updates) tx.objectStore('updates').add(u); tx.oncomplete = () => { r.result.close(); done() } }
    })
    this.data.set(`${name}:epoch`, epoch)
    if (unsent) this.data.set(`${name}:dirty`, '1')
  }
  recovery(user: string): string { return this.records(`folkbranch-sync:${user}`, 'recovery').join('\n') }
}
export const textIn = (doc: Any) => `${doc.getText('title').toString()}\n${doc.getXmlFragment('blocks').toString()}`

export class Tab {
  dead = false
  /** Kept in the background, where the browser lets nothing of it run. */
  frozen = false
  frozenAt: number | null = null
  /** The person pressed Sign out here: there is nothing to type into any more. */
  leaving = false
  /** Something was on its way to the disk when the tab went. */
  wasWriting = new Set<string>()
  device: Device
  world: World
  user: string
  app: Any
  /** The page on the screen, as components/editor/page-editor.tsx holds it. */
  view: { page: string; handle: Any } | null = null
  /** Every opening of a page in this tab. */
  handles: Any[] = []
  /** Which page each of them is. */
  pageOf = new Map<Any, string>()
  private requests = new Set<Any>()
  private transactions = new Set<Any>()
  private connections = new Set<Any>()
  private opening = new Set<Any>()
  lines = new Set<{ close: () => void }>()
  listeners = new Map<string, ((e: Any) => void)[]>()

  constructor(device: Device, user: string, code: string, net: Net) {
    this.device = device; this.world = device.world; this.user = user
    const { world } = this
    const { random } = world
    const mark = (task: Task | undefined) => { if (task) task.dead = true }
    const every = (fn: () => void, ms: number): Any => { const t = { stop: false, task: undefined as Task | undefined }; const go = () => { t.task = world.later(() => { fn(); if (!t.stop) go() }, Math.max(1, ms), this) }; go(); return t }
    const listen = (type: string, fn: (e: Any) => void) => { this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]) }
    const navigator = Object.defineProperty({ locks: device.locks ? this.lockManager() : undefined }, 'onLine', { get: () => !device.offline })
    class VirtualDate extends Date { constructor(...a: Any[]) { if (a.length) super(...(a as [])); else super(world.now) } static override now() { return world.now } }
    const events = this.eventSource(net)
    const signals = ({ timeout: (ms: number) => { const c = new AbortController(); world.later(() => c.abort(new DOMException('timeout', 'TimeoutError')), ms, this); return c.signal }, any: AbortSignal.any.bind(AbortSignal) })
    const window: Any = { fetch: (url: string, init?: Any) => net.fetch(this, String(url), init ?? {}), addEventListener: listen, removeEventListener: () => {}, dispatchEvent: () => true }
    const globals: Record<string, unknown> = {
      window, navigator, Date: VirtualDate, EventSource: events, AbortSignal: signals,
      fetch: (...a: Any[]) => window.fetch(...a),
      document: { hidden: false, visibilityState: 'visible', addEventListener: listen, removeEventListener: () => {} },
      localStorage: device.storage(), indexedDB: this.indexedDB(), IDBKeyRange,
      location: Object.defineProperty({ origin: 'http://sim', pathname: '/', reload: () => {} }, 'href', { get: () => 'http://sim/', set: () => { world.later(() => this.kill(), 0) } }),
      BroadcastChannel: this.channelClass(),
      setTimeout: (fn: () => void, ms = 0) => world.later(fn, Math.max(1, ms), this), clearTimeout: mark,
      setInterval: every, clearInterval: (t: Any) => { if (t) { t.stop = true; mark(t.task) } },
      Math: Object.create(null, { ...Object.getOwnPropertyDescriptors(Math), random: { value: random.next } }),
      crypto: { randomUUID: () => Array.from({ length: 4 }, () => random.int(2 ** 32).toString(16).padStart(8, '0')).join('-'), getRandomValues: (a: Any) => { for (let i = 0; i < a.length; i++) a[i] = random.int(2 ** 32); return a }, subtle: {} },
      console: { ...console, warn: () => {}, log: () => {}, error: () => {} },
    }
    this.app = new Function(...Object.keys(globals), `${code}\nreturn App`)(...Object.values(globals))
    device.tabs.push(this)
  }

  /** The tab goes without a word: a crash, a phone out of memory. Unfinished writes are undone. */
  kill() {
    if (this.dead) return
    this.wasWriting = this.writes()
    this.dead = true
    for (const r of [...this.requests, ...this.transactions]) for (const h of ['onsuccess', 'onerror', 'oncomplete', 'onabort', 'onblocked', 'onupgradeneeded']) r[h] = null
    // A database this tab was only making is not made; one it was opening is let go.
    for (const r of this.opening) if (r.readyState !== 'done') { r.onupgradeneeded = () => r.transaction.abort(); r.onsuccess = () => r.result?.close() }
    for (const tx of this.transactions) if (tx._state !== 'finished' && tx._state !== 'committing') { try { this.world.within(this.lane(tx.db.name), () => tx.abort()) } catch { /* over by itself */ } }
    for (const db of this.connections) { for (const h of ['onversionchange', 'onclose', 'onabort', 'onerror']) db[h] = null; try { this.world.within(this.lane(db.name), () => db.close()) } catch { /* closed */ } }
    for (const l of [...this.lines]) l.close()
    for (const c of [...this.device.channels]) if (c.tab === this) this.device.channels.delete(c)
    if (this.device.locks) for (const [name, held] of this.device.locks) this.device.locks.set(name, held.filter((h) => h.tab !== this))
    this.device.tabs = this.device.tabs.filter((t) => t !== this)
    this.view = null
  }
  /** The browser takes its connections away, as Safari does from a tablet that slept. */
  sleep() { for (const db of this.connections) if (!db._closed && !db._closePending) this.world.within(this.lane(db.name), () => forceCloseDatabase(db)) }
  private lane(db: string) { return `${this.device.name} ${db}` }
  fire(type: string) { for (const fn of this.listeners.get(type) ?? []) fn({ type, preventDefault() {} }) }
  /** Whether something of this tab is still on its way to the disk. */
  writing() { return this.writes().size > 0 }
  /** The databases it is writing into, or is opening to. */
  writes() { return new Set<string>([...[...this.transactions].filter((tx) => tx._state !== 'finished' && tx.mode !== 'readonly').map((tx) => tx.db.name), ...[...this.names].filter(([r]) => r.readyState !== 'done').map(([, name]) => name)]) }
  private names = new Map<Any, string>()

  /** The pages of which the person reads that something typed there is in this tab alone; `all`: those with anything unsent. */
  saysUnkept(all = false): string[] {
    return [...this.app.session.session.docs].filter(([, d]: Any) => d.pending && (all || !d.kept)).flatMap(([opening]: Any) => { const h = this.handles.find((x) => String(opening).endsWith(`-${x.doc.clientID}`)); return h ? [this.pageOf.get(h)!] : [] })
  }
  open(page: string, personId = 'someone') {
    const at = { page, handle: null as Any }
    this.view = at
    const start = () => { at.handle = this.app.provider.openDoc(page, { id: this.user, name: this.user, color: '#abc' }, () => { if (this.view === at && !this.dead) start() }, { personId }); this.handles.push(at.handle); this.pageOf.set(at.handle, page) }
    start()
  }
  close() { this.view?.handle.destroy(); this.view = null }
  /** The words on the screen; nothing while the page is being read. */
  shown() { return this.view && this.view.handle.phase() === 'ready' ? textIn(this.view.handle.doc) : null }
  type(word: string, where: 'body' | 'title') {
    if (this.shown() === null || this.leaving) return false
    const { doc } = this.view!.handle, { Y: Own } = this.app
    doc.transact(() => {
      if (where === 'title') { const t = doc.getText('title'); t.insert(t.length, ` ${word}`); return }
      const p = new Own.XmlElement('paragraph')
      p.insert(0, [new Own.XmlText(word)])
      const f = doc.getXmlFragment('blocks')
      f.insert(f.length, [p])
    })
    return true
  }

  private indexedDB() {
    const { device, world } = this
    const tried = new WeakSet<Any>()
    const track = <T>(r: T): T => { this.requests.add(r); return r }
    const watched = (store: Any, tx: Any) => new Proxy(store, { get: (s, k) => {
      const v = s[k]
      if (typeof v !== 'function') return v
      return (...a: Any[]) => {
        const r = v.apply(s, a)
        if (r && typeof r === 'object' && 'readyState' in r) {
          track(r)
          // A full disk says so when the transaction ends, not when the write is asked for.
          if (k === 'add' || k === 'put') r.addEventListener('success', () => { if ((device.diskFull || (a[0]?.length ?? 0) > device.room) && tx._state !== 'finished') tx._abort('QuotaExceededError') })
          if (device.flaky && !tried.has(tx)) { tried.add(tx); if (world.random.chance(0.1)) r.addEventListener('success', () => { if (tx._state !== 'finished') tx._abort('AbortError') }) }
        }
        return r
      }
    } })
    const adopt = (db: Any) => {
      if (this.connections.has(db)) return
      this.connections.add(db)
      const begin = db.transaction.bind(db)
      db.transaction = (...a: Any[]) => {
        const tx = world.within(this.lane(db.name), () => begin(...a))
        this.transactions.add(tx)
        // Written, and heard of a moment later, or much later: other tabs live on in between.
        Object.defineProperty(tx, 'oncomplete', { get: () => null, set: (fn) => { if (fn) tx.addEventListener('complete', (e: Any) => world.later(() => fn(e), world.random.chance(0.2) ? world.random.int(400) : world.random.int(3), this)) } })
        // fake-indexeddb lets those behind a transaction go on only when it had begun.
        tx.addEventListener('abort', () => db._rawDatabase.processTransactions())
        const store = tx.objectStore.bind(tx)
        tx.objectStore = (name: string) => watched(store(name), tx)
        return tx
      }
    }
    // The database is gone at one moment, and this tab hears of it at another: other tabs may have made it anew in between.
    const heard = (r: Any) => {
      const told: Any = { onsuccess: null, onerror: null, onblocked: null }
      for (const type of ['success', 'error', 'blocked']) r.addEventListener(type, () => this.world.later(() => { told.error = r.error; told[`on${type}`]?.({ type, target: told }) }, 0, this))
      return told
    }
    const asked = (r: Any) => { for (const e of ['upgradeneeded', 'success']) r.addEventListener(e, () => { if (r.result?.transaction) adopt(r.result) }); return track(r) }
    return { open: (name: string, v?: number) => { const r = asked(world.within(this.lane(name), () => device.idb.open(name, v))); this.opening.add(r); this.names.set(r, name); return r }, deleteDatabase: (name: string) => { const r = track(world.within(this.lane(name), () => device.idb.deleteDatabase(name))); this.names.set(r, name); return heard(r) }, databases: () => device.idb.databases() }
  }

  private lockManager() {
    const { device, world } = this
    const held = (name: string) => device.locks!.get(name) ?? []
    return { request: (name: string, opts: Any, fn?: Any) => {
      const run = fn ?? opts, mode = fn ? opts.mode ?? 'exclusive' : 'exclusive', ifAvailable = !!fn && opts.ifAvailable
      return new Promise((resolve, reject) => {
        const ask = () => world.later(() => {
          const free = mode === 'shared' ? !held(name).some((h) => h.mode === 'exclusive') : !held(name).length
          if (!free && !ifAvailable) { world.later(ask, 5, this); return }
          const lock = free ? { mode, tab: this as Tab } : null
          if (lock) device.locks!.set(name, [...held(name), lock])
          const over = () => device.locks!.set(name, held(name).filter((h) => h !== lock))
          Promise.resolve().then(() => run(lock)).then((v) => { over(); resolve(v) }, (e) => { over(); reject(e) })
        }, 0, this)
        ask()
      })
    } }
  }

  private channelClass() {
    const tab = this // eslint-disable-line @typescript-eslint/no-this-alias -- read inside another class
    return class { name: string; tab = tab; onmessage: Any = null
      constructor(name: string) { this.name = name; tab.device.channels.add(this) }
      postMessage(data: unknown) { for (const c of tab.device.channels) if (c !== this && c.name === this.name) tab.world.later(() => c.onmessage?.({ data }), 0, c.tab) }
      close() { tab.device.channels.delete(this) }
    }
  }

  private eventSource(net: Net) {
    const tab = this // eslint-disable-line @typescript-eslint/no-this-alias -- read inside another class
    return class { static CLOSED = 2; readyState = 0; onerror: Any = null; events = new Map<string, Any[]>(); url: string
      constructor(url: string) { this.url = url; tab.lines.add(this); net.listen(tab, this) }
      addEventListener(type: string, fn: Any) { this.events.set(type, [...(this.events.get(type) ?? []), fn]) }
      say(type: string, data: unknown) { if (this.readyState !== 2 && !tab.dead) for (const fn of this.events.get(type) ?? []) fn({ data: JSON.stringify(data) }) }
      close() { this.readyState = 2; tab.lines.delete(this); net.gone(this) }
    }
  }
}

export interface Net {
  fetch(tab: Tab, url: string, init: Any): Promise<Response>
  listen(tab: Tab, line: Any): void
  gone(line: Any): void
}
