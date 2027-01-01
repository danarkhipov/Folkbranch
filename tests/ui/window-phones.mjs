// Windows on phones and a tablet in portrait: no empty band above a window's title, the first line is not under its header,
// nothing is wider than the screen or lies past its edge, the foot can be reached; with the browser's bar over the page (a smaller
// seen height) and with a status bar height reported as the safe area (a browser built into another app does that); and a window
// that closes goes without a flicker: its opacity never rises again, and nothing of it is drawn once it is gone.
import { browser, finish, ok, O, COOKIE, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'

const br = await browser()
const SIZES = [['360x800', 360, 800, 2.75], ['393x851', 393, 851, 2.75], ['412x915', 412, 915, 2.625], ['820x1180', 820, 1180, 2]]
const BAR = 125
const SAFE = 47
const LAYER = '[role=alertdialog], [data-slot=dialog-content], aside.side-sheet:not([hidden]), aside.panel'

/** A phone's page: signed in, touch, the pixel density of the phone; `bar` lays the browser's bar over the top of the page. */
async function phone([, w, h, dpr], variant) {
  const bar = variant === 'bar' ? BAR : 0
  const ctx = await br.newContext({ viewport: { width: w, height: h + bar }, deviceScaleFactor: dpr, hasTouch: true, isMobile: true, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(O, COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  if (variant === 'bar') await ctx.addInitScript(`(() => { const vv = window.visualViewport; Object.defineProperty(vv, 'height', { get: () => ${h}, configurable: true }) })()`)
  const page = await ctx.newPage()
  await page.goto(O)
  await page.locator('nav.main-bar').waitFor({ timeout: 60000 })
  await page.locator('.pcard').first().waitFor({ state: 'attached', timeout: 60000 })
  if (variant === 'safe') { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: SAFE, left: 0, bottom: 0, right: 0 } }) }
  await sleep(1200)
  return { page, ctx }
}
const press = async (page, name) => {
  const b = page.locator(`button[aria-label="${name}"]:visible`).first()
  if (await b.count()) return b.click()
  await page.locator('nav.main-bar').getByRole('button', { name: /^More/ }).click()
  await page.locator(`.mobile-actions button[aria-label="${name}"]`).first().click()
}
const WINDOWS = [['AI assistant', 'assistant'], ['Search people', 'search'], ['Review', 'review'], ['Chart style', 'look'], ['Family overview', 'overview'], ['Print or picture', 'print'], ['History', 'history'], ['Settings', 'settings']]

/** In the page: where the top window stands and what is empty or cut in it. */
function measure(LAYER) {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && +s.opacity > 0.05 }
  const layer = [...document.querySelectorAll(LAYER)].filter(vis).at(-1)
  if (!layer) return null
  const lr = layer.getBoundingClientRect(), vw = innerWidth, vh = document.documentElement.clientHeight
  const title = [...layer.querySelectorAll('[data-slot=dialog-title], h1, h2, h3')].find(vis)
  const tr = title?.getBoundingClientRect()
  // A header of its own (a sheet's) is a part that stays while the rest scrolls; a dialog's title scrolls with it.
  const head = [...layer.children].find((e) => e.tagName === 'HEADER') ?? null
  const headBottom = head ? head.getBoundingClientRect().bottom : null
  const scs = [layer, ...layer.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); return (s.overflowY === 'auto' || s.overflowY === 'scroll') && e.clientHeight > 0 }).sort((a, b) => b.clientHeight - a.clientHeight)
  const sc = scs[0] ?? layer
  const first = [...sc.querySelectorAll('p, button, h3, h4, label, li, input, textarea')].filter((e) => vis(e) && !(head && head.contains(e)) && !e.closest('details:not([open])')).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0]
  const fullScreen = lr.top <= 1 && lr.height >= vh - 2
  return {
    full: fullScreen,
    top: tr ? Math.round(tr.top - Math.max(0, lr.top)) : null,
    screenTop: tr ? Math.round(tr.top) : null,
    underHeader: !!(first && headBottom != null && !head.contains(sc) && sc.getBoundingClientRect().top >= headBottom - 1 && first.getBoundingClientRect().top < headBottom - 1),
    wide: sc.scrollWidth - sc.clientWidth > 1 || lr.right > vw + 1 || lr.left < -1,
    off: lr.top < -1 || lr.bottom > vh + 1,
  }
}

for (const size of SIZES) {
  for (const variant of ['plain', 'safe', 'bar']) {
    if (variant !== 'plain' && size[0] !== '393x851') continue
    const { page, ctx } = await phone(size, variant)
    const bad = []
    for (const [name, id] of WINDOWS) {
      await press(page, name)
      await sleep(700)
      const m = await page.evaluate(measure, LAYER)
      if (!m) { bad.push(`${id}: not open`); continue }
      // Full height: the title is at the top of what is seen, with the safe area not counted in a tab; a box: its own padding.
      const top = m.full ? m.screenTop : m.top
      if (top == null || top > (m.full ? 16 : 28)) bad.push(`${id}: ${top} px above the title`)
      if (m.underHeader) bad.push(`${id}: first line under the header`)
      if (m.wide) bad.push(`${id}: wider than the screen`)
      if (m.off) bad.push(`${id}: past the screen's edge`)
      await page.keyboard.press('Escape')
      await sleep(400)
      if (await page.locator(LAYER).filter({ visible: true }).count()) { await page.keyboard.press('Escape'); await sleep(400) }
    }
    ok(`${size[0]} ${variant}: no empty band above a title, no cut first line, nothing wider than the screen`, !bad.length, bad.join('; '))
    await ctx.close()
  }
}

// A window goes without a flicker: from the press on, what is drawn of it only falls in opacity, and nothing is left once it is gone.
function record(TRACK) {
  const rec = { frames: [], on: true, t0: performance.now() }
  window.__rec = rec
  const eff = (e) => { let o = 1; for (let x = e; x; x = x.parentElement) o *= +getComputedStyle(x).opacity; return o }
  const tick = () => {
    if (!rec.on) return
    const els = [...document.querySelectorAll(TRACK)].map((e) => { const r = e.getBoundingClientRect(); return { k: e.getAttribute('data-slot') ?? e.tagName, o: eff(e), h: r.height } }).filter((e) => e.h > 0)
    rec.frames.push({ t: performance.now() - rec.t0, els })
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}
const TRACK = '[data-slot=dialog-overlay], [data-slot=dialog-content], aside.side-sheet, [role=alertdialog]'
{
  const { page, ctx } = await phone(SIZES[1], 'plain')
  for (const [name, id] of [['Search people', 'search'], ['Settings', 'settings'], ['Print or picture', 'print'], ['AI assistant', 'assistant']]) {
    for (const how of ['Escape', 'close button']) {
      await press(page, name)
      await sleep(1100)
      await page.evaluate(record, TRACK)
      await sleep(80)
      if (how === 'Escape') await page.keyboard.press('Escape')
      else await page.locator(LAYER.split(',').map((l) => `${l.trim()} button[aria-label="Close"]`).join(', ')).filter({ visible: true }).last().click()
      await sleep(700)
      const frames = await page.evaluate(() => { window.__rec.on = false; return window.__rec.frames })
      const kinds = [...new Set(frames.flatMap((f) => f.els.map((e) => e.k)))]
      const problems = []
      for (const k of kinds) {
        const series = frames.map((f) => Math.max(0, ...f.els.filter((e) => e.k === k).map((e) => e.o)))
        // Once gone, it must stay gone; before that its opacity never rises again after it has fallen.
        let fell = false
        series.forEach((o, i) => { if (i && o < series[i - 1] - 0.02) fell = true; if (fell && i && o > series[i - 1] + 0.05) problems.push(`${k} rises again at ${Math.round(frames[i].t)} ms`) })
      }
      const last = frames.at(-1)
      if (last?.els.some((e) => e.k !== 'aside' || id !== 'assistant')) problems.push('something of it is still drawn 700 ms later')
      ok(`close without flicker: ${id} by ${how}`, !problems.length, problems.join('; '))
      if (await page.locator(LAYER).filter({ visible: true }).count()) { await page.keyboard.press('Escape'); await sleep(400) }
    }
  }
  // A window that a row of the More menu opens: the menu is gone before the window shows through it (they were drawn together for three frames).
  for (const [name, id] of [['Settings', 'settings'], ['Print or picture', 'print']]) {
    await page.evaluate(record, '.mobile-actions, [data-slot=dialog-content]')
    await press(page, name)
    await sleep(800)
    const frames = await page.evaluate(() => { window.__rec.on = false; return window.__rec.frames })
    const together = frames.filter((f) => f.els.some((e) => e.k === 'popover-content' && e.o > 0.05) && f.els.some((e) => e.k === 'dialog-content' && e.o > 0.05)).length
    ok(`open from More: the menu does not show through the ${id} window`, together <= 1, `${together} frames with both drawn`)
    await page.keyboard.press('Escape')
    await sleep(400)
  }
  await ctx.close()
}
await br.close()
finish()
