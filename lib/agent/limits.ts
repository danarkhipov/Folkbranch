// Every answer spends the owner's key, whoever asked, so nobody can run it down unnoticed.
import { may, type Viewer } from '../access/policy'
import { getSetting, tell, setSetting } from '../ops/settings'

// A fast model answers in rounds, a conversation can need many; the benchmark raises this, a family archive never needs to.
const PER_MINUTE = Number(process.env.AGENT_PER_MINUTE) || 30
const dayKey = () => `agentTokens:${new Date().toISOString().slice(0, 10)}`
export const dailyLimit = () => Number(process.env.AGENT_DAILY_TOKENS) || 5_000_000
/** What one person who does not pay for the service may use of the day, so nobody takes everyone's: half unless set. */
export const personLimit = () => Number(process.env.AGENT_PERSON_DAILY_TOKENS) || Math.ceil(dailyLimit() / 2)
const personKey = (userId: string) => `${dayKey()}:${userId}`
const recent = new Map<string, number[]>()

/** What stops this request, in words, or null. */
export function overLimit(userId: string, now = Date.now()) {
  const kept = (recent.get(userId) ?? []).filter((t) => now - t < 60_000)
  if (kept.length >= PER_MINUTE) return tell('Too many requests in a row. Wait a minute.')
  recent.set(userId, [...kept, now])
  return archiveLimitReached()
}

export function archiveLimitReached() {
  if (tokensToday() >= dailyLimit()) return tell('The assistant\'s daily limit is used up. It works again tomorrow, or the owner can raise AGENT_DAILY_TOKENS.')
  return null
}

/** The same for one person's share of the day. Whoever chooses the service and pays for it has no share of their own. */
export function overShare(actor: Viewer & { userId: string }) {
  if (may(actor, 'ai.manage') || Number(getSetting(personKey(actor.userId)) ?? 0) < personLimit()) return null
  return tell('Your share of the assistant for today is used up. It works again tomorrow, or the owner can raise AGENT_PERSON_DAILY_TOKENS.')
}

/** Tokens the assistant spent today across the archive, for the owner's usage view. */
export const tokensToday = () => Number(getSetting(dayKey()) ?? 0)

export function countTokens(used: number, userId?: string) {
  if (used <= 0) return
  for (const key of [dayKey(), ...(userId ? [personKey(userId)] : [])]) setSetting(key, String(Number(getSetting(key) ?? 0) + used))
}

const MAX_RUNS = 4
const running = new Set<string>()

/** Answers run one per person and a few at a time, whatever else the server is doing. Returns how to give the place back, or null. */
export function takeRun(userId: string) {
  if (running.has(userId) || running.size >= MAX_RUNS) return null
  running.add(userId)
  // Given back once: an abort and the end of the stream both call it, and the second must not free a later answer's place.
  let held = true
  return () => { if (held) { held = false; running.delete(userId) } }
}
