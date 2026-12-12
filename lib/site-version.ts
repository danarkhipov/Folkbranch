// The "Check for updates" button of the About card. One small static file on the project's website says which version is
// newest; the browser fetches it when, and only when, a person presses the button. Nothing is sent but the request for the
// file itself: no cookies, no referrer, nothing about the archive or the person. The same code runs in the browser and in
// the unit tests (with a fetch that is passed in), and next.config.ts uses `updateUrl` to let the page's CSP name exactly that origin.

/** Where the newest version is written. */
export const DEFAULT_UPDATE_URL = 'https://folkbranch.com/version.json'

/**
 * The address to check, from FOLKBRANCH_UPDATE_URL: unset means the project's site, set but empty means no check at all (an
 * air-gapped install), and anything that is not an https address is treated as empty rather than guessed at.
 */
export function updateUrl(raw: string | undefined = process.env.FOLKBRANCH_UPDATE_URL): string {
  if (raw === undefined) return DEFAULT_UPDATE_URL
  const value = raw.trim()
  if (!value) return ''
  try { const u = new URL(value); return u.protocol === 'https:' ? u.href : '' } catch { return '' }
}

type Parsed = { core: [number, number, number]; pre: string[] }

/** major.minor.patch with an optional -pre-release, as semver writes it; a leading "v" and +build are accepted. Anything else is null. */
export function parseVersion(v: unknown): Parsed | null {
  if (typeof v !== 'string') return null
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/.exec(v.trim())
  if (!m) return null
  return { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ? m[4].split('.') : [] }
}

const numeric = /^\d+$/

/** -1, 0 or 1 as semver orders versions (1.9.0 < 1.10.0; 1.10.0-beta.1 < 1.10.0); null when either is not a version. */
export function compareVersions(a: unknown, b: unknown): -1 | 0 | 1 | null {
  const x = parseVersion(a), y = parseVersion(b)
  if (!x || !y) return null
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] > y.core[i] ? 1 : -1
  if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : x.pre.length ? -1 : 1
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i], q = y.pre[i]
    if (p === undefined) return -1
    if (q === undefined) return 1
    if (p === q) continue
    const pn = numeric.test(p), qn = numeric.test(q)
    if (pn && qn) return Number(p) > Number(q) ? 1 : -1
    if (pn !== qn) return pn ? -1 : 1
    return p > q ? 1 : -1
  }
  return 0
}

export type UpdateResult =
  | { kind: 'latest' }
  | { kind: 'newer'; version: string }
  | { kind: 'offline' }
  | { kind: 'failed' }

/**
 * Asks the website for the newest version and compares it with `current`. A version older than this one (a build ahead of the
 * site) counts as up to date. A page that is not JSON, a version that is not a version, an error status, a timeout, a
 * connection the browser or the page's security policy refuses: all of these are "failed", never a guess. `offline` is only
 * for a browser that says it has no network.
 */
export async function checkForUpdate(url: string, current: string, deps: { fetchFn?: typeof fetch; online?: () => boolean; timeoutMs?: number } = {}): Promise<UpdateResult> {
  const fetchFn = deps.fetchFn ?? fetch
  const online = deps.online ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false)
  if (!online()) return { kind: 'offline' }
  try {
    const res = await fetchFn(url, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(deps.timeoutMs ?? 8000) })
    if (!res.ok) return { kind: 'failed' }
    const body = await res.json() as { version?: unknown }
    const order = compareVersions(body?.version, current)
    if (order === null) return { kind: 'failed' }
    return order > 0 ? { kind: 'newer', version: String(body.version).trim().replace(/^v/, '') } : { kind: 'latest' }
  } catch {
    return online() ? { kind: 'failed' } : { kind: 'offline' }
  }
}

/** The pages of the website the About card links to; Russian has its own, any other language reads the English ones. */
export function siteLinks(homepage: string, lang: string) {
  const base = (homepage || 'https://folkbranch.com').replace(/\/+$/, '')
  const at = (path: string) => `${base}${lang === 'ru' ? '/ru' : ''}${path}`
  return { home: lang === 'ru' ? `${base}/ru/` : `${base}/`, changelog: at('/changelog/'), install: at('/install/'), privacy: at('/privacy/') }
}
