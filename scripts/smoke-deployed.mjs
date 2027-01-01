#!/usr/bin/env node
// `pnpm smoke <url>`: the first minute after a deploy. Read-only and without credentials: nothing is written, nobody signs in.
//   pnpm smoke https://demo.folkbranch.com
//   pnpm smoke https://family.example.org --json         the results as JSON too
//   SMOKE_COOKIE='name=value' pnpm smoke <url>           also follow the live channel with a session you already have
//                                                       (copied from your own browser; it is only read, never stored)
// What it checks: /api/health; /api/version (a build, the protocol, no caching); the security headers; the app shell (/ goes to a
// sign-in page that loads with its scripts); every script and style the page names answers 200 with long caching; the live
// channel (/api/events) answers at once through the proxy (401 without a session: not held, not buffered, not a 5xx), and with
// SMOKE_COOKIE its first event (the version) arrives within 5 s and the stream is not compressed and says no-cache, no-transform,
// X-Accel-Buffering: no; the scripts of the build seen by the previous smoke run on this
// address still load (open tabs of the old build), or a warning says they are gone.
// Exit 1 when a check fails; warnings do not fail. See docs/TESTING.md, "After a deploy".
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const argv = process.argv.slice(2)
const base = argv.find((a) => /^https?:\/\//.test(a))
if (!base) { console.error('smoke: give the address, e.g. pnpm smoke https://demo.folkbranch.com'); process.exit(2) }
const B = base.replace(/\/+$/, '')
const https = B.startsWith('https:')
const rows = []
const add = (level, name, detail = '') => { rows.push({ level, name, detail }); console.log(`${level.padEnd(4)} ${name}${detail ? ` · ${detail}` : ''}`) }
const pass = (n, d) => add('PASS', n, d), warn = (n, d) => add('WARN', n, d), fail = (n, d) => add('FAIL', n, d)
const check = (cond, n, d, soft = false) => (cond ? pass(n, d) : soft ? warn(n, d) : fail(n, d))
const get = async (p, init = {}) => {
  const t = Date.now()
  const url = new URL(p, B + '/')
  if (url.origin !== new URL(B).origin) throw new Error('Expected a same-origin URL')
  const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(init.timeout ?? 15000), headers: { 'user-agent': 'folkbranch-smoke', ...(init.headers ?? {}) } })
  return Object.assign(r, { ms: Date.now() - t })
}

// Health and version.
let build = null
try {
  const h = await get('/api/health')
  const j = await h.json().catch(() => null)
  check(h.status === 200 && j?.ok === true, '/api/health', `${h.status} ${JSON.stringify(j)} in ${h.ms} ms`)
} catch (e) { fail('/api/health', e.message) }
try {
  const v = await get('/api/version')
  const j = await v.json().catch(() => null)
  build = j?.build ?? null
  check(v.status === 200 && j?.state === 'ready' && !!j?.build && Number.isInteger(j?.protocol), '/api/version', `${v.status} build ${j?.build} protocol ${j?.protocol} (clients ${j?.minClientProtocol}-${j?.maxClientProtocol})`)
  check(/no-store/.test(v.headers.get('cache-control') ?? ''), '/api/version is not cached', v.headers.get('cache-control') ?? 'no cache-control')
  check(!!v.headers.get('x-folkbranch-server'), 'the server names its build in a header', v.headers.get('x-folkbranch-server') ?? 'missing (a proxy may strip it)', true)
} catch (e) { fail('/api/version', e.message) }

// The app shell: / sends a visitor to a sign-in page (or the demo's door), which loads.
let html = '', landing = '/'
try {
  let r = await get('/')
  for (let hop = 0; hop < 5 && r.status >= 300 && r.status < 400; hop++) { landing = new URL(r.headers.get('location'), B + landing).pathname; r = await get(landing) }
  html = await r.text()
  check(r.status === 200 && /<html[^>]*lang=/.test(html), 'the app shell loads', `/ → ${landing} ${r.status} in ${r.ms} ms`)
  check(!/updating or unreachable/i.test(html), 'the page does not say the archive is unreachable')
  const h = r.headers
  check(h.get('x-content-type-options') === 'nosniff', 'X-Content-Type-Options: nosniff', h.get('x-content-type-options') ?? 'missing')
  check(/frame-ancestors 'none'/.test(h.get('content-security-policy') ?? '') || /deny/i.test(h.get('x-frame-options') ?? ''), 'the page cannot be framed', h.get('x-frame-options') ?? 'no X-Frame-Options')
  check(!!h.get('content-security-policy'), 'Content-Security-Policy', (h.get('content-security-policy') ?? 'missing').slice(0, 60) + '…')
  check(/no-referrer/.test(h.get('referrer-policy') ?? ''), 'Referrer-Policy: no-referrer', h.get('referrer-policy') ?? 'missing')
  check(/noindex/.test(h.get('x-robots-tag') ?? ''), 'search engines are kept out (X-Robots-Tag)', h.get('x-robots-tag') ?? 'missing')
  if (https) check(/max-age=\d{6,}/.test(h.get('strict-transport-security') ?? ''), 'HTTPS is enforced (Strict-Transport-Security)', h.get('strict-transport-security') ?? 'missing: set it at the proxy', true)
  check(!h.get('x-powered-by'), 'no X-Powered-By header', h.get('x-powered-by') ?? '')
} catch (e) { fail('the app shell loads', e.message) }
try {
  const r = await get('/login')
  const t = await r.text()
  check(r.status === 200 && /_next\/static\//.test(t), 'the sign-in page loads', `${r.status} in ${r.ms} ms`)
  if (!html) html = t
} catch (e) { fail('the sign-in page loads', e.message) }

// The page's own files: every one answers, with long caching.
const assets = [...new Set([...html.matchAll(/\/_next\/static\/[^"'\s)\\]+\.(?:js|css)/g)].map((m) => m[0]))]
if (!assets.length) fail('the page names its scripts', 'no /_next/static file in the HTML')
let missing = 0, uncached = 0
for (const a of assets.slice(0, 40)) {
  try { const r = await get(a); if (r.status !== 200) missing++; else if (!/immutable|max-age=\d{5,}/.test(r.headers.get('cache-control') ?? '')) uncached++; await r.arrayBuffer() } catch { missing++ }
}
if (assets.length) {
  check(!missing, 'every script and style of the page loads', `${Math.min(assets.length, 40) - missing} of ${Math.min(assets.length, 40)}`)
  check(!uncached, 'they are cached for long (immutable)', `${uncached} without long caching`, true)
}

// The live channel: it must answer at once through the proxy, not be held or buffered.
try {
  const r = await get('/api/events', { timeout: 10000 })
  check(r.status === 401 || r.status === 200, '/api/events answers through the proxy', `${r.status} in ${r.ms} ms (401 without a session is right)`)
  check(r.ms < 3000, '/api/events is not held by the proxy', `${r.ms} ms`)
  await r.body?.cancel()
} catch (e) { fail('/api/events answers through the proxy', e.message) }
if (process.env.SMOKE_COOKIE) {
  const t = Date.now()
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), 5000)
  try {
    // A browser offers compression: a stream that comes back compressed is held by an encoder somewhere (Caddy `encode`, nginx gzip, a CDN).
    const r = await fetch(B + '/api/events', { headers: { cookie: process.env.SMOKE_COOKIE, accept: 'text/event-stream', 'accept-encoding': 'gzip, zstd, br' }, signal: ac.signal })
    check(r.status === 200 && /text\/event-stream/.test(r.headers.get('content-type') ?? ''), 'the live channel opens with your session', `${r.status} ${r.headers.get('content-type')}`)
    check(!r.headers.get('content-encoding'), 'the live channel is not compressed on the way', r.headers.get('content-encoding') ?? 'no Content-Encoding')
    check(/no-transform/.test(r.headers.get('cache-control') ?? '') && /no-cache/.test(r.headers.get('cache-control') ?? ''), 'the live channel says no-cache, no-transform', r.headers.get('cache-control') ?? 'missing')
    // nginx and Cloudflare read this one; a proxy of yours may strip it, so only a warning.
    check((r.headers.get('x-accel-buffering') ?? '').toLowerCase() === 'no', 'the live channel says X-Accel-Buffering: no', r.headers.get('x-accel-buffering') ?? 'missing (a proxy may strip it)', true)
    const reader = r.body.getReader(); let text = ''
    while (!/event: version/.test(text)) { const { value, done } = await reader.read(); if (done) break; text += new TextDecoder().decode(value) }
    const v = text.match(/event: version\ndata: (.+)/)?.[1]
    check(!!v, 'its first event (the version) arrives at once: nothing buffers it', `${Date.now() - t} ms${v ? `, build ${JSON.parse(v).build}` : ''}`)
    if (v && build) check(JSON.parse(v).build === build, 'the live channel and /api/version name the same build (one server answers)', `${JSON.parse(v).build} / ${build}`, true)
  } catch (e) { fail('the live channel sends its first event within 5 s', e.name === 'AbortError' ? 'nothing within 5 s: a proxy buffers the stream (Caddy encode, nginx proxy_buffering, a CDN)' : e.message) } finally { clearTimeout(timer); ac.abort() }
} else warn('the live channel with a session', 'not checked: set SMOKE_COOKIE to a session cookie of yours to check that its first event is not buffered')

// The previous build's files: open tabs of the old build ask for them.
const memo = path.join(root, '.local/smoke', `${new URL(B).host.replace(/[^a-zA-Z0-9.-]/g, '_')}.json`)
let prev = null
try { prev = JSON.parse(readFileSync(memo, 'utf8')) } catch {}
if (prev && prev.build && build && prev.build !== build && Array.isArray(prev.assets)) {
  let gone = 0
  for (const a of prev.assets.slice(0, 20)) {
    if (typeof a !== 'string' || !/^\/_next\/static\/(?:[\w.~@+-]+\/)*[\w.~@+-]+\.(?:js|css)$/.test(a) || a.split('/').includes('..')) { gone++; continue }
    try { const r = await get(a); if (r.status !== 200) gone++; await r.arrayBuffer() } catch { gone++ }
  }
  check(!gone, 'the previous build\'s scripts still load (tabs left open keep working until they reload)', `${prev.assets.slice(0, 20).length - gone} of ${prev.assets.slice(0, 20).length} from build ${prev.build}`, true)
} else if (prev) pass('previous build', `same build as the last smoke run (${build})`)
if (build) { mkdirSync(path.dirname(memo), { recursive: true }); writeFileSync(memo, JSON.stringify({ build, assets, at: new Date().toISOString() }, null, 1)) }

const fails = rows.filter((r) => r.level === 'FAIL').length, warns = rows.filter((r) => r.level === 'WARN').length
console.log(`\n${fails ? 'FAIL' : 'PASS'} ${B}: ${rows.length - fails - warns} passed, ${warns} warnings, ${fails} failed`)
if (argv.includes('--json')) console.log(JSON.stringify({ url: B, build, ok: !fails, rows }, null, 1))
process.exit(fails ? 1 : 0)
