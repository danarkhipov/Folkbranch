// Rows that point at people from outside the family's own records: accounts, invitations, story links, saved views, waiting
// drafts. A merge or a replaced tree moves them along with everything else, and an undo or a redo moves back each pointer that
// still stands as it was left. One that somebody changed since stays as they made it, and never stops the undo of the rest:
// most of these changes make no history entry of their own, so there would be nothing newer to undo first.

const POINTERS: ReadonlySet<string> = new Set(['user', 'invites', 'storyRequests', 'views', 'proposals'])
export const isPointer = (table: string) => POINTERS.has(table)

type Row = Record<string, unknown>
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)
const parsed = (v: unknown): unknown => { try { return typeof v === 'string' && /^[[{]/.test(v) ? JSON.parse(v) : null } catch { return null } }
const isMap = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v)

/** One value put back: whole when it stands as the change left it; in a list or a map, each item that still does. */
export function putBack(now: unknown, before: unknown, after: unknown): unknown {
  if (now === after) return before
  const n = parsed(now), b = parsed(before), a = parsed(after)
  if (Array.isArray(n) && Array.isArray(b) && Array.isArray(a) && a.length === b.length) {
    const out = [...n], done = new Set<number>()
    a.forEach((item, i) => {
      if (same(item, b[i])) return
      const at = same(n[i], item) && !done.has(i) ? i : n.findIndex((x, j) => !done.has(j) && same(x, item))
      if (at < 0) return
      done.add(at)
      out[at] = b[i]
    })
    return JSON.stringify(out)
  }
  if (isMap(n) && isMap(b) && isMap(a)) {
    const out = { ...n }
    for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
      if (same(a[k], b[k]) || !same(n[k], a[k])) continue
      if (k in b) out[k] = b[k]
      else delete out[k]
    }
    return JSON.stringify(out)
  }
  return now
}

/** What to write to take a pointer back, field by field; null when nothing of it is left to take back. */
export function pointerBack(table: string, now: Row, before: Row, after: Row): Row | null {
  // A draft somebody has decided on is a record of what they decided.
  if (table === 'proposals' && now.status !== 'pending') return null
  const patch = Object.fromEntries(Object.keys(after).filter((k) => k !== 'id' && k !== 'updatedAt').map((k) => [k, putBack(now[k], before[k], after[k])]).filter(([k, v]) => v !== now[k as string]))
  return Object.keys(patch).length ? patch : null
}
