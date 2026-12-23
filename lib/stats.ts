// Anonymous install counting. OFF until the owner chooses it in Settings. Once chosen, the server (never the browser) sends
// one small ping a day: a random id, the version, how it runs and a coarse size. docs/PRIVACY.md lists every field.
// Nothing here runs in the demo, in tests or dev mode, when FOLKBRANCH_TELEMETRY=off or DO_NOT_TRACK=1, or when the update check is off.
import { randomUUID } from 'node:crypto'
import { count } from 'drizzle-orm'
import pkg from '../package.json'
import { getDb, schema } from './db'
import { demoOn, refuseInDemo } from './demo-mode'
import { isLang } from './languages'
import { getSetting, setSetting } from './ops/app-config'
import { type Actor, requireRole } from './ops/core'
import { installKind } from './self-update'

export const STATS_URL = 'https://stats.folkbranch.com/v1/ping'
export const DOCS_URL = 'https://github.com/danarkhipov/folkbranch/blob/main/docs/PRIVACY.md'
const DAY = 24 * 3_600_000
const TIMEOUT = 5000

/** Exactly what is sent, and nothing else. A test pins this shape: a new field is a privacy change and shows up there. */
export interface StatsPayload {
  v: 1
  id: string
  version: string
  os: string
  arch: string
  run: 'bundle' | 'docker' | 'platform' | 'dev' | 'other'
  people: '0' | '1-50' | '51-500' | '500+'
  lang: string
  assistant: boolean
}

export type Blocked = 'env' | 'do-not-track' | 'demo' | 'dev' | 'update-check-off' | 'url'
export type Fetcher = (url: string, init: { method: 'POST'; headers: Record<string, string>; body: string; signal: AbortSignal; redirect: 'error'; credentials: 'omit' }) => Promise<{ ok: boolean }>

const off = (v: string | undefined) => ['off', '0', 'false', 'no'].includes((v ?? '').toLowerCase())

/** The address pings go to: FOLKBRANCH_STATS_URL, else the default. https only (http for this machine, for tests), or null. */
export function statsUrl(env: Record<string, string | undefined> = process.env): string | null {
  const raw = env.FOLKBRANCH_STATS_URL || STATS_URL
  try {
    const u = new URL(raw)
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
    return u.protocol === 'https:' || (u.protocol === 'http:' && loopback) ? u.href : null
  } catch { return null }
}

/** Why counting cannot happen here whatever the owner chose, or null when it may. */
export function statsBlocked(env: Record<string, string | undefined> = process.env): Blocked | null {
  if (off(env.FOLKBRANCH_TELEMETRY)) return 'env'
  if (env.DO_NOT_TRACK === '1' || (env.DO_NOT_TRACK ?? '').toLowerCase() === 'true') return 'do-not-track'
  if (env.FOLKBRANCH_DEMO === '1' || demoOn()) return 'demo'
  if (env.NODE_ENV === 'test' || env.NODE_ENV === 'development' || env.VITEST) return 'dev'
  if (env.FOLKBRANCH_UPDATE_CHECK === 'off') return 'update-check-off'
  if (!statsUrl(env)) return 'url'
  return null
}

export const peopleBucket = (n: number): StatsPayload['people'] => (n <= 0 ? '0' : n <= 50 ? '1-50' : n <= 500 ? '51-500' : '500+')

/** How this copy runs, as a coarse word. An install on a hosting platform is "platform"; Docker or Compose is "docker". */
export function runKind(env: Record<string, string | undefined> = process.env): StatsPayload['run'] {
  if (env.NODE_ENV === 'development') return 'dev'
  switch (installKind(env)) {
    case 'local': case 'server': return 'bundle'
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

/** The payload as it would be sent now. It reads the archive only for a count, and never for a name, a place or a text. */
export function buildPayload(id: string = idOf()): StatsPayload {
  const language = getSetting('language')
  return {
    v: 1,
    id,
    version: pkg.version,
    os: process.platform,
    arch: process.arch,
    run: runKind(),
    people: peopleBucket(getDb().select({ n: count() }).from(schema.persons).get()?.n ?? 0),
    lang: isLang(language) ? language : 'en',
    assistant: getSetting('assistantEnabled') === '1',
  }
}

export const statsOn = () => getSetting('stats.choice') === 'on'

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
      body: JSON.stringify(buildPayload()), signal: AbortSignal.timeout(TIMEOUT), redirect: 'error', credentials: 'omit',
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
  dismissed: boolean
  payload: StatsPayload | null
  url: string | null
  lastSent: number | null
  lastResult: 'ok' | 'failed' | null
  docs: string
}

/** What the owner's screen shows. The payload is built fresh, so it is exactly what the next ping would carry; with counting off it makes no id. */
export function statsStatus(actor: Actor): StatsStatus {
  refuseInDemo()
  requireRole(actor, 'owner')
  const choice = getSetting('stats.choice')
  const result = getSetting('stats.lastResult')
  const sent = Number(getSetting('stats.lastSent') ?? 0)
  return {
    blocked: statsBlocked(),
    choice: choice === 'on' || choice === 'off' ? choice : null,
    dismissed: getSetting('stats.dismissed') === '1',
    payload: previewPayload(),
    url: statsUrl(),
    lastSent: sent || null,
    lastResult: result === 'ok' || result === 'failed' ? result : null,
    docs: DOCS_URL,
  }
}

/** The preview shows the stored id, or says it is made on switching on: merely opening Settings never creates one. */
const previewPayload = () => buildPayload(getSetting('stats.id') ?? '(a random id is made when you switch counting on)')

/** The owner's own choice: on, or off. Off forgets the id, so switching on again is a new, unlinked install. */
export function setStats(actor: Actor, on: boolean) {
  refuseInDemo()
  requireRole(actor, 'owner')
  setSetting('stats.choice', on ? 'on' : 'off')
  setSetting('stats.dismissed', '1')
  if (on) { idOf(); setSetting('stats.lastAttempt', '0') } else getDb().$client.prepare("DELETE FROM settings WHERE key IN ('stats.id','stats.lastSent','stats.lastResult','stats.lastAttempt')").run()
  return statsStatus(actor)
}

/** "Not now": hides the first card and stays off. The choice stays in Settings. */
export function dismissStats(actor: Actor) {
  refuseInDemo()
  requireRole(actor, 'owner')
  setSetting('stats.dismissed', '1')
  return statsStatus(actor)
}

/** A new random id: the old one can no longer be linked to this copy. */
export function rotateStatsId(actor: Actor) {
  refuseInDemo()
  requireRole(actor, 'owner')
  if (statsOn()) setSetting('stats.id', randomUUID())
  return statsStatus(actor)
}
