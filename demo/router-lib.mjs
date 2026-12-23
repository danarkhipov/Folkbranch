// The demo router's logic, with the processes left out so tests can drive it with fake slots. docs/DEMO.md explains the whole.
// A slot is one app process with its own data folder and port. A visitor holds one slot until it expires, and what
// ties them together is a cookie the router signs: a slot number and a token the slot remembers.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const COOKIE = 'fb_demo'

// ---- the signed cookie ----------------------------------------------------------------------------------------

export function sign(value, secret) {
  const body = Buffer.from(value).toString('base64url')
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`
}

/** The signed value, or null when the cookie was not signed with this secret. */
export function verify(cookie, secret) {
  const [body, mac, extra] = String(cookie ?? '').split('.')
  if (!body || !mac || extra !== undefined) return null
  const good = createHmac('sha256', secret).update(body).digest()
  const given = Buffer.from(mac, 'base64url')
  if (given.length !== good.length || !timingSafeEqual(given, good)) return null
  return Buffer.from(body, 'base64url').toString()
}

export const cookieOf = (header, name) => String(header ?? '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === name)?.slice(1).join('=') ?? null

/** Compared in constant time; an empty secret matches nothing. */
export function sameSecret(given, expected) {
  if (!given || !expected) return false
  const d = (s) => createHash('sha256').update(String(s)).digest()
  return timingSafeEqual(d(given), d(expected))
}

// ---- the slots ------------------------------------------------------------------------------------------------

export function createPool({ size, ttlMs, idleMs, now = Date.now }) {
  const slots = Array.from({ length: size }, (_, id) => ({ id, ready: false, visitor: null, owner: null, lang: 'en', startedAt: 0, lastSeen: 0, reported: 0, wipePending: false }))
  const starts = []
  const endsAt = (s) => Math.min(s.startedAt + ttlMs, s.lastSeen + idleMs)
  return {
    slots,
    /** A free, ready slot for this language (one already in it, or else any), taken for a new visitor; null when none. */
    assign(lang, owner = null) {
      const free = slots.filter((s) => s.ready && !s.visitor)
      const slot = free.find((s) => s.lang === lang) ?? free[0]
      if (!slot) return null
      slot.visitor = randomBytes(12).toString('hex')
      slot.owner = owner
      slot.startedAt = slot.lastSeen = now()
      starts.push(now())
      return { slot, token: slot.visitor, needsReset: slot.lang !== lang }
    },
    /** 'ok' while this visitor still holds the slot, 'ended' once they do not. */
    check(id, token) {
      const s = slots[id]
      if (!s || !s.visitor || s.visitor !== token) return 'ended'
      return now() >= endsAt(s) ? 'ended' : 'ok'
    },
    /** Minutes until this address's copy ends (at least one), or 0 when it holds none. */
    minutesLeftFor(owner) {
      const s = owner && slots.find((x) => x.owner === owner && x.visitor && now() < endsAt(x))
      return s ? Math.max(1, Math.ceil((endsAt(s) - now()) / 60_000)) : 0
    },
    /** Whether this address already holds a copy that has not ended. */
    liveFor(owner) { return !!owner && slots.some((s) => s.owner === owner && s.visitor && now() < endsAt(s)) },
    touch(id) { if (slots[id]) slots[id].lastSeen = now() },
    /** Slots whose visitor has used up the time or been idle too long. */
    expired() { return slots.filter((s) => s.visitor && now() >= endsAt(s)) },
    /** Minutes until the next visitor leaves, at least one. */
    minutesToFree() {
      const ends = slots.filter((s) => s.visitor).map(endsAt)
      return ends.length ? Math.max(1, Math.ceil((Math.min(...ends) - now()) / 60_000)) : 1
    },
    stats() {
      const hour = now() - 3_600_000
      while (starts.length && starts[0] < hour) starts.shift()
      return {
        slots: slots.length,
        inUse: slots.filter((s) => s.visitor).length,
        free: slots.filter((s) => s.ready && !s.visitor).length,
        starting: slots.filter((s) => !s.ready).length,
        startsLastHour: starts.length,
      }
    },
  }
}

/** At most `max` starts per key in `windowMs`. */
export function createLimiter({ max, windowMs, now = Date.now }) {
  const seen = new Map()
  const kept = (key) => (seen.get(key) ?? []).filter((x) => now() - x < windowMs)
  return {
    /** Whether a start would be let through, counting nothing. */
    peek(key) { return kept(key).length < max },
    /** Counts one start. */
    hit(key) { seen.set(key, [...kept(key), now()]) },
    /** Takes back the latest count of a start that came to nothing. */
    undo(key) { seen.set(key, kept(key).slice(0, -1)) },
    allow(key) {
      const t = now()
      const kept = (seen.get(key) ?? []).filter((x) => t - x < windowMs)
      if (kept.length >= max) { seen.set(key, kept); return false }
      seen.set(key, [...kept, t])
      if (seen.size > 5000) for (const [k, v] of seen) if (!v.some((x) => t - x < windowMs)) seen.delete(k)
      return true
    },
  }
}

// ---- the pages ------------------------------------------------------------------------------------------------

const WORDS = {
  en: {
    title: 'Folkbranch demo', lead: 'Try Folkbranch with an invented family. You get your own copy, signed in as its owner. Nothing to sign up for.',
    start: 'Start the demo', note: 'Your copy is deleted after an hour, or after 20 minutes of silence. Do not upload real family data.',
    busyTitle: 'All demo copies are in use.', busy: (n) => `All demo copies are in use. Try again in about ${n} ${n === 1 ? 'minute' : 'minutes'}.`,
    endedTitle: 'Your demo has ended', ended: 'Your demo has ended. Start again for a fresh copy.', again: 'Start again',
    limit: 'Too many demos from your connection. Try again later.', already: (n) => `A demo copy from your connection is already running and ends in about ${n} ${n === 1 ? 'minute' : 'minutes'}. Open this site in the browser where you started it, or come back then.`, alreadyStarting: 'A demo copy from your connection is being prepared. Wait a moment and reload this page, or open this site in the browser where you started it.', slow: 'The request took too long. Go back and try again.', big: 'The request was too large.', check: 'The check did not pass. Go back and try again.',
    starting: 'The demo copy is starting. This page reloads by itself.', broken: 'The demo is not answering. Try again in a moment.', other: 'Русский',
    loading: 'Loading',
  },
  ru: {
    title: 'Демо Folkbranch', lead: 'Попробуйте Folkbranch на выдуманной семье. Вы получите свою копию и войдёте в неё владельцем. Регистрация не нужна.',
    start: 'Начать демо', note: 'Копия удаляется через час или через 20 минут без действий. Не загружайте настоящие семейные данные.',
    busyTitle: 'Все копии демо заняты.', busy: (n) => `Все копии демо заняты. Попробуйте снова примерно через ${n} мин.`,
    endedTitle: 'Ваше демо закончилось', ended: 'Ваше демо закончилось. Начните заново, чтобы получить новую копию.', again: 'Начать заново',
    limit: 'С вашего подключения слишком много запусков демо. Попробуйте позже.', already: (n) => `С вашего подключения уже запущена копия демо, она закончится примерно через ${n} мин. Откройте сайт в том браузере, где вы её начали, или зайдите позже.`, alreadyStarting: 'Копия демо для вашего подключения ещё готовится. Подождите немного и обновите страницу или откройте сайт в том браузере, где вы её начали.', slow: 'Запрос шёл слишком долго. Вернитесь назад и попробуйте ещё раз.', big: 'Запрос слишком большой.', check: 'Проверка не пройдена. Вернитесь назад и попробуйте ещё раз.',
    starting: 'Копия демо запускается. Страница обновится сама.', broken: 'Демо не отвечает. Попробуйте ещё раз через минуту.', other: 'English',
    loading: 'Загрузка',
  },
}

/** Russian for a browser that asks for it first, English for the rest. */
export const langOfHeader = (accept) => (/^\s*ru\b/i.test(String(accept ?? '')) ? 'ru' : 'en')

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// The app's loader (components/ui/loader.tsx, components/ui/loader-css.ts), copied: these pages are served without the app. The mark
// makes whole turns; it shows after 0.4 s (fb-wait), so a copy that is ready at once shows nothing. tests/loader.test.ts
// keeps the copy in step.
export const MARK_FIRST = 'M15.37 57.13L14.56 55.49L13.89 53.84L13.27 52.05L12.73 50.14L12.26 48.14L11.89 46.07L11.60 43.93L11.41 41.76L11.33 39.56L11.35 37.36L11.49 35.17L11.74 33.01L12.11 30.89L12.61 28.83L13.23 26.85L13.97 24.95L14.84 23.16L15.85 21.48L16.98 19.92L18.25 18.50L19.66 17.20L21.23 16.05L22.97 15.05L24.90 14.21L27.03 13.54L29.39 13.06L30.70 12.96L32.00 12.99L33.21 13.14L34.35 13.41L35.41 13.77L36.39 14.24L37.30 14.79L38.12 15.42L38.87 16.12L39.53 16.88L40.10 17.69L40.59 18.55L40.98 19.43L41.27 20.34L41.46 21.26L41.55 22.18L41.54 23.09L41.42 23.97L41.20 24.84L40.87 25.67L40.43 26.48L39.87 27.25L39.18 27.98L38.34 28.66L37.34 29.29L36.06 29.90A2.30 2.30 0 0 0 37.94 34.10L39.49 33.44L40.99 32.58L42.33 31.59L43.50 30.46L44.49 29.23L45.30 27.91L45.93 26.52L46.37 25.08L46.63 23.60L46.72 22.11L46.65 20.62L46.41 19.14L46.02 17.69L45.48 16.27L44.79 14.91L43.96 13.60L42.99 12.37L41.88 11.22L40.63 10.18L39.26 9.25L37.76 8.46L36.15 7.81L34.42 7.32L32.60 7.00L30.68 6.87L28.61 6.94L25.63 7.40L22.82 8.13L20.20 9.13L17.77 10.37L15.53 11.85L13.50 13.52L11.67 15.38L10.04 17.40L8.60 19.55L7.35 21.82L6.28 24.17L5.38 26.61L4.64 29.11L4.05 31.65L3.61 34.23L3.30 36.83L3.13 39.43L3.08 42.02L3.16 44.59L3.35 47.13L3.65 49.63L4.06 52.06L4.57 54.43L5.18 56.71L5.89 58.91L6.63 60.87A4.75 4.75 0 0 0 15.37 57.13Z'
export const MARK_SECOND = 'M48.63 6.87L49.44 8.51L50.11 10.16L50.73 11.95L51.27 13.86L51.74 15.86L52.11 17.93L52.40 20.07L52.59 22.24L52.67 24.44L52.65 26.64L52.51 28.83L52.26 30.99L51.89 33.11L51.39 35.17L50.77 37.15L50.03 39.05L49.16 40.84L48.15 42.52L47.02 44.08L45.75 45.50L44.34 46.80L42.77 47.95L41.03 48.95L39.10 49.79L36.97 50.46L34.61 50.94L33.30 51.04L32.00 51.01L30.79 50.86L29.65 50.59L28.59 50.23L27.61 49.76L26.70 49.21L25.88 48.58L25.13 47.88L24.47 47.12L23.90 46.31L23.41 45.45L23.02 44.57L22.73 43.66L22.54 42.74L22.45 41.82L22.46 40.91L22.58 40.03L22.80 39.16L23.13 38.33L23.57 37.52L24.13 36.75L24.82 36.02L25.66 35.34L26.66 34.71L27.94 34.10A2.30 2.30 0 0 0 26.06 29.90L24.51 30.56L23.01 31.42L21.67 32.41L20.50 33.54L19.51 34.77L18.70 36.09L18.07 37.48L17.63 38.92L17.37 40.40L17.28 41.89L17.35 43.38L17.59 44.86L17.98 46.31L18.52 47.73L19.21 49.09L20.04 50.40L21.01 51.63L22.12 52.78L23.37 53.82L24.74 54.75L26.24 55.54L27.85 56.19L29.58 56.68L31.40 57.00L33.32 57.13L35.39 57.06L38.37 56.60L41.18 55.87L43.80 54.87L46.23 53.63L48.47 52.15L50.50 50.48L52.33 48.62L53.96 46.60L55.40 44.45L56.65 42.18L57.72 39.83L58.62 37.39L59.36 34.89L59.95 32.35L60.39 29.77L60.70 27.17L60.87 24.57L60.92 21.98L60.84 19.41L60.65 16.87L60.35 14.37L59.94 11.94L59.43 9.57L58.82 7.29L58.11 5.09L57.37 3.13A4.75 4.75 0 0 0 48.63 6.87Z'
export const LOADER_CSS = `.fb-loader{display:block;flex:none;box-sizing:border-box;width:34px;height:34px;contain:layout size;will-change:transform,opacity;transform-origin:50% 50%;animation:fb-turn 1.8s cubic-bezier(.5,.1,.5,.9) infinite}
.fb-loader svg{display:block;width:100%;height:100%;overflow:visible}
.fb-loader .a{fill:var(--fb-a,var(--ink,#2a2620))}.fb-loader .b{fill:var(--fb-b,var(--accent,#a4502e))}
.fb-wait .fb-loader{animation:fb-appear .3s ease-out .4s both,fb-turn 1.8s cubic-bezier(.5,.1,.5,.9) .4s infinite}
@keyframes fb-turn{0%{transform:rotate(0deg)}50%{transform:rotate(180deg)}100%{transform:rotate(360deg)}}
@keyframes fb-appear{from{opacity:0}to{opacity:1}}
@keyframes fb-fade{0%,100%{opacity:1}50%{opacity:.45}}
@media (prefers-reduced-motion:reduce){.fb-loader{animation:fb-fade 2.6s ease-in-out infinite!important}.fb-wait .fb-loader{animation:fb-appear .3s ease-out .4s both,fb-fade 2.6s ease-in-out .4s infinite!important}}
.fb-loader-inline{display:flex;align-items:center;gap:12px}
.fb-loader-words{position:absolute;top:calc(100% + 26px);left:50%;width:min(88vw,30rem);height:3em;margin-left:calc(min(88vw,30rem)/-2);text-align:center;font-family:var(--font-serif,Georgia,serif);font-size:17px;line-height:1.5;color:var(--ink-soft,#5d5446)}
.fb-loader-words.flow{position:relative;top:auto;left:auto;width:100%;margin:0;font-size:15px}
.fb-loader-words>span{position:absolute;inset:0;text-wrap:balance;opacity:0;animation:fb-word 25.2s linear infinite both;animation-delay:calc(var(--from,.6s) + var(--i)*1.8s)}
.fb-loader-words.quiet{visibility:hidden}
@keyframes fb-word{0%{opacity:0;transform:translateY(9px);animation-timing-function:cubic-bezier(.2,.7,.3,1)}1.7%,6.3%{opacity:1;transform:translateY(0)}6.3%{animation-timing-function:ease-in}7.5%,100%{opacity:0;transform:translateY(-7px)}}
@keyframes fb-word-still{0%{opacity:1}7.142857%,100%{opacity:0}}
@media (prefers-reduced-motion:reduce){.fb-loader-words>span{animation:fb-word-still 25.2s step-end calc(var(--from,.6s) + var(--i)*1.8s) infinite!important}}
.fb-loader-body{position:relative}
.fb-loader-screen{position:fixed;inset:0;z-index:1;display:grid;place-items:center;pointer-events:none;transition:opacity .2s ease-out}
.fb-loader-screen.cover{z-index:70;background-color:var(--paper,#f7f3ea);background-image:radial-gradient(var(--paper-dot,#d9d2c2) 1px,transparent 1.2px);background-size:22px 22px}
.fb-loader-screen.leaving{opacity:0}
.fb-loader-box{display:grid;place-items:center;margin:0 0 1.25rem}
#fb-start-wait{background:#f7f3ea;pointer-events:auto;z-index:9}
.fb-loader-screen[hidden]{display:none}`
const loaderMark = (lang, cls = '') => `<div class="${cls}" role="status" aria-busy="true" aria-label="${esc(WORDS[lang].loading)}"><div class="fb-loader" style="width:67px;height:67px" aria-hidden="true"><svg viewBox="0 0 64 64"><path class="a" d="${MARK_FIRST}"/><path class="b" d="${MARK_SECOND}"/></svg></div></div>`
// After "Start", the page stays while the copy is got ready (seconds when it is made fresh): the mark covers it then.
// Back to this page from the next one, it is the page again.
const startWait = (lang) => `${loaderMark(lang, 'fb-loader-screen fb-wait').replace('<div ', '<div id="fb-start-wait" hidden ')}<script>(function(){var w=document.getElementById('fb-start-wait');document.querySelectorAll('form[action="/start"]').forEach(function(f){f.addEventListener('submit',function(){w.hidden=false})});addEventListener('pageshow',function(){w.hidden=true})})()</script>`

const shell = (lang, title, body, head = '') => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>${head}<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f7f3ea;color:#2a241c;font:17px/1.5 Georgia,serif}
main{max-width:30rem;padding:2rem 1.25rem;text-align:center}h1{font-size:1.6rem;margin:0 0 .75rem}p{margin:.5rem 0}
button{margin-top:1.25rem;padding:.9rem 2rem;font:600 1.15rem system-ui,sans-serif;color:#f7f3ea;background:#2a241c;border:0;border-radius:.6rem;cursor:pointer}
small,.note{color:#6a5f50;font-size:.9rem}a{color:inherit}.cf-turnstile{margin-top:1rem;display:inline-block}
${LOADER_CSS}</style></head><body><main>${body}</main>${body.includes('action="/start"') ? startWait(lang) : ''}</body></html>`

export function startPage(lang, { siteKey } = {}) {
  const w = WORDS[lang]
  const widget = siteKey ? `<div class="cf-turnstile" data-sitekey="${esc(siteKey)}"></div>` : ''
  const head = siteKey ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' : ''
  return shell(lang, w.title, `<h1>${esc(w.title)}</h1><p>${esc(w.lead)}</p><form method="post" action="/start"><input type="hidden" name="lang" value="${lang}">${widget}<br><button type="submit">${esc(w.start)}</button></form><p class="note">${esc(w.note)}</p><p><small><a href="/?lang=${lang === 'ru' ? 'en' : 'ru'}">${esc(w.other)}</a></small></p>`, head)
}
export const busyPage = (lang, minutes) => shell(lang, WORDS[lang].busyTitle, `<h1>${esc(WORDS[lang].busyTitle)}</h1><p>${esc(WORDS[lang].busy(minutes))}</p>`, '<meta http-equiv="refresh" content="60">')
export const endedPage = (lang) => shell(lang, WORDS[lang].endedTitle, `<h1>${esc(WORDS[lang].endedTitle)}</h1><p>${esc(WORDS[lang].ended)}</p><form method="post" action="/start"><input type="hidden" name="lang" value="${lang}"><button type="submit">${esc(WORDS[lang].again)}</button></form>`)
// While the copy starts, the mark turns at once: the wait is real, and the page reloads every few seconds.
export const noticePage = (lang, key, refresh, arg) => shell(lang, WORDS[lang].title, `${key === 'starting' ? loaderMark(lang, 'fb-loader-box') : ''}<p>${esc(typeof WORDS[lang][key] === 'function' ? WORDS[lang][key](arg) : WORDS[lang][key])}</p><p><a href="/">${esc(WORDS[lang].title)}</a></p>`, refresh ? `<meta http-equiv="refresh" content="${refresh}">` : '')

// ---- the router -----------------------------------------------------------------------------------------------

/** Requests that say nothing about someone being there: an open page's live line and its presence beat. */
const PASSIVE = [/^\/api\/events(\/|$)/, /^\/api\/v1\/presence$/, /^\/api\/health$/]

/** What must be put right before the router may start, or null. */
export function startupProblem({ publicUrl, turnstile, allowNoTurnstile }) {
  if (publicUrl.startsWith('https:') && !turnstile && !allowNoTurnstile) return 'The public demo needs Cloudflare Turnstile: set TURNSTILE_SECRET and TURNSTILE_SITE_KEY (or DEMO_ALLOW_NO_TURNSTILE=1 to run without, and accept that bots can take every copy).'
  return null
}

/** The body of a small form, read within a time and a size: a connection that trickles is cut off. */
const readBody = (req, max = 2048, timeoutMs = 10_000) => new Promise((resolve, reject) => {
  let size = 0
  const parts = []
  const timer = setTimeout(() => reject(Object.assign(new Error('too slow'), { code: 408 })), timeoutMs)
  const done = (fn) => (v) => { clearTimeout(timer); fn(v) }
  resolve = done(resolve)
  reject = done(reject)
  req.on('data', (c) => { size += c.length; if (size > max) reject(Object.assign(new Error('too large'), { code: 413 })); else parts.push(c) })
  req.on('end', () => resolve(Buffer.concat(parts).toString()))
  req.on('error', reject)
})

/** The request, answered by the slot's app: the same method, path and body, streamed both ways. */
function pipeTo(slotPort, req, res, headers, onError) {
  const up = http.request({ host: '127.0.0.1', port: slotPort, method: req.method, path: req.url, headers, agent: false }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers)
    r.pipe(res)
  })
  up.on('error', onError)
  // A page that goes away must free the live line it held.
  res.on('close', () => up.destroy())
  req.pipe(up)
}

export function createRouter({
  secret, size = 8, ttlMs = 60 * 60_000, idleMs = 20 * 60_000, startsPerHour = 3, driver, publicUrl = '', defaultLang = 'en', turnstile = null,
  now = Date.now, log = () => {}, fetchImpl = fetch, port = (id) => 4100 + id,
  /** Tokens all copies together may spend in a UTC day; then every copy's assistant is switched off until the next day. 0 means no total. */
  totalTokensDay = 0, budgetFile = null,
  /** A header Cloudflare is made to add: only with it is CF-Connecting-IP believed. Without the option the header is trusted as it comes. */
  cfSecret = '', warnAfter = 20, bodyTimeoutMs = 10_000, retryMs = 3000, keepFailures = 3,
}) {
  const pool = createPool({ size, ttlMs, idleMs, now })
  const limiter = createLimiter({ max: startsPerHour, windowMs: 3_600_000, now })
  for (const s of pool.slots) { s.port = port(s.id); s.lang = defaultLang }
  const secure = publicUrl.startsWith('https:')
  const hashIp = (ip) => createHash('sha256').update(`${secret}:${ip}`).digest('hex').slice(0, 10)
  const resetting = new Map()
  /** Addresses with a start in progress, between the check and the copy being given. */
  const starting = new Set()
  let everReady = false
  let stopped = false

  // ---- the total budget ----
  const today = () => new Date(now()).toISOString().slice(0, 10)
  let budget = { day: today(), tokens: 0 }
  try { const b = JSON.parse(fs.readFileSync(budgetFile, 'utf8')); if (b.day === today() && Number.isFinite(b.tokens)) budget = b } catch { /* none yet */ }
  const spentToday = () => (budget.day === today() ? budget.tokens : 0)
  const budgetOut = () => totalTokensDay > 0 && spentToday() >= totalTokensDay
  function addTokens(n) {
    if (budget.day !== today()) budget = { day: today(), tokens: 0 }
    budget.tokens += n
    if (budgetFile) { try { fs.mkdirSync(path.dirname(budgetFile), { recursive: true, mode: 0o700 }); const part = `${budgetFile}.${process.pid}.part`; fs.writeFileSync(part, JSON.stringify(budget), { mode: 0o600, flag: 'w' }); fs.renameSync(part, budgetFile) } catch (e) { log('budget-save-failed', { error: String(e?.message ?? e) }) } }
  }
  const switchOff = (slot) => driver.setAiOff?.(slot, today()).catch((e) => log('ai-off-failed', { slot: slot.id, error: String(e?.message ?? e) }))
  /** What a copy has spent since it was last asked, added to the total; the assistant goes off everywhere when the total is used up. */
  function collect(slot, force = false) {
    if (!(slot.ready || force) || !driver.usage) return Promise.resolve()
    // One reading at a time per copy, against the last figure seen: two at once would add the same tokens twice.
    slot.collecting = (slot.collecting ?? Promise.resolve()).then(async () => {
      let t
      try { t = await driver.usage(slot) } catch { return }
      addTokens(t >= slot.reported ? t - slot.reported : t)
      slot.reported = t
      if (budgetOut()) await Promise.all(pool.slots.filter((s) => s.ready).map(switchOff))
    })
    return slot.collecting
  }
  const pollUsage = () => Promise.all(pool.slots.filter((s) => s.ready && s.visitor).map(collect))

  /**
   * Wipes the slot and starts it fresh in a language. Never throws: a failed start is tried again. A wipe asked for while
   * a reset that keeps the data is running is done again after it, and a copy that will not start with its data is wiped.
   */
  function reset(slot, lang, { keep = false } = {}) {
    if (resetting.has(slot.id)) {
      if (!keep) { slot.wipePending = true; slot.pendingLang = lang }
      return resetting.get(slot.id)
    }
    const wasReady = slot.ready
    slot.ready = false
    const run = (async () => {
      let failures = 0
      // What the copy spent counts toward the total before it is wiped.
      if (wasReady) await collect(slot, true).catch(() => {})
      let keepData = keep
      for (;;) {
        if (stopped) return
        try {
          await driver.stop(slot)
          if (stopped) return
          const wanted = slot.wipePending ? slot.pendingLang ?? lang : lang
          await driver.start(slot, wanted, { keep: keepData && !slot.wipePending && failures < keepFailures })
          slot.lang = wanted
          slot.reported = 0
          // Before the wipe check: the wait can be long enough for the visitor's time to run out.
          if (budgetOut()) await switchOff(slot)
          if (slot.wipePending) { slot.wipePending = false; keepData = false; lang = wanted; continue }
          slot.ready = true
          everReady = true
          return
        } catch (e) {
          failures++
          log('slot-start-failed', { slot: slot.id, error: String(e?.message ?? e) })
          await new Promise((r) => setTimeout(r, retryMs))
        }
      }
    })().finally(() => resetting.delete(slot.id))
    resetting.set(slot.id, run)
    return run
  }

  /** Hands every slot whose time is up back, as a fresh copy. */
  function sweep() {
    const out = pool.expired()
    for (const s of out) {
      log('slot-expired', { slot: s.id })
      s.visitor = null
      s.owner = null
      reset(s, s.lang)
    }
    return out.map((s) => s.id)
  }

  /** A slot's process died by itself: start it again, keeping what the visitor made. */
  function crashed(slot) {
    if (resetting.has(slot.id) || stopped) return
    log('slot-crashed', { slot: slot.id })
    reset(slot, slot.lang, { keep: !!slot.visitor })
  }

  async function verifyTurnstile(token, ip) {
    if (!turnstile) return true
    if (!token) return false
    try {
      const r = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret: turnstile.secret, response: token, ...(ip ? { remoteip: ip } : {}) }) })
      return (await r.json()).success === true
    } catch { return false }
  }

  /** The app's own Set-Cookie lines for the demo owner, from the slot. */
  async function sessionCookies(slot) {
    const res = await fetch(`http://127.0.0.1:${slot.port}/api/demo/session`, { method: 'POST', headers: { 'x-demo-secret': secret } })
    if (!res.ok) throw new Error(`session answered ${res.status}`)
    return res.headers.getSetCookie()
  }

  const html = (res, status, body, extra = {}) => { res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...extra }); res.end(body) }
  /** The visitor's address: Cloudflare's header when it can be believed, else the connection's own. */
  let viaCf = 0
  let direct = 0
  const ipOf = (req) => {
    const peer = String(req.socket.remoteAddress ?? '')
    const cf = req.headers['cf-connecting-ip']
    if (cf && (!cfSecret || sameSecret(req.headers['x-demo-cf'], cfSecret))) { viaCf++; return String(cf) }
    // With the secret set, a request without the header makes everyone share one address: say so, once, before it bites.
    if (cfSecret && ++direct === warnAfter && !viaCf) log('warning', { message: `DEMO_CF_SECRET is set but ${warnAfter} requests carried no valid x-demo-cf header: every visitor shares one address. Check the Cloudflare Transform Rule that adds it.` })
    return cfSecret ? `direct:${peer}` : peer
  }
  // Kept a day past the copy's life, so a visitor who comes back is told that their demo ended, not shown a stranger's start page.
  const routerCookie = (value) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.ceil(ttlMs / 1000) + 86_400}${secure ? '; Secure' : ''}`

  // The interface language is the app's own cookie: the start choice seeds it, so a browser in the other language still gets the copy's language.
  const langCookie = (lang) => `folkbranch-lang=${lang}; Path=/; Max-Age=${Math.ceil(ttlMs / 1000)}; SameSite=Lax${secure ? '; Secure' : ''}`

  async function start(req, res) {
    const ip = ipOf(req)
    const owner = hashIp(ip)
    let form
    try { form = new URLSearchParams(await readBody(req, 2048, bodyTimeoutMs)) } catch (e) {
      const lang = langOfHeader(req.headers['accept-language'])
      res.on('finish', () => req.destroy())
      return html(res, e.code === 413 ? 413 : 408, noticePage(lang, e.code === 413 ? 'big' : 'slow'), { connection: 'close' })
    }
    const lang = form.get('lang') === 'ru' ? 'ru' : form.get('lang') === 'en' ? 'en' : langOfHeader(req.headers['accept-language'])
    if (!limiter.peek(ip)) { log('start-limited', { ip: owner }); return html(res, 429, noticePage(lang, 'limit')) }
    if (starting.has(owner) || pool.liveFor(owner)) {
      log('start-already', { ip: owner })
      // A start still in progress has no confirmed end time (the copy may not even be taken, or is being made fresh), so no time is promised.
      if (starting.has(owner)) return html(res, 429, noticePage(lang, 'alreadyStarting'))
      return html(res, 429, noticePage(lang, 'already', undefined, pool.minutesLeftFor(owner)))
    }
    // The address is taken, and the start counted, before anything is waited for: requests sent together meet the reservation.
    starting.add(owner)
    limiter.hit(ip)
    let kept = false
    try {
      if (!(await verifyTurnstile(form.get('cf-turnstile-response'), ip))) { log('start-check-failed', { ip: owner }); return html(res, 403, noticePage(lang, 'check')) }
      const got = pool.assign(lang, owner)
      if (!got) { log('start-busy', { ip: owner }); return html(res, 503, busyPage(lang, pool.minutesToFree()), { 'retry-after': '60' }) }
      kept = true
      return await give(req, res, got, lang, owner)
    } finally {
      starting.delete(owner)
      // Only a start that got a copy counts against the address.
      if (!kept) limiter.undo(ip)
    }
  }

  async function give(req, res, got, lang, owner) {
    const { slot, token, needsReset } = got
    try {
      // A copy in the other language is made fresh in this one; the visitor's time starts when it is ready.
      if (needsReset) await reset(slot, lang)
      slot.startedAt = slot.lastSeen = now()
      const cookies = await sessionCookies(slot)
      log('start', { slot: slot.id, ip: owner, lang })
      res.writeHead(303, { location: '/', 'cache-control': 'no-store', 'set-cookie': [...cookies, routerCookie(sign(`${slot.id}:${token}`, secret)), langCookie(lang)] })
      res.end()
    } catch (e) {
      log('start-failed', { slot: slot.id, error: String(e?.message ?? e) })
      slot.visitor = null
      slot.owner = null
      reset(slot, slot.lang)
      html(res, 503, noticePage(lang, 'broken', 5))
    }
  }

  function proxy(req, res, slot, lang) {
    if (!slot.ready) return html(res, 503, noticePage(lang, 'starting', 3), { 'retry-after': '3' })
    const path = new URL(req.url, 'http://x').pathname
    if (!PASSIVE.some((p) => p.test(path))) pool.touch(slot.id)
    const headers = { ...req.headers }
    delete headers['x-demo-secret']
    delete headers['x-demo-cf']
    // The visitor's own cookies reach the app; the router's cookie does not.
    const rest = String(headers.cookie ?? '').split(/;\s*/).filter((c) => c && !c.startsWith(`${COOKIE}=`)).join('; ')
    if (rest) headers.cookie = rest
    else delete headers.cookie
    headers['x-forwarded-for'] = ipOf(req)
    headers['x-forwarded-host'] = req.headers.host ?? ''
    headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] ?? (secure ? 'https' : 'http')
    pipeTo(slot.port, req, res, headers, () => { if (!res.headersSent) html(res, 502, noticePage(lang, 'broken', 5)); else res.destroy() })
  }

  async function handle(req, res) {
    try {
      const url = new URL(req.url, 'http://x')
      const lang = url.searchParams.get('lang') === 'ru' ? 'ru' : url.searchParams.get('lang') === 'en' ? 'en' : langOfHeader(req.headers['accept-language'])
      // Up only once a copy has been ready: a release that cannot start is seen as broken, and a busy demo is not.
      if (url.pathname === '/health') { res.writeHead(everReady ? 200 : 503, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: everReady })) }
      if (url.pathname === '/stats') {
        if (!sameSecret(req.headers['x-demo-secret'], secret)) { res.writeHead(404); return res.end() }
        res.writeHead(200, { 'content-type': 'application/json' })
        return res.end(JSON.stringify({ ...pool.stats(), tokensToday: spentToday(), assistantOff: budgetOut() }))
      }
      const payload = verify(cookieOf(req.headers.cookie, COOKIE), secret)
      const [slotId, token] = payload ? payload.split(':') : []
      const live = payload ? pool.check(Number(slotId), token) === 'ok' : false
      if (req.method === 'POST' && url.pathname === '/start') {
        if (live) { req.resume(); res.writeHead(303, { location: '/' }); return res.end() }
        return start(req, res)
      }
      if (live) return proxy(req, res, pool.slots[Number(slotId)], lang)
      if (payload) {
        if (url.pathname.startsWith('/api/')) { res.writeHead(401, { 'content-type': 'application/json' }); return res.end('{"error":"Your demo has ended"}') }
        return html(res, 200, endedPage(lang))
      }
      if (req.method === 'GET' && url.pathname === '/') return html(res, 200, startPage(lang, { siteKey: turnstile?.siteKey }))
      res.writeHead(302, { location: '/' })
      res.end()
    } catch (e) {
      log('router-error', { error: String(e?.message ?? e) })
      if (!res.headersSent) res.writeHead(500)
      res.end()
    }
  }

  return {
    pool, handle, sweep, crashed, reset, hashIp, pollUsage, collect,
    /** After this no copy is started again: a reset in progress ends, and the caller stops the rest. */
    stop() { stopped = true },
    /** Resolves when no reset is running. */
    idle: () => Promise.all([...resetting.values()]),
    /** Starts every slot at once; resolves when all are ready. */
    init: () => Promise.all(pool.slots.map((s) => reset(s, defaultLang))),
  }
}
