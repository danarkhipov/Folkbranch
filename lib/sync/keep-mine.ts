import type { Mutation } from './mutation'

export function keepMine(m: Mutation) {
  // Only the explicit Keep mine action may override a stale field, never Retry all.
  if (m.held?.kind === 'conflict' && (m.op === 'meta' || ['relation', 'contact', 'media'].includes(m.entity))) {
    const { seen, ...rest } = m.payload
    if (m.entity === 'relation') {
      const ends = Object.entries((seen ?? {}) as Record<string, unknown>).filter(([k]) => ['aId', 'bId', 'parentId', 'childId'].includes(k))
      rest.seen = Object.fromEntries(ends)
    }
    m.payload = rest
  }
}
