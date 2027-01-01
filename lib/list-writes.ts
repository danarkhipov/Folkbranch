/**
 * Writes for lists kept whole on one record, such as a person's facts.
 *
 * Leaving a field saves it, and the click that took the focus away writes again right after,
 * before any fetch has brought the first change back. So each change builds on the list as last
 * written. Pass the matching snapshot as the conflict base even if a refresh arrives before send.
 * An outbox takes over ordering once it has kept the edit locally. Other transports finish one
 * request before starting the next.
 */
export type ListSend<L> = (patch: Partial<L>, base: L, kept: () => void) => Promise<unknown>

export function listWriter<L extends Record<string, unknown>>(initial: L, send: ListSend<L>, onError: (e: unknown) => void = () => {}) {
  let lists = initial
  let queue: Promise<void> = Promise.resolve()
  let pending = 0
  const write = (patch: Partial<L>, base = lists) => {
    pending++
    queue = queue.then(() => new Promise<void>((kept, reject) => {
      send(patch, base, kept).catch(onError).then(() => kept(), reject)
    })).catch(onError).finally(() => { pending-- })
    return queue
  }
  return {
    get: <K extends keyof L>(key: K) => lists[key],
    /** Takes fresh values from the server. */
    sync: (next: L) => { if (!pending) lists = next },
    write,
    /** Writes several fields at once, some of which may be lists. */
    merge: (patch: Partial<L>) => {
      const base = lists
      lists = { ...lists, ...Object.fromEntries(Object.entries(patch).filter(([k]) => k in lists)) }
      return write(patch, base)
    },
    edit: <K extends keyof L>(key: K, change: (list: L[K]) => L[K]) => {
      const base = lists
      lists = { ...lists, [key]: change(lists[key]) }
      return write({ [key]: lists[key] } as unknown as Partial<L>, base)
    },
  }
}
