// Shared by the browser checks in tests/ui: a result line per check, a signed-in browser, screenshots for the pull request.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { cookiesFor } from './serve.mjs'

export const O = process.env.FG_URL
export const COOKIE = process.env.FG_COOKIE
if (!O || !COOKIE) { console.error('Run through `node scripts/ui-check.mjs`, which starts the app and sets FG_URL and FG_COOKIE.'); process.exit(2) }
export const SHOTS = path.resolve(process.env.UI_SHOTS ?? 'ui-shots')
mkdirSync(SHOTS, { recursive: true })
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
/** One line per check: PASS or FAIL, and the number to look at when it fails. */
export const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' · ' + detail : ''}`); if (!cond) failed++ }
export const finish = () => { console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0) }

/** Chrome by default (CI); FG_CHANNEL=bundled uses Playwright's own Chromium, with no keychain prompt on a Mac. */
export const browser = () => chromium.launch({ headless: true, ...(process.env.FG_CHANNEL === 'bundled' ? { args: ['--use-mock-keychain', '--password-store=basic'] } : { channel: process.env.FG_CHANNEL || 'chrome' }) })
/** Sizes people use: a small phone, a large phone, a tablet, a laptop. */
export const SIZES = { 'phone-375': { width: 375, height: 812 }, 'phone-390': { width: 390, height: 844 }, 'tablet-768': { width: 768, height: 1024 }, 'desktop-1440': { width: 1440, height: 900 } }
export const isPhone = (v) => v.width <= 640

/** A page signed in as the owner, at a size; touch and a phone's pixel density when it is a phone. */
export async function open(br, size, { lang } = {}) {
  const phone = isPhone(size)
  const ctx = await br.newContext({ viewport: size, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 3 : 1, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(O, COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  if (lang) await ctx.addCookies([{ name: 'folkbranch-lang', value: lang, url: O }])
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)))
  return { page, ctx, errors }
}
export const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
/** The map with faces on it. */
export async function openMap(page, query = '') {
  await page.goto(`${O}/?view=map${query}`)
  await page.locator('.map-face').first().waitFor({ state: 'attached', timeout: 60000 })
  await sleep(1500)
}

/**
 * A fault-injecting layer for the saves of a page. Every PATCH to /api/v1/pages/<id> takes the next step of the plan, then the
 * default step. Steps: 'pass'; 'abort' (the connection fails); 'lost' (the server gets the request and does it, the answer never
 * arrives); 'hang' (no answer at all); a status number (500, 401, 409 ...); { status, retryAfter } (an answer with Retry-After);
 * { delay: ms } (the request is held, then goes through). `sent` lists what the page tried, with the time and the body.
 */
export function faults(page, { method = 'PATCH', match = /\/api\/v1\/pages\/[^/?]+$/ } = {}) {
  const f = {
    plan: [], fallback: 'pass', sent: [], released: false,
    /** The bodies that were sent, as text of the first paragraph block. */
    texts: () => f.sent.map((s) => textOf(s.body?.content)),
    stop: async () => { f.released = true; await page.unroute(match, handler).catch(() => {}) },
  }
  const handler = async (route) => {
    const req = route.request()
    if (req.method() !== method) return route.fallback()
    const step = f.plan.length ? f.plan.shift() : f.fallback
    let body = null
    try { body = req.postDataJSON() } catch {}
    f.sent.push({ at: Date.now(), body, step })
    if (step === 'pass') return route.continue()
    if (step === 'abort') return route.abort('failed')
    if (step === 'lost') { await route.fetch(); return route.abort('failed') }
    if (step === 'hang') return new Promise((resolve) => { const t = setInterval(() => { if (f.released) { clearInterval(t); resolve() } }, 200) })
    if (typeof step === 'number') return route.fulfill({ status: step, contentType: 'application/json', body: JSON.stringify({ error: `injected ${step}` }) })
    if (step.delay) { await sleep(step.delay); return route.continue() }
    if (step.status) return route.fulfill({ status: step.status, headers: { 'retry-after': String(step.retryAfter ?? 1) }, contentType: 'application/json', body: JSON.stringify({ error: `injected ${step.status}` }) })
    return route.continue()
  }
  page.route(match, handler)
  return f
}
/** The plain text of a document (BlockNote blocks). */
export const textOf = (blocks) => (blocks ?? []).map((b) => [...(Array.isArray(b.content) ? b.content : []).map((c) => c.text ?? ''), textOf(b.children)].join('')).join('\n')

// History, Review and the chart actions move into More on compact screens.
export async function revealChartActions(page) {
  const { width, height } = page.viewportSize()
  if (width > 640 && (width >= 1000 || height > 500)) return
  await page.locator('nav.main-bar').getByRole('button', { name: 'More', exact: true }).click()
  await page.locator('.mobile-actions').waitFor()
}

/**
 * Presses a button of the main bar by its name; on a phone, where Settings, History and the chart's actions are rows of the More
 * menu and not places of the bar, it opens More first. `name` is a string (exact) or a pattern.
 */
export async function pressBar(page, name) {
  const direct = page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first()
  const phone = (await page.locator('nav.main-bar.phone-bar').count()) > 0
  if (!phone || (await page.locator('nav.main-bar.phone-bar').getByRole('button', { name, exact: typeof name === 'string' }).count())) return direct.click()
  await page.locator('nav.main-bar').getByRole('button', { name: /^(More|Ещё|Plus|Mehr)/ }).click()
  await page.locator('.mobile-actions').waitFor()
  await page.locator('.mobile-actions').getByRole('button', { name, exact: typeof name === 'string' }).first().click()
  // The menu fades out first: a query for the one dialog must not meet it on its way.
  await page.locator('.mobile-actions').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
}

// On a phone the list opens from the page line. A narrow desktop card
// groups it with the headings of this page under Contents.
export async function showPageList(page) {
  const direct = page.locator('[data-all-pages]')
  if (await direct.isVisible()) return direct.click()
  await page.locator('aside.panel [data-page-contents]').click()
  await page.locator('[data-open-page-list]').click()
}

// The chart comes out in waves (1.12), the outer people last: it is left alone once its cards and badges stand where they will stay.
export const openSettledChart = async (page, path = '/') => {
  await page.goto(O + path); await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  const stands = () => page.evaluate(() => [...document.querySelectorAll('.pcard, .geno-mark')].map((el) => { const r = el.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y)},${getComputedStyle(el).opacity}` }).join(';'))
  let last = '', same = 0
  for (let i = 0; i < 50 && same < 4; i++) { await sleep(400); const now = await stands(); same = now === last ? same + 1 : 0; last = now }
  if (same < 4) throw new Error("Chart failed to settle")
  await sleep(300)
}
