/**
 * The outbox kept in this browser outlives the app's version: a change typed offline before an update is sent by the new page.
 * Its shape is versioned (`OUTBOX_SCHEMA`, kept in the store's `meta` as `schema`) and brought forward here, one step at a time,
 * before the new page reads it. Every step is a pure function, tested on records written by the older version. A record a step
 * cannot carry over is moved, as it was, to the recovery list (Settings > Data and backups), never dropped.
 *
 * Never backwards: a page whose code is older than the outbox it finds (another tab already updated it) does not read, send or
 * delete anything in it; it says it must be reloaded. Two tabs of one version migrate once: the step runs under a Web Lock.
 */
import { OUTBOX_SCHEMA, TAB_FORMAT } from './protocol'
import type { DurableStore } from './store'

/** A record as some version kept it. */
type Raw = Record<string, unknown>

/** What a version of the outbox may hold: the kinds of change the server knows. */
const KNOWN = new Set(['page.meta', 'media.update', 'contact.update', 'person.update', 'person.delete', 'tie.add', 'tie.update', 'tie.remove', 'relation.add', 'relation.update', 'relation.remove', 'view.pin', 'view.unpinAll', 'page.delete'])

export class Unmigratable extends Error {}

/**
 * `MIGRATIONS[n]` turns a record of schema n into one of schema n + 1, or throws `Unmigratable` with the reason.
 *  1 → 2: records of the first sync engine had no `schema`; a screen's wait for the answer (`interactiveUntil`) is gone with
 *  that screen; a kind the server no longer takes cannot be sent.
 */
export const MIGRATIONS: Record<number, (r: Raw) => Raw> = {
  1: (r) => {
    if (typeof r.id !== 'string' || typeof r.entity !== 'string' || typeof r.op !== 'string' || !r.payload || typeof r.payload !== 'object') throw new Unmigratable('not a change')
    if (!KNOWN.has(`${r.entity}.${r.op}`)) throw new Unmigratable(`unknown kind of change: ${r.entity}.${r.op}`)
    const { interactiveUntil: _gone, ...rest } = r
    void _gone
    return { ...rest, key: typeof r.key === 'string' ? r.key : `${r.entity}:${String((r.payload as Raw).id ?? r.id)}`, schema: 2 }
  },
}

/** A record brought from its schema to `to`; throws `Unmigratable`. */
export function migrateRecord(r: Raw, to = OUTBOX_SCHEMA): Raw {
  let at = typeof r.schema === 'number' ? r.schema : 1
  if (at > to) throw new Unmigratable(`written by a newer version (outbox ${at})`)
  let out = r
  while (at < to) {
    const step = MIGRATIONS[at]
    if (!step) throw new Unmigratable(`no way from outbox ${at} to ${at + 1}`)
    out = step(out)
    at++
  }
  return out
}

/** The schema the store is at: recorded, or 1 for an outbox the first sync engine wrote, or current for an empty one. */
async function schemaOf(store: DurableStore) {
  const meta = await store.all<number>('meta')
  const kept = meta.find((m) => m.key === 'schema')?.value
  if (typeof kept === 'number') return kept
  return (await store.all('outbox')).length ? 1 : OUTBOX_SCHEMA
}

/** Under a lock shared by this browser's tabs when it has Web Locks; as is otherwise (the steps are idempotent). */
async function locked<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined
  return locks ? (locks.request(name, fn) as Promise<T>) : fn()
}

/**
 * Brings the outbox up to this version before it is read. `newer`: it was written by a newer version; this page must leave it
 * alone. Never throws.
 */
export async function prepareOutbox(store: DurableStore, lockName: string, now = () => Date.now()): Promise<'ok' | 'newer'> {
  try {
    return await locked(lockName, async () => {
      const from = await schemaOf(store)
      if (from > OUTBOX_SCHEMA) return 'newer'
      if (from < OUTBOX_SCHEMA) {
        for (const { key, value } of await store.all<Raw>('outbox')) {
          try {
            const next = migrateRecord(value)
            if (next !== value) await store.put('outbox', key, next)
          } catch (e) {
            // Kept for the person, with the reason; never sent and never lost.
            await store.move('outbox', key, 'recovery', `unmigratable:${key}`, { reason: 'unmigratable', detail: (e as Error).message, value, at: now() })
          }
        }
      }
      if (from !== OUTBOX_SCHEMA || !(await store.all('meta')).some((m) => m.key === 'schema')) await store.put('meta', 'schema', OUTBOX_SCHEMA)
      return 'ok' as const
    })
  } catch {
    return 'ok'
  }
}

/**
 * Tells this browser's other tabs how this page keeps things (`TAB_FORMAT`), and hears theirs: a tab that finds a newer one says
 * so (`onNewer`), and stops writing until it is reloaded. An older one that opens later is answered.
 *
 * `mayStop`: whether this page is of the version the server runs now, asked each time before a word is said. After a return to
 * an earlier version a page left open must not stop the tabs that are right. While the server cannot be asked nothing is said, and
 * the question is put again every few seconds: an older tab has no answers from it either, so it takes nothing for sent
 * meanwhile. In the seconds after that the `:owed` mark keeps what is typed here from its cleaning (page-cache.ts).
 */
export function announceSchema(user: string, onNewer: () => void, mayStop: () => Promise<boolean> = async () => true) {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  const channel = new BroadcastChannel(`folkbranch-sync:${user}`)
  let asking = false, again = false
  const say = async () => {
    // Heard while the question is out: the answer may be from before that tab was opened.
    if (asking) { again = true; return }
    asking = true
    do { again = false; if (await mayStop()) channel.postMessage({ schema: TAB_FORMAT }) } while (again)
    asking = false
  }
  channel.onmessage = (e) => {
    const theirs = e.data?.schema
    if (typeof theirs !== 'number') return
    if (theirs > TAB_FORMAT) onNewer()
    else if (theirs < TAB_FORMAT) void say()
  }
  void say()
  return () => channel.close()
}
