// Count attempted calls, including interrupted ones. Only providers can state a monetary cost.
// Speech minutes use the submitted duration until the provider reports the duration it processed.
import { inArray } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { type Actor, OpError, requireAccess } from '../ops/core'
import { getSetting, setSetting } from '../ops/settings'

export type Fn = 'assistant' | 'speech' | 'faces' | 'mcp'
export interface Tally { requests: number; tokens: number; seconds: number; dollars: number; unpriced: number }
type Month = Partial<Record<Fn, Record<string, Tally>>>

const empty = (): Tally => ({ requests: 0, tokens: 0, seconds: 0, dollars: 0, unpriced: 0 })
const monthKey = (at = new Date()) => `aiUsage:${at.toISOString().slice(0, 7)}`
const read = (key: string): Month => {
  const kept = getSetting(key)
  if (kept === null) return fromBefore(key)
  try { return JSON.parse(kept) as Month } catch { return {} }
}

/** Who the counts made before the update belong to: nobody can be named, so they show in totals only. */
export const EARLIER = '~before-update'

/**
 * The month as the previous version counted it, read once when this month has no ledger yet. Its speech dollars mixed
 * stated costs and list-price guesses, so they are not taken: those requests count as having no stated price.
 */
function fromBefore(key: string): Month {
  const m: Month = {}
  try {
    const old = JSON.parse(getSetting(`sttUsage:${key.slice(8)}`) ?? 'null') as { seconds?: number; requests?: number } | null
    if (old?.requests) m.speech = { [EARLIER]: { ...empty(), requests: old.requests, seconds: old.seconds ?? 0, unpriced: old.requests } }
  } catch { /* an unreadable old count is left behind */ }
  setSetting(key, JSON.stringify(m))
  return m
}

type Use = { requests?: number; tokens?: number; seconds?: number; dollars?: number | null }

// A single SQLite write transaction covers both the limit check and the counter, never the network.
function update(key: string, fn: Fn, who: string, change: (t: Tally, all: Record<string, Tally>) => void) {
  getDb().transaction(() => {
    const m = read(key)
    const byWho = (m[fn] ??= {})
    change((byWho[who] ??= empty()), byWho)
    setSetting(key, JSON.stringify(m))
  }, { behavior: 'immediate' })
}

function addUse(t: Tally, add: Use) {
  t.requests += add.requests ?? 0
  t.tokens += add.tokens ?? 0
  t.seconds += add.seconds ?? 0
  if (add.dollars === null) t.unpriced += add.requests ?? 1
  else t.dollars += add.dollars ?? 0
}

export function recordUse(fn: Fn, who: string, add: Use) {
  update(monthKey(), fn, who, (t) => addUse(t, add))
}

type Allowance = { amount: number; cap: number; message: string }

/** Claim capacity before sending. A failed or cancelled request remains unpriced. Settle in the original month. */
export function beginUse(...[fn, who, limit]: ['assistant', string] | ['faces' | 'speech', string, Allowance]) {
  const key = monthKey()
  const requests = fn === 'faces' ? limit.amount : 1
  const seconds = fn === 'speech' ? limit.amount : 0
  update(key, fn, who, (t, all) => {
    if (limit && limit.cap > 0) {
      const total = sum(Object.values(all))
      const used = fn === 'speech' ? total.seconds : total.requests
      if (used + limit.amount > limit.cap) throw new OpError(429, limit.message)
    }
    addUse(t, { requests, seconds, dollars: null })
  })
  let settled = false
  return (actual: Use) => {
    if (settled) return
    update(key, fn, who, (t) => {
      t.requests -= requests
      t.unpriced -= requests
      t.seconds -= seconds
      addUse(t, { requests, seconds, dollars: null, ...actual })
    })
    settled = true
  }
}

const sum = (xs: Tally[]) => xs.reduce((a, t) => ({ requests: a.requests + t.requests, tokens: a.tokens + t.tokens, seconds: a.seconds + t.seconds, dollars: a.dollars + t.dollars, unpriced: a.unpriced + t.unpriced }), empty())

/** This month's total of one function: what limits and the usage tiles read. */
export const monthTotal = (fn: Fn): Tally => sum(Object.values(read(monthKey())[fn] ?? {}))

/** This month for the owner: each function's total, and each person's and each token's part, with their names. */
export function usageReport(actor: Actor) {
  requireAccess(actor, 'ai.manage')
  const m = read(monthKey())
  const people = new Set<string>(), tokens = new Set<string>()
  for (const fn of ['assistant', 'speech', 'faces'] as const) for (const id of Object.keys(m[fn] ?? {})) if (id !== EARLIER) people.add(id)
  for (const id of Object.keys(m.mcp ?? {})) tokens.add(id)
  const db = getDb()
  const names = new Map(people.size ? db.select({ id: schema.user.id, name: schema.user.name }).from(schema.user).where(inArray(schema.user.id, [...people])).all().map((u) => [u.id, u.name]) : [])
  const tokenNames = new Map(tokens.size ? db.select({ id: schema.apiTokens.id, name: schema.apiTokens.name }).from(schema.apiTokens).where(inArray(schema.apiTokens.id, [...tokens])).all().map((t) => [t.id, t.name]) : [])
  const fns = ['assistant', 'speech', 'faces'] as const
  return {
    month: monthKey().slice(8),
    totals: Object.fromEntries([...fns, 'mcp' as const].map((fn) => [fn, sum(Object.values(m[fn] ?? {}))])) as Record<Fn, Tally>,
    people: [...people].map((id) => ({ id, name: names.get(id) ?? null, ...Object.fromEntries(fns.map((fn) => [fn, m[fn]?.[id] ?? empty()])) as Record<(typeof fns)[number], Tally> }))
      .sort((a, b) => (b.assistant.dollars + b.speech.dollars) - (a.assistant.dollars + a.speech.dollars) || b.assistant.requests - a.assistant.requests),
    tokens: [...tokens].map((id) => ({ id, name: tokenNames.get(id) ?? null, ...m.mcp![id] })).sort((a, b) => b.requests - a.requests),
  }
}
