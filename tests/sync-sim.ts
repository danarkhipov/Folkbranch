// A deterministic world for the sync engine: a fake clock, a network that drops, delays, repeats and cuts answers, and
// browsers that go offline, restart or lose their disk, all over the real server code (lib/sync-server) and database.
import type { Actor } from '../lib/ops/core'
import { createSyncEngine, type Clock, type Mutation, type PushResult, type SyncEngine } from '../lib/sync/engine'
import { memoryStore, type DurableStore } from '../lib/sync/store'
import { push } from '../lib/sync-server/push'

/** Timers that run only when the test moves time on. */
export function fakeClock(start = 1_800_000_000_000) {
  let now = start
  let seq = 0
  const timers = new Map<number, { at: number; fn: () => void }>()
  const clock: Clock = {
    now: () => now,
    setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { at: now + Math.max(0, ms), fn }); return id },
    clearTimeout: (h) => { timers.delete(h as number) },
  }
  /** Lets every promise that can settle settle. */
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)) }
  /** Moves time on by `ms`, running each timer when its moment comes. */
  async function advance(ms: number) {
    const end = now + ms
    for (;;) {
      await settle()
      const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0]
      if (!next) break
      timers.delete(next[0])
      now = Math.max(now, next[1].at)
      next[1].fn()
    }
    now = end
    await settle()
  }
  return { clock, advance, settle, pending: () => timers.size }
}

export interface Faults {
  /** The request never reaches the server. */
  drop?: number
  /** The server applies the batch, the answer is lost. */
  loseAnswer?: number
  /** The request reaches the server twice. */
  duplicate?: number
  /** The server dies halfway through the batch: the first part is applied, the answer is lost. */
  crashMidBatch?: number
  /** The server answers 503 with Retry-After. */
  busy?: number
}

/** A random source that a seed decides. */
export function seeded(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 }
}

export interface SimClient {
  name: string
  actor: Actor
  store: DurableStore
  engine: SyncEngine
  online: boolean
  /** Every change this browser made, in order. */
  made: Mutation[]
  results: Map<string, PushResult>
}

/** The network between browsers and the server, with faults drawn from `random`. */
export function network(random: () => number, faults: Faults, log: { applied: string[] }) {
  const roll = (p?: number) => !!p && random() < p
  return (actor: Actor, client: { online: boolean }) => ({
    async push(mutations: Mutation[]): Promise<PushResult[]> {
      if (!client.online) throw new Error('offline')
      if (roll(faults.drop)) throw new Error('network error')
      if (roll(faults.busy)) throw Object.assign(new Error('busy'), { status: 503, retryAfter: 1 })
      // What travels is JSON: nothing the browser holds is shared with the server by reference.
      const wire = JSON.parse(JSON.stringify(mutations)) as Mutation[]
      if (roll(faults.crashMidBatch) && wire.length > 1) {
        const part = wire.slice(0, Math.max(1, Math.floor(random() * wire.length)))
        const { results } = await push(actor, { clientId: 'sim', mutations: part })
        for (const r of results) if (r.status === 'applied') log.applied.push(r.id)
        throw new Error('server restarted')
      }
      let { results } = await push(actor, { clientId: 'sim', mutations: wire })
      for (const r of results) if (r.status === 'applied') log.applied.push(r.id)
      if (roll(faults.duplicate)) {
        results = (await push(actor, { clientId: 'sim', mutations: wire })).results
        for (const r of results) if (r.status === 'applied') log.applied.push(r.id)
      }
      if (roll(faults.loseAnswer)) throw new Error('answer lost')
      return JSON.parse(JSON.stringify(results))
    },
  })
}

export function makeClient(name: string, actor: Actor, clock: Clock, random: () => number, net: ReturnType<typeof network>, store: DurableStore = memoryStore()): SimClient {
  const c = { name, actor, store, online: true, made: [], results: new Map() } as unknown as SimClient
  const start = () => {
    c.engine = createSyncEngine({
      transport: net(actor, c),
      store: c.store,
      user: actor.userId,
      clock,
      random,
      online: () => c.online,
      onResult: (m, r) => c.results.set(m.id, r),
    })
    void c.engine.start()
  }
  start()
  Object.assign(c, {
    /** The tab is closed and opened again: only what the store kept survives. */
    restart() { c.engine.stop(); start() },
  })
  return c as SimClient & { restart: () => void }
}
