/**
 * The outbox: every change to a card, a relationship line, a relation or the chart that the app makes goes through here.
 *
 *  1. A change is written to the local store BEFORE anything is sent. A crash, a closed tab or a lost network costs nothing:
 *     the next start finds it and sends it.
 *  2. Changes are sent in the order they were made, in batches, with an id each. The server applies each once (it keeps a
 *     receipt), so a change sent twice, because an answer was lost, is not made twice.
 *  3. A failure that may pass is retried by itself (lib/sync/retry.ts); a refusal or a conflict holds that change, and only the
 *     later changes to the same record, until the person decides. Nothing is dropped without the person: a change they discard
 *     is still kept in the recovery list until they clear it.
 *
 * No React and no browser here: the clock, the store and the network come in from outside, so tests and the simulation
 * (tests/sync-sim.test.ts) run it with a fake clock and a faulty network.
 */
import { classify, retryDelay, stalled, type SaveFailure } from './retry'
import { OUTBOX_SCHEMA } from './protocol'
import type { DurableStore } from './store'

export interface Mutation {
  /** The idempotency key: unique per change, kept by the server's receipt. */
  id: string
  entity: string
  op: string
  /** The record this change is about (`person:<id>`): later changes to it wait behind one that is held. */
  key: string
  payload: Record<string, unknown>
  user: string
  at: number
  /** A record this change makes under a name the page chose (`tmp_...`); later changes may use that name. */
  tempId?: string
  /** The outbox schema it was written in (lib/sync/outbox-schema.ts); none for the first sync engine's records. */
  schema?: number
  /** Until this moment the screen that made the change waits for its answer: a refusal before then is shown there and not held. */
  interactiveUntil?: number
  /** Set while the change waits for the person: why it was refused or what it conflicts with. */
  held?: { kind: 'rejected' | 'conflict'; status?: number; reason: string; delete?: boolean; deleted?: { historyId: string; by: string } }
}

export type PushStatus = 'applied' | 'duplicate' | 'rejected' | 'conflict' | 'blocked'
export interface PushResult {
  id: string
  status: PushStatus
  result?: unknown
  error?: string
  httpStatus?: number
  /** Fields this change wrote over a value someone else had set meanwhile (last writer wins), with who that was. */
  overwrote?: { field: string; theirs: unknown; by: string | null }[]
  historyId?: string | null
  realId?: string
  /** Items of a list this change removed that someone changed meanwhile, so they were kept: the person decides. */
  kept?: { field: string; id: string }[]
  /** A delete not applied because the record changed since the page looked: the person decides. */
  conflict?: 'delete'
  /** A change to a record someone deleted: who, and the history entry whose undo brings it back. */
  deleted?: { historyId: string; by: string }
}

export interface Transport {
  /** Sends a batch; resolves with one result per change, or throws `{ status?, retryAfter? }` when the whole request failed. */
  push(mutations: Mutation[], signal: AbortSignal): Promise<PushResult[]>
}

export interface Clock {
  now(): number
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
}

/** `paused`: this page and the server are of versions that may not write to each other; everything is kept until that ends. */
export type SyncPhase = 'idle' | 'saving' | 'offline' | 'retrying' | 'stalled' | 'auth' | 'conflict' | 'error' | 'paused'
export interface SyncStatus {
  phase: SyncPhase
  /** Changes not on the server yet, the held ones included. */
  pending: number
  held: number
  lastSavedAt: number | null
  /** When the next try is due, while retrying. */
  retryAt?: number
  /** False when the browser refused to keep the outbox on disk: closing the tab would lose what is pending. */
  durable: boolean
}

export interface RecoveryEntry { key: string; value: unknown }

export interface EngineOptions {
  transport: Transport
  store: DurableStore
  user: string
  clock?: Clock
  random?: () => number
  /** Whether the browser believes it is online. */
  online?: () => boolean
  /** Whether this page may write to this server now (lib/sync/version.ts); while not, changes wait and are kept. */
  canSend?: () => boolean
  /** Runs before the outbox is first read: an older outbox is brought up to date, a newer one refused (lib/sync/outbox-schema.ts). */
  prepare?: () => Promise<'ok' | 'newer'>
  newId?: () => string
  /** Most changes in one request. */
  batch?: number
  /** A request with no answer after this long is given up and tried again, ms. */
  timeout?: number
  /** A pause after a change before sending, so a burst goes as one request, ms. */
  delay?: number
  onResult?: (m: Mutation, r: PushResult) => void
  /** The server answered `restored` (410): the archive was restored or replaced since this page last heard from it. What was waiting is kept aside first; this runs after. */
  onRestored?: (kept: number) => void
}

const realClock: Clock = { now: () => Date.now(), setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) }

export function isMutation(v: unknown): v is Mutation {
  const m = v as Mutation
  return !!m && typeof m === 'object' && typeof m.id === 'string' && typeof m.entity === 'string' && typeof m.op === 'string' && typeof m.key === 'string'
    && !!m.payload && typeof m.payload === 'object' && !Array.isArray(m.payload) && typeof m.at === 'number' && typeof m.user === 'string'
}

const uuid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`)

export function createSyncEngine(o: EngineOptions) {
  const clock = o.clock ?? realClock
  const random = o.random ?? Math.random
  const batchSize = o.batch ?? 50
  const timeout = o.timeout ?? 30000
  const delay = o.delay ?? 150
  const online = o.online ?? (() => true)
  const newId = o.newId ?? uuid
  const canSend = o.canSend ?? (() => true)
  /** The outbox on this device was written by a newer version of the app: this page neither reads, sends nor deletes it. */
  let frozen = false

  /** In the order made. */
  let queue: Mutation[] = []
  /** The changes of the request on its way: one of them can no longer be taken back without the server. */
  let inFlight = new Set<string>()
  /** Changes still being written to the store: nothing goes to the network before it is kept. */
  const writing = new Set<string>()
  let started: Promise<void> | null = null
  let sending = false
  let attempt = 0
  let failure: 'transient' | 'auth' | 'upgrade' | null = null
  let retryAt: number | undefined
  let timer: unknown
  let lastSavedAt: number | null = null
  let current: AbortController | undefined
  const listeners = new Set<() => void>()
  const waiters = new Map<string, ((r: PushResult) => void)[]>()
  let status: SyncStatus = { phase: 'idle', pending: 0, held: 0, lastSavedAt: null, durable: true }

  const compute = (): SyncStatus => {
    const held = queue.filter((m) => m.held)
    const pending = queue.length
    const base = { pending, held: held.length, lastSavedAt, durable: o.store.durable() || !pending }
    if (held.some((m) => m.held!.kind === 'conflict')) return { ...base, phase: 'conflict' }
    if (held.length) return { ...base, phase: 'error' }
    if (failure === 'auth' && pending) return { ...base, phase: 'auth' }
    if (!pending) return { ...base, phase: 'idle' }
    if (frozen || failure === 'upgrade' || !canSend()) return { ...base, phase: 'paused' }
    if (!online()) return { ...base, phase: 'offline' }
    if (failure === 'transient') return { ...base, phase: stalled(attempt) ? 'stalled' : 'retrying', retryAt }
    return { ...base, phase: 'saving' }
  }
  const emit = () => {
    const next = compute()
    if (JSON.stringify(next) === JSON.stringify(status)) return
    status = next
    listeners.forEach((l) => l())
  }
  const settle = (id: string, r: PushResult) => { const w = waiters.get(id); waiters.delete(id); w?.forEach((f) => f(r)) }

  const schedule = (ms: number) => {
    if (timer !== undefined) clock.clearTimeout(timer)
    timer = clock.setTimeout(() => { timer = undefined; void send() }, ms)
  }

  /** Changes that may go now: not held, and not behind a held change to the same record. */
  const ready = () => {
    const blocked = new Set<string>()
    const out: Mutation[] = []
    for (const m of queue) {
      if (m.held || writing.has(m.id) || blocked.has(m.key)) { blocked.add(m.key); continue }
      out.push(m)
      if (out.length >= batchSize) break
    }
    return out
  }

  async function drop(m: Mutation) {
    queue = queue.filter((x) => x.id !== m.id)
    await o.store.delete('outbox', m.id)
  }

  async function setAsideRestored() {
    // A change still being written to the store was made a moment ago, on this screen: it goes on with the next send.
    const gone = queue.filter((m) => !writing.has(m.id))
    for (const m of gone) {
      await o.store.put('recovery', `restored:${m.id}`, { reason: 'restored', value: m, at: clock.now() })
      await drop(m)
      settle(m.id, { id: m.id, status: 'rejected', error: 'restored' })
    }
    o.onRestored?.(gone.length)
  }

  async function send(): Promise<void> {
    await start()
    // A session that ended waits for the person (flush or retry clears it): trying blindly would only fail again.
    if (sending || failure === 'auth' || frozen) { emit(); return }
    if (!canSend()) { emit(); return }
    const batch = ready()
    if (!batch.length) { emit(); return }
    if (!online()) { emit(); return }
    sending = true
    inFlight = new Set(batch.map((m) => m.id))
    emit()
    const ac = new AbortController()
    current = ac
    const cut = clock.setTimeout(() => ac.abort(), timeout)
    let results: PushResult[]
    try {
      results = await o.transport.push(batch, ac.signal)
    } catch (e) {
      clock.clearTimeout(cut)
      current = undefined
      sending = false
      inFlight = new Set()
      // The archive was restored or replaced while this page was away: nothing waiting was made against it. It is all kept aside for
      // the person (the recovery list, never applied on top, never dropped), and the page starts over from the server.
      if ((e as { code?: string }).code === 'restored') { await setAsideRestored(); attempt = 0; failure = null; retryAt = undefined; emit(); return }
      const why = classify(e)
      if (why === 'auth') { failure = 'auth'; emit(); return }
      // The server takes no writes from this version: kept, and sent when the versions agree again (flush clears it).
      if (why === 'upgrade') { failure = 'upgrade'; emit(); return }
      // A refusal of the whole request (a 400 or 403 for the batch) is not about one change: it is tried again like a failure that may pass, slowly.
      attempt++
      failure = 'transient'
      const wait = retryDelay(attempt, { retryAfter: (e as SaveFailure).retryAfter, random })
      retryAt = clock.now() + wait
      schedule(wait)
      emit()
      return
    }
    clock.clearTimeout(cut)
    current = undefined
    attempt = 0
    failure = null
    retryAt = undefined
    const byId = new Map(results.map((r) => [r.id, r]))
    for (const m of batch) {
      const r = byId.get(m.id)
      // No answer for it (a server of another version, a cut answer): it stays and goes again.
      if (!r || r.status === 'blocked') continue
      if (r.status === 'applied' || r.status === 'duplicate') {
        await drop(m)
        lastSavedAt = clock.now()
        // Later changes that named a record this one made by a temporary name now name it by its id.
        if (m.tempId && r.realId) for (const later of queue) later.payload = swapId(later.payload, m.tempId, r.realId) as Record<string, unknown>
      } else if (m.interactiveUntil && clock.now() <= m.interactiveUntil) {
        // The screen that made it is still waiting: it shows the refusal where the person is, with what they typed still there.
        await drop(m)
      } else {
        m.held = { kind: r.status === 'conflict' ? 'conflict' : 'rejected', status: r.httpStatus, reason: r.error ?? '', ...(r.conflict === 'delete' ? { delete: true } : {}), ...(r.deleted ? { deleted: r.deleted } : {}) }
        await o.store.put('outbox', m.id, m)
      }
      o.onResult?.(m, r)
      settle(m.id, r)
    }
    sending = false
    inFlight = new Set()
    emit()
    // More waiting (made during the request, or past the batch size).
    if (ready().length) schedule(0)
  }

  function start() {
    return (started ??= (async () => {
      if (o.prepare && (await o.prepare().catch(() => 'ok' as const)) === 'newer') { frozen = true; emit(); return }
      const kept = await o.store.all('outbox')
      const good: Mutation[] = []
      for (const { key, value } of kept) {
        // Written by a newer version of the app (another tab): left exactly as it is.
        if (isMutation(value) && (value.schema ?? 1) > OUTBOX_SCHEMA) continue
        if (isMutation(value) && value.user === o.user) good.push(value)
        else if (!isMutation(value)) {
          // Unreadable: kept apart for the person, never dropped, never sent.
          await o.store.put('recovery', `unreadable:${key}`, { reason: 'unreadable', value, at: clock.now() })
          await o.store.delete('outbox', key)
        }
      }
      good.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
      // Made in this tab before the store answered: after what was kept, in their own order.
      queue = [...good.filter((g) => !queue.some((q) => q.id === g.id)), ...queue]
      emit()
      if (ready().length) schedule(0)
    })())
  }

  const engine = {
    /** Starts: reads what an earlier visit left unsent, and sends it. */
    start,
    /**
     * Records a change and sends it soon. Resolves once it is kept (on disk, or in memory when the browser refuses), never
     * waiting for the network; `saved` resolves when the server has answered for it.
     */
    async mutate(entity: string, op: string, payload: Record<string, unknown>, opts: { key: string; tempId?: string; waitMs?: number }) {
      const m: Mutation = { id: newId(), schema: OUTBOX_SCHEMA, entity, op, key: opts.key, payload, user: o.user, at: clock.now(), ...(opts.tempId ? { tempId: opts.tempId } : {}), ...(opts.waitMs ? { interactiveUntil: clock.now() + opts.waitMs } : {}) }
      const saved = new Promise<PushResult>((r) => { const list = waiters.get(m.id) ?? []; list.push(r); waiters.set(m.id, list) })
      writing.add(m.id)
      queue.push(m)
      emit()
      try { await o.store.put('outbox', m.id, m) } finally { writing.delete(m.id) }
      emit()
      schedule(delay)
      return { id: m.id, saved }
    },
    /** Sends now: the network returned, the tab was shown, or the person pressed Retry. */
    flush() { if (failure === 'auth' || failure === 'upgrade') failure = null; void send() },
    /** Tries the held changes again, as they are (after the person fixed what was wrong, or the record came back). */
    async retry(id?: string, opts: { force?: boolean } = {}) {
      for (const m of queue) if (m.held && (!id || m.id === id)) {
        // "Delete anyway": the delete goes, whatever changed since (a new change id: the refused one has no receipt to collide with).
        if (opts.force && m.held.delete) m.payload = { ...m.payload, force: true }
        delete m.held
        await o.store.put('outbox', m.id, m)
      }
      failure = null
      attempt = 0
      emit()
      void send()
    },
    /** Takes a held change out of the outbox at the person's word; it stays in the recovery list until they clear that. */
    /**
     * Takes back a change the server has not seen yet (an Undo pressed while it waits): it leaves the outbox and is never sent.
     * False when it is already on its way or applied: then it is taken back through the history, like any applied change.
     */
    async cancel(id: string) {
      const m = queue.find((x) => x.id === id)
      if (!m || inFlight.has(id) || writing.has(id)) return false
      await drop(m)
      settle(id, { id, status: 'rejected', error: 'cancelled' })
      emit()
      return true
    },
    async discard(id: string) {
      const m = queue.find((x) => x.id === id)
      if (!m) return
      await o.store.put('recovery', `discarded:${m.id}`, { reason: 'discarded', value: m, at: clock.now() })
      await drop(m)
      settle(m.id, { id: m.id, status: 'rejected', error: 'discarded' })
      emit()
      if (ready().length) schedule(0)
    },
    /** Resolves when nothing is waiting to be sent that could go now, or after `ms`. */
    async settled(ms = 4000) {
      await start()
      const deadline = clock.now() + ms
      engine.flush()
      while (ready().length && clock.now() < deadline) await new Promise<void>((r) => { const off = engine.subscribe(() => { off(); r() }); clock.setTimeout(() => { off(); r() }, 100) })
    },
    status: () => status,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn) } },
    /** What is not on the server yet, in order: the screen shows it over what the server sent (lib/sync/overlay.ts). */
    pending: () => queue.filter((m) => !m.held),
    held: () => queue.filter((m) => m.held),
    all: () => [...queue],
    recovery: () => o.store.all<{ reason: string; value: unknown; at: number }>('recovery'),
    clearRecovery: (key: string) => o.store.delete('recovery', key),
    /** Keeps something aside for the person (a page's own copy that could not be merged): listed in Settings, never sent. */
    keepAside: (key: string, reason: string, value: unknown) => o.store.put('recovery', key, { reason, value, at: clock.now() }),
    /** Stops timers and the request in flight; for tests and a sign-out. */
    stop() { if (timer !== undefined) clock.clearTimeout(timer); timer = undefined; current?.abort() },
  }
  return engine
}
export type SyncEngine = ReturnType<typeof createSyncEngine>

/** Replaces a temporary id wherever it sits in a change's payload. */
export function swapId(value: unknown, from: string, to: string): unknown {
  if (value === from) return to
  if (Array.isArray(value)) return value.map((v) => swapId(v, from, to))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swapId(v, from, to)]))
  return value
}
