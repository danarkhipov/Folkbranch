// Whether counting may happen at all here, and the little the server remembers for the daily summary (lib/stats.ts):
// for a section of the app, a kind of failure or a day with a person at work, the date only, kept for a week. No times,
// no counts, no names, nothing from the archive. Nothing is remembered where counting is blocked or was refused.
import { STATS_CONSENT } from '@/lib/release-flags'
import { getDb } from './db'
import { demoOn } from './demo-mode'
import { getSetting, setSetting } from './ops/app-config'

export const STATS_URL = 'https://stats.folkbranch.com/v1/ping'

/** The sections a summary says yes or no about. docs/PRIVACY.md and the collector name the same list. */
export const FEATURES = ['genogram', 'map', 'stories', 'print', 'import', 'export', 'links', 'assistant'] as const
export type Feature = (typeof FEATURES)[number]
/** The only failures a summary can name: a code, never the text of an error. */
export const ERROR_CODES = ['server', 'disk', 'screen', 'import', 'export', 'backup', 'update', 'assistant', 'transcribe'] as const
export type ErrorCode = (typeof ERROR_CODES)[number]

type Env = Record<string, string | undefined>
export type Blocked = 'env' | 'do-not-track' | 'demo' | 'ci' | 'dev' | 'update-check-off' | 'url'

const off = (v: string | undefined) => ['off', '0', 'false', 'no'].includes((v ?? '').toLowerCase())

/** The address pings go to: FOLKBRANCH_STATS_URL, else the default. https only (http for this machine, for tests), or null. */
export function statsUrl(env: Env = process.env): string | null {
  const raw = env.FOLKBRANCH_STATS_URL || STATS_URL
  try {
    const u = new URL(raw)
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
    return u.protocol === 'https:' || (u.protocol === 'http:' && loopback) ? u.href : null
  } catch { return null }
}

/** Why counting cannot happen here whatever the owner chose, or null when it may. */
export function statsBlocked(env: Env = process.env): Blocked | null {
  if (!STATS_CONSENT || off(env.FOLKBRANCH_TELEMETRY)) return 'env'
  if (env.DO_NOT_TRACK === '1' || (env.DO_NOT_TRACK ?? '').toLowerCase() === 'true') return 'do-not-track'
  if (env.FOLKBRANCH_DEMO === '1' || demoOn()) return 'demo'
  // A build or test machine is nobody's archive.
  if (env.CI && !off(env.CI)) return 'ci'
  if (env.NODE_ENV === 'test' || env.NODE_ENV === 'development' || env.VITEST) return 'dev'
  if (env.FOLKBRANCH_UPDATE_CHECK === 'off') return 'update-check-off'
  if (!statsUrl(env)) return 'url'
  return null
}

const DAY = 24 * 3_600_000
/** A summary looks back this many days, today included. */
export const WINDOW_DAYS = 7
const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10)

export type MarkKey = 'stats.days' | 'stats.use' | 'stats.errors'
export const MARK_KEYS: MarkKey[] = ['stats.days', 'stats.use', 'stats.errors']

/** What is remembered under a key, without what has fallen out of the week or was damaged. */
export function readMarks(key: MarkKey, now = Date.now()): Record<string, string> {
  try {
    const all = JSON.parse(getSetting(key) ?? '{}') as Record<string, unknown>
    const from = dayOf(now - (WINDOW_DAYS - 1) * DAY), to = dayOf(now)
    return Object.fromEntries(Object.entries(all).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] >= from && e[1] <= to))
  } catch {
    return {}
  }
}

export interface MarkOptions { now?: number; env?: Env }

/** Remembers today under a name. It never fails the work it is called from: a full disk must not turn a saved card into an error. */
function mark(key: MarkKey, name: string | null, { now = Date.now(), env = process.env }: MarkOptions) {
  try {
    if (statsBlocked(env) || getSetting('stats.choice') === 'off') return
    const kept = readMarks(key, now)
    const today = dayOf(now)
    const as = name ?? today
    if (kept[as] === today) return
    setSetting(key, JSON.stringify({ ...kept, [as]: today }))
  } catch { /* nothing to say */ }
}

/** A person did something today. */
export const markActive = (o: MarkOptions = {}) => mark('stats.days', null, o)
export const markUsed = (feature: Feature, o: MarkOptions = {}) => mark('stats.use', feature, o)
export const markError = (code: ErrorCode, o: MarkOptions = {}) => mark('stats.errors', code, o)

export function forgetMarks() {
  getDb().$client.prepare(`DELETE FROM settings WHERE key IN (${MARK_KEYS.map(() => '?').join(', ')})`).run(...MARK_KEYS)
}

// ── What a request of the REST API says ────────────────────────────────────────────────────────────────
// Keyed by the route's own pattern, so no id from the address is ever looked at.

const USES: Record<string, Feature> = {
  'POST gedcom/import': 'import', 'POST text/import': 'import', 'POST case/import': 'import',
  'GET gedcom/export': 'export', 'GET text/export': 'export',
  'POST shares': 'links', 'POST invites': 'links',
  'POST story-requests': 'stories', 'GET stories/:id/audio': 'stories',
}
const FAILS: Record<string, ErrorCode> = {
  'POST gedcom/import': 'import', 'POST gedcom/preview': 'import', 'POST text/import': 'import', 'POST text/preview': 'import', 'POST case/import': 'import', 'POST case/preview': 'import',
  'GET gedcom/export': 'export', 'GET text/export': 'export',
  'POST transcribe': 'transcribe', 'POST update': 'update',
}
/** Writes a page makes on its own while it is open: they are not a person at work. */
const BY_ITSELF = new Set(['POST sync/doc/:id'])

/** A request that went through. Programs with a token and visitors by a link are not the people counted here. */
export function markRequest(actor: { tokenId?: string; guest?: unknown }, method: string, path: string, o: MarkOptions = {}) {
  if (actor.tokenId || actor.guest) return
  const key = `${method} ${path}`
  if (method !== 'GET' && !BY_ITSELF.has(key)) markActive(o)
  const feature = USES[key]
  if (feature) markUsed(feature, o)
}

/** A request the server itself failed. */
export const markFailure = (method: string, path: string, o: MarkOptions = {}) => markError(FAILS[`${method} ${path}`] ?? 'server', o)
