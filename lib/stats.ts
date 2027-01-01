// The daily summary of an install. OFF until the owner agrees, on a screen of its own or in Settings. After that the server
// (never the browser) sends one small message a day: a random id, the version, how it runs, coarse sizes and ages, which
// sections were used (yes or no) and codes of failures. Nothing from the archive. docs/PRIVACY.md lists every field.
// Nothing here runs in the demo, in CI, tests or dev mode, when FOLKBRANCH_TELEMETRY=off or DO_NOT_TRACK=1, or when the update check is off.
import { randomUUID } from 'node:crypto'
import { count, min } from 'drizzle-orm'
import pkg from '../package.json'
import { getDb, schema } from './db'
import { refuseInDemo } from './demo-mode'
import { isLang } from './languages'
import { getSetting, setSetting, tell } from './ops/app-config'
import { may } from './access/policy'
import { type Actor, requireAccess } from './ops/core'
import { installKind } from './self-update'
import { ERROR_CODES, FEATURES, forgetMarks, readMarks, statsBlocked, statsUrl, type Blocked, type ErrorCode, type Feature } from './stats-marks'

export { statsBlocked, statsUrl, STATS_URL, type Blocked } from './stats-marks'

export const DOCS_URL = 'https://github.com/danarkhipov/folkbranch/blob/main/docs/PRIVACY.md'
const DAY = 24 * 3_600_000
const TIMEOUT = 5000
/** The list of fields the owner agreed to. A new field means a new number, and the question is asked again before anything is sent. */
export const CONSENT = '2'

/** Exactly what is sent, and nothing else. A test pins this shape: a new field is a privacy change and shows up there. */
export interface StatsPayload {
  v: 2
  id: string
  version: string
  os: string
  arch: string
  run: 'bundle' | 'docker' | 'platform' | 'dev' | 'other'
  people: '0' | '1-50' | '51-500' | '500+'
  lang: string
  assistant: boolean
  /** How long ago the first account was made. */
  age: '0-7d' | '8-30d' | '31-180d' | '181-365d' | '365d+'
  /** On how many of the last seven days a person did something. */
  active: '0' | '1' | '2-3' | '4-7'
  /** Which sections were used in the last seven days. */
  features: Record<Feature, boolean>
  /** Which kinds of failure happened in the last seven days. */
  errors: ErrorCode[]
}

export type Fetcher = (url: string, init: { method: 'POST'; headers: Record<string, string>; body: string; signal: AbortSignal; redirect: 'error'; credentials: 'omit' }) => Promise<{ ok: boolean }>

export const peopleBucket = (n: number): StatsPayload['people'] => (n <= 0 ? '0' : n <= 50 ? '1-50' : n <= 500 ? '51-500' : '500+')

/** How this copy runs, as a coarse word. An install on a hosting platform is "platform"; Docker or Compose is "docker". */
export function runKind(env: Record<string, string | undefined> = process.env): StatsPayload['run'] {
  if (env.NODE_ENV === 'development') return 'dev'
  switch (installKind(env)) {
    case 'local': case 'server': case 'windows': return 'bundle'
    case 'docker': return 'docker'
    case 'railway': case 'render': case 'fly': return 'platform'
    default: return 'other'
  }
}

const idOf = () => {
  let id = getSetting('stats.id')
  if (!id) { id = randomUUID(); setSetting('stats.id', id) }
  return id
}

export const ageBucket = (days: number): StatsPayload['age'] => (days <= 7 ? '0-7d' : days <= 30 ? '8-30d' : days <= 180 ? '31-180d' : days <= 365 ? '181-365d' : '365d+')
export const activeBucket = (days: number): StatsPayload['active'] => (days <= 0 ? '0' : days === 1 ? '1' : days <= 3 ? '2-3' : '4-7')

/** The payload as it would be sent now. It reads the archive only for a count and the age of the first account, never for a name, a place or a text. */
export function buildPayload(id: string = idOf(), now = Date.now()): StatsPayload {
  const language = getSetting('language')
  const born = getDb().select({ at: min(schema.user.createdAt) }).from(schema.user).get()?.at
  const used = readMarks('stats.use', now), failed = readMarks('stats.errors', now)
  return {
    v: 2,
    id,
    version: pkg.version,
    os: process.platform,
    arch: process.arch,
    run: runKind(),
    people: peopleBucket(getDb().select({ n: count() }).from(schema.persons).get()?.n ?? 0),
    lang: isLang(language) ? language : 'en',
    assistant: getSetting('assistantEnabled') === '1',
    age: ageBucket(born ? Math.floor((now - new Date(born).getTime()) / DAY) : 0),
    active: activeBucket(Object.keys(readMarks('stats.days', now)).length),
    features: Object.fromEntries(FEATURES.map((f) => [f, f in used])) as Record<Feature, boolean>,
    errors: ERROR_CODES.filter((c) => c in failed),
  }
}

/** The owner agreed, to the list of fields as it is now. An earlier yes to a shorter list sends nothing until it is given again. */
export const statsOn = () => getSetting('stats.choice') === 'on' && getSetting('stats.consent') === CONSENT
const agreedEarlier = () => getSetting('stats.choice') === 'on' && getSetting('stats.consent') !== CONSENT

/** Sends one ping when counting is on, allowed here and a day has passed. Never throws; a dead or missing server is not news. */
export async function pingIfDue({ fetcher = fetch as unknown as Fetcher, now = Date.now(), env = process.env }: { fetcher?: Fetcher; now?: number; env?: Record<string, string | undefined> } = {}): Promise<'sent' | 'failed' | 'off' | 'blocked' | 'wait'> {
  try {
    if (statsBlocked(env)) return 'blocked'
    if (!statsOn()) return 'off'
    const last = Number(getSetting('stats.lastAttempt') ?? 0)
    if (last && now - last < DAY) return 'wait'
    // Marked before the call, so a slow or dead endpoint is tried once a day, not on every tick.
    setSetting('stats.lastAttempt', String(now))
    const url = statsUrl(env)!
    const res = await fetcher(url, {
      method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': `folkbranch/${pkg.version}` },
      body: JSON.stringify(buildPayload(undefined, now)), signal: AbortSignal.timeout(TIMEOUT), redirect: 'error', credentials: 'omit',
    })
    setSetting('stats.lastResult', res.ok ? 'ok' : 'failed')
    if (res.ok) setSetting('stats.lastSent', String(now))
    return res.ok ? 'sent' : 'failed'
  } catch {
    try { setSetting('stats.lastResult', 'failed') } catch { /* nothing to say */ }
    return 'failed'
  }
}

/** The tick the server runs: the first a few minutes after start, then each hour; at most one ping a day comes of it. */
export function startStatsTimer() {
  if (statsBlocked()) return
  const tick = () => { pingIfDue().catch(() => {}) }
  setTimeout(tick, 10 * 60_000).unref()
  setInterval(tick, 60 * 60_000).unref()
}

export interface StatsStatus {
  blocked: Blocked | null
  choice: 'on' | 'off' | null
  /** Agreed to an earlier, shorter list of fields: nothing is sent until the answer is given again. */
  extended: boolean
  payload: StatsPayload | null
  url: string | null
  lastSent: number | null
  lastResult: 'ok' | 'failed' | null
  docs: string
}

/** What the owner's screen shows. The payload is built fresh, so it is exactly what the next ping would carry; with counting off it makes no id. */
export function statsStatus(actor: Actor): StatsStatus {
  refuseInDemo()
  requireAccess(actor, 'server.manage')
  const choice = getSetting('stats.choice')
  const result = getSetting('stats.lastResult')
  const sent = Number(getSetting('stats.lastSent') ?? 0)
  return {
    blocked: statsBlocked(),
    choice: choice === 'on' || choice === 'off' ? choice : null,
    extended: agreedEarlier(),
    payload: previewPayload(),
    url: statsUrl(),
    lastSent: sent || null,
    lastResult: result === 'ok' || result === 'failed' ? result : null,
    docs: DOCS_URL,
  }
}

/** The preview shows the stored id, or says it is made on agreeing: merely looking never creates one. */
const previewPayload = () => buildPayload(getSetting('stats.id') ?? tell('made only if you agree'))

/** The question as a screen of its own: what it shows, or null when there is nothing to ask. */
export interface StatsAsk { extended: boolean; payload: StatsPayload; url: string; docs: string }

/**
 * Asked of the owner alone, the one who runs this server: at the last step of setting an archive up, and once on the next
 * visit to an archive that was set up before. Not where counting is blocked, not after a no, not again after a yes to the
 * present list of fields.
 */
export function statsAsk(actor: { role: Actor['role']; guest?: unknown }, env: Record<string, string | undefined> = process.env): StatsAsk | null {
  if (!may(actor, 'server.manage') || statsBlocked(env) || getSetting('stats.choice') === 'off' || statsOn()) return null
  return { extended: agreedEarlier(), payload: previewPayload(), url: statsUrl(env)!, docs: DOCS_URL }
}

/** The owner's own answer: yes, or no. A no forgets the id and what was remembered, so a later yes is a new, unlinked install. */
export function setStats(actor: Actor, on: boolean) {
  refuseInDemo()
  requireAccess(actor, 'server.manage')
  setSetting('stats.choice', on ? 'on' : 'off')
  setSetting('stats.consent', CONSENT)
  if (on) { idOf(); setSetting('stats.lastAttempt', '0') }
  else {
    getDb().$client.prepare("DELETE FROM settings WHERE key IN ('stats.id','stats.lastSent','stats.lastResult','stats.lastAttempt')").run()
    forgetMarks()
  }
  return statsStatus(actor)
}

/** A new random id: the old one can no longer be linked to this copy. */
export function rotateStatsId(actor: Actor) {
  refuseInDemo()
  requireAccess(actor, 'server.manage')
  if (getSetting('stats.choice') === 'on') setSetting('stats.id', randomUUID())
  return statsStatus(actor)
}
