// The one write path. Who acts is in actor.ts, the rows and their changes in changes.ts, the history entry in
// history-journal.ts and undo in history-undo.ts; all are given out here, so the rest of the app keeps one door.
import { AsyncLocalStorage } from 'node:async_hooks'
import { getDb } from '../db'
import { announceChange, writeOut } from '../live'
import type { ChangeKind } from '../live-kinds'
import type { Actor } from './actor'
import { type Change, Changes } from './changes'
import { type Meta, outsideHistoryScope, writeHistory } from './history-journal'

export { type Actor, isAgent, may, OpError, requireAccess, seesOnlyPublic } from './actor'
export { type Change, Changes, newId, TABLE_KIND, TRACKED, type Tracked } from './changes'
export { withHistoryScope } from './history-journal'
export { writeOut }
export { dropStoriesAboutNobody, purgeOrphans, REFERENCES, repeatedLine, rollbackTo, undo, undoPart } from './history-undo'

/**
 * Something that must be written in the same transaction as the next change made in this call, or not at all: the sync
 * engine's receipt (lib/sync-server/receipts.ts), so a change and the record that it was made can never be found apart.
 */
const inTransaction = new AsyncLocalStorage<{ run: () => void; done: boolean }>()

export async function withTransactionHook<T>(run: () => void, fn: () => T | Promise<T>): Promise<{ result: T; ran: boolean }> {
  const hook = { run, done: false }
  const result = await inTransaction.run(hook, fn)
  return { result, ran: hook.done }
}

/** Runs the hook inside the transaction `tx` opens; a transaction that is rolled back takes the hook's write with it, so it runs again next time. */
function withHook<T>(tx: (inside: () => void) => T): T {
  const hook = inTransaction.getStore()
  let ran = false
  try {
    return tx(() => { if (hook && !hook.done) { hook.run(); hook.done = ran = true } })
  } catch (e) {
    if (ran) hook!.done = false
    throw e
  }
}

/** Runs a write of its own beside the call it happens in: neither the call's receipt nor its history entry goes with it. */
export const onItsOwn = <T>(fn: () => T): T => inTransaction.run(undefined as never, () => outsideHistoryScope(fn))

/**
 * What is being typed into pages is written into them, before anything deletes, moves, copies, compares or takes back a page as
 * it is stored: those last seconds are otherwise in no history, and an undo brings back a page without them. Asked at the doors
 * (`dispatch` for an operation that `settles`, and the few ways in beside it), once the call may be made and is read, before a
 * transaction opens; inside one it was asked already. A page that could not be written is not tried again by every call.
 * `only`: one page, for a program about to read it.
 */
export function settlePages(only?: string) {
  if (!getDb().$client.inTransaction) writeOut(false, only)
}

/** The one write path: UI, REST and (later) MCP all go through here. */
export function mutate<T>(actor: Actor, meta: Meta, fn: (c: Changes) => T): T {
  const db = getDb()
  let changed = false
  let kinds: ChangeKind[] = []
  const result = withHook((hook) => db.transaction(() => {
    hook()
    const c = new Changes()
    const out = fn(c)
    changed = c.list.length > 0
    kinds = [...c.kinds]
    if (group) {
      c.kinds.forEach((k) => group!.kinds.add(k))
      group.changes.push(...c.list)
      meta.personIds?.forEach((id) => group!.personIds.add(id))
    } else if (c.list.length) writeHistory(actor, meta, c.list)
    return out
  }))
  if (changed || !meta.silentWhenUnchanged) announceChange(kinds)
  return result
}

let group: { changes: Change[]; personIds: Set<string>; kinds: Set<ChangeKind> } | null = null

/** Several operations become one transaction and one history entry, undone with one click. */
export function mutateGroup<T>(actor: Actor, summary: string, fn: () => T, note?: (changes: Change[]) => string): { result: T; historyId: string | null } {
  let kinds: ChangeKind[] = []
  const done = withHook((hook) => getDb().transaction(() => {
    hook()
    group = { changes: [], personIds: new Set(), kinds: new Set() }
    try {
      const result = fn()
      kinds = [...group.kinds]
      const historyId = group.changes.length ? writeHistory(actor, { summary: summary + (note?.(group.changes) ?? ''), personIds: [...group.personIds] }, group.changes) : null
      return { result, historyId }
    } finally {
      group = null
    }
  }))
  announceChange(kinds)
  return done
}
