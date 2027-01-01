// Counting tries at what could be guessed (a link's password, a code from a letter), in memory: a restart forgets them.

export function createAttempts({ max, windowMs, keys = 10_000 }: { max: number; windowMs: number; keys?: number }) {
  const seen = new Map<string, { count: number; since: number }>()
  const of = (key: string, now: number) => {
    const entry = seen.get(key)
    if (!entry || now - entry.since < windowMs) return entry
    seen.delete(key)
    return undefined
  }
  return {
    /** Whether this key has used its tries up. */
    full: (key: string, now = Date.now()) => (of(key, now)?.count ?? 0) >= max,
    add(key: string, now = Date.now()) {
      const entry = of(key, now) ?? { count: 0, since: now }
      entry.count++
      seen.set(key, entry)
      // Names come from whoever asks: the oldest goes before the list grows without end.
      if (seen.size > keys) seen.delete(seen.keys().next().value!)
    },
    clear: (key: string) => void seen.delete(key),
  }
}
