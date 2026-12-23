// The app is the screen: the page has no scroll of its own, and the foot of the app (bars, rail, timeline, dialogs) stays on
// it, also in a browser whose own bar covers part of the height the page is laid out in (a browser built into another
// app on a tablet): there `100vh`, `100dvh` and `position: fixed` measure more than is seen, and only the window's own
// measures tell. Panels and dialogs scroll inside.
import { browser, finish, ok, O, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'
import { api } from './geo.mjs'

const person = (await api('graph')).persons.find((p) => p.givenName === 'Basil')
const br = await browser()

// [width, height the page is laid out in, height of the browser's bar that covers it, touch]
const SIZES = [[820, 1180, 88, true], [1180, 820, 88, true], [1366, 1024, 88, true], [390, 844, 92, true], [844, 390, 50, true], [1440, 900, 0, false]]
const STATES = [['chart', ''], ['card', `p=${person.id}`], ['map', 'view=map'], ['map-card', `view=map&p=${person.id}`], ['print', '']]

/** What a browser with its own bar over the page reports: the seen height in the window's measures, not in CSS units. */
const covered = (bar) => `(() => {
  const seen = () => document.documentElement.clientHeight - ${bar}
  Object.defineProperty(window.visualViewport, 'height', { get: seen, configurable: true })
  Object.defineProperty(window, 'innerHeight', { get: seen, configurable: true })
})()`

for (const [w, h, bar, touch] of SIZES) {
  for (const [name, query] of STATES) {
    const tag = `${w}x${h}${bar ? ` less ${bar}` : ''} ${name}`
    const ctx = await br.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, locale: 'en-GB' })
    await ctx.addCookies(cookiesFor(O, process.env.FG_COOKIE))
    await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
    if (bar) await ctx.addInitScript(covered(bar))
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
    await page.goto(`${O}/?${query}`)
    await page.locator('nav.main-bar').waitFor({ timeout: 60000 })
    await page.locator(query.includes('view=map') ? '.map-bar' : '.pcard').first().waitFor({ timeout: 60000 })
    // A phone opens a person on the map as the followed one, with the card put away.
    if (query.includes('p=') && !(w <= 640 && name === 'map-card')) await page.locator('aside.panel').waitFor({ timeout: 30000 })
    await sleep(1200)
    if (name === 'print') {
      const print = page.getByRole('button', { name: 'Print or picture' })
      if (!(await print.first().isVisible())) { await page.locator('.view-fold, nav.main-bar [aria-label="More"]').filter({ visible: true }).first().click(); await sleep(400) }
      await print.filter({ visible: true }).first().click()
      await page.locator('[data-print=preview]').waitFor({ timeout: 30000 })
      await sleep(600)
    }
    const got = await page.evaluate(([bar, touch]) => {
      const seen = document.documentElement.clientHeight - bar
      const low = []
      for (const sel of ['.main-bar', '.view-bar', '.view-tools', '.map-bar', '.bottom-row', 'aside.panel', '[role=dialog]', '.assistant-entry']) {
        for (const el of document.querySelectorAll(sel)) {
          const r = el.getBoundingClientRect()
          if (r.width && r.height && getComputedStyle(el).visibility !== 'hidden' && (r.bottom > seen + 1 || r.top < -1)) low.push(`${sel} ${Math.round(r.top)}–${Math.round(r.bottom)} of ${seen}`)
        }
      }
      window.scrollTo(0, 500)
      document.body.scrollTop = 500
      const root = getComputedStyle(document.documentElement)
      return {
        low, scrolled: window.scrollY + document.body.scrollTop,
        body: Math.round(document.body.getBoundingClientRect().height), seen,
        // Up and down the bounce is held only under a finger: with a mouse, holding it would take End and Home away (editor-caret).
        locked: root.overflow === 'hidden' && root.overscrollBehaviorX === 'none' && root.overscrollBehaviorY === (touch ? 'none' : 'auto'),
      }
    }, [bar, touch])
    ok(`${tag}: the page is as tall as what is seen and does not scroll`, got.body === got.seen && got.scrolled === 0 && got.locked, JSON.stringify(got))
    ok(`${tag}: bars, panels and dialogs are on the screen`, got.low.length === 0, got.low.slice(0, 4).join(' | '))
    if (name === 'print') {
      const inner = await page.locator('[role=dialog]').last().evaluate((el) => { el.scrollTop = 10000; return { top: el.scrollTop, more: el.scrollHeight - el.clientHeight } })
      ok(`${tag}: the print window scrolls inside itself when it does not fit`, inner.more <= 0 || inner.top > 0, JSON.stringify(inner))
    }
    // On the map the assistant's button stands over the timeline, at its left end: never over bare map beside it.
    // (A phone and a low phone screen have it in the top or bottom bar, and no floating one.)
    const ai = name.startsWith('map') ? await page.evaluate(() => {
      const a = document.querySelector('.bottom-row .assistant-entry')?.getBoundingClientRect(), t = document.querySelector('.map-bar')?.getBoundingClientRect()
      if (!a?.width) return null
      const hit = document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2)
      return { left: Math.round(a.left - t.left), gap: Math.round(t.top - a.bottom), within: a.right <= t.right, free: !!hit?.closest('.assistant-entry') }
    }) : null
    if (name.startsWith('map') && w > 640 && h > 500) ok(`${tag}: the assistant's button stands over the timeline, flush with its left end`, !!ai && Math.abs(ai.left) <= 1 && ai.gap >= 0 && ai.gap <= 16 && ai.within && ai.free, JSON.stringify(ai))
    ok(`${tag}: no script errors`, errors.length === 0, errors.join(' | '))
    await shot(page, `app-shell-${w}x${h}-${name}`)
    await ctx.close()
  }
}
await br.close()
finish()
