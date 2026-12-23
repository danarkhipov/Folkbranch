// The chart in motion, frame by frame, as on a slow tablet (the processor four times slower). From the moment the loader goes
// the family is pinched out and in, fast and slow: nobody who has been seen may leave the window's frame, whether their card
// was taken off the page or their face went. And the loader before it: it waits for the people in the window alone, and
// neither its last half second nor its going is held up by the chart. The same in WebKit, where nothing can be slowed.
import { existsSync } from 'node:fs'
import { webkit } from 'playwright-core'
import { browser, finish, ok, O, COOKIE, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'

/** Before the page's own code: every frame of the opening. */
const watchOpening = () => {
  const L = window.__opening = { frames: [], long: [], layers: 0, unseen: 0 }
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) new PerformanceObserver((l) => l.getEntries().forEach((e) => L.long.push([e.startTime, e.duration]))).observe({ type: 'longtask' })
  let last = 0
  const tick = (t) => {
    const screen = document.querySelector('.fb-loader-screen'), cards = [...document.querySelectorAll('.world > .pcard')]
    if (last) L.frames.push([t, t - last])
    last = t
    if (document.querySelector('#app-shell[data-settled]')) L.here ??= t
    const fade = screen?.getAnimations?.()[0]
    if (fade) { L.ready ??= t; if ((fade.effect.getComputedTiming().progress ?? 0) > 0) L.leave ??= t }
    if (screen && !L.leave) L.layers = Math.max(L.layers, cards.filter((c) => c.style.willChange).length)
    // How many have a face just above the window, so that only their words are in it: the case the wait once hung on.
    if (L.ready === t) L.unseen = cards.filter((c) => { const r = c.getBoundingClientRect(), a = c.querySelector('.ava').getBoundingClientRect(); return r.bottom > 0 && a.bottom < 0 && r.right > 0 && r.left < innerWidth }).length
    if (L.leave && !screen) L.gone ??= t
    if (L.gone) return
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

/** Pinches by the clock, each `[zoom to reach, in ms, then rest for ms]`, and a look at everyone in every frame. */
const pinch = async (steps) => {
  const el = document.querySelector('.canvas'), world = document.querySelector('.world'), W = innerWidth, H = innerHeight
  const num = (v) => parseFloat(el.style.getPropertyValue(v)), frame = () => new Promise((r) => requestAnimationFrame(r))
  const touch = (type, d) => {
    const all = [-d, d].map((dx, i) => ({ identifier: i + 1, target: el, clientX: W / 2 + dx, clientY: H / 2, pageX: W / 2 + dx, pageY: H / 2 })), e = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperties(e, { touches: { value: type === 'touchend' ? [] : all }, targetTouches: { value: all }, changedTouches: { value: all } })
    el.dispatchEvent(e)
  }
  const at = new Map(), seen = new Set(), lost = new Map(), frames = [], long = []
  const watch = PerformanceObserver.supportedEntryTypes.includes('longtask') ? new PerformanceObserver((l) => l.getEntries().forEach((e) => long.push(Math.round(e.duration)))) : null
  watch?.observe({ type: 'longtask' })
  const drawn = (card) => { const p = card?.querySelector('.portrait'), img = p && (p.querySelector('.portrait-photo') ?? p.querySelector('img:not(.portrait-wait)')); return !!img && img.complete && img.naturalWidth > 0 && p.dataset.here !== undefined }
  const look = () => {
    const now = new Map()
    for (const c of world.children) if (c.dataset.person) { now.set(c.dataset.person, c); if (!at.has(c.dataset.person)) at.set(c.dataset.person, [parseFloat(c.style.left) + 78, parseFloat(c.style.top) + 34]) }
    const x = num('--tx'), y = num('--ty'), k = num('--k')
    let here = 0, missing = 0
    for (const [id, [cx, cy]] of at) {
      const sx = x + cx * k, sy = y + cy * k
      if (sx < 0 || sy < 0 || sx > W || sy > H) continue
      if (drawn(now.get(id))) { seen.add(id); here++ } else { missing++; if (seen.has(id)) lost.set(id, now.has(id) ? 'a bare face' : 'no card') }
    }
    return { here, missing }
  }
  let last = await frame(), end
  for (const [to, ms, rest] of steps) {
    const from = num('--k'), total = Math.log2(to / from), parts = Math.ceil(Math.abs(total) / 2.5), start = last
    let part = -1, base = 0, d = 0
    while (last - start <= ms + rest) {
      const t = (last - start) / ms
      if (t < 1) {
        const p = Math.min(parts - 1, Math.floor(t * parts)), s = total / parts
        if (p !== part) { if (part >= 0) touch('touchend', d); part = p; d = base = s > 0 ? 30 : 30 * 2 ** -s; touch('touchstart', d) }
        d = base * 2 ** (s * (t * parts - p)); touch('touchmove', d)
      } else if (d) { touch('touchend', d); d = 0 }
      end = look()
      const now = await frame()
      frames.push(now - last); last = now
    }
  }
  watch?.disconnect()
  return { frames, long, lost: [...lost], seen: seen.size, family: at.size, end, cards: world.querySelectorAll(':scope > .pcard').length }
}
const SERIES = [[0.14, 700, 400], [1.4, 700, 400], [0.14, 300, 250], [1.2, 300, 200], [0.3, 300, 200], [1.8, 500, 400], [0.14, 500, 600]]
const worst = (frames) => Math.round(Math.max(0, ...frames))

const engines = existsSync(webkit.executablePath()) ? ['chromium', 'webkit'] : ['chromium']
if (engines.length < 2) console.log('SKIP webkit is not installed: npx playwright-core install webkit')
for (const engine of engines) {
  const slow = engine === 'chromium', br = slow ? await browser() : await webkit.launch()
  const ctx = await br.newContext({ viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(O, COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage(), errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)))
  await page.addInitScript(watchOpening)
  if (slow) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.goto(O)
  await page.waitForFunction(() => window.__opening?.gone, undefined, { timeout: 60000, polling: 30 })
  const r = await page.evaluate(pinch, SERIES)
  const L = await page.evaluate(() => window.__opening), between = (a, b) => L.frames.filter(([t]) => t > a && t <= b).map((f) => f[1])

  // It waits for the faces in the window and for the small copy of everyone else's (components/chart-reveal.ts: a zoom out at once
  // finds them there), in a few answers: a second or two at most on a slow processor, not each face one after another.
  ok(`${engine}: the loader waits for the faces, all of them in a few answers, not one after another`, L.ready - L.here < 2000, `${Math.round(L.ready - L.here)} ms after the people; ${L.unseen} with their words alone in the window`)
  ok(`${engine}: no card is made a layer under the loader`, L.layers === 0, `${L.layers}`)
  // Loose, for busy machines: on a quiet one these are 17 to 55 ms.
  ok(`${engine}: the chart holds up neither the loader's last half second nor its going`, worst(between(L.leave - 500, L.leave)) <= 100 && worst(between(L.leave, L.gone)) <= 100, `longest frame ${worst(between(L.leave - 500, L.leave))} and ${worst(between(L.leave, L.gone))} ms`)
  ok(`${engine}: nobody once seen goes from the window while it is zoomed`, r.seen > 40 && !r.lost.length, `${r.seen} seen of ${r.family}, lost ${r.lost.length} ${JSON.stringify(r.lost.slice(0, 4))}`)
  ok(`${engine}: and at the end everyone in the window has a face`, r.end.here > 40 && r.end.missing === 0, JSON.stringify(r.end))
  const f = r.frames.toSorted((a, b) => a - b), p95 = f[Math.floor(f.length * 0.95)], over = f.filter((x) => x > 84).length
  ok(`${engine}: the zoom right after the opening holds its frames`, p95 <= 51 && over <= f.length * 0.01, `p95 ${Math.round(p95)} ms, longest ${worst(f)} ms, ${over} over 84 ms of ${f.length}`)
  // A window's file run between two strokes is one task of 100 to 160 ms here.
  if (slow) ok('no window is made ready between the strokes of a zoom', r.long.every((ms) => ms < 100), `long tasks ${r.long.join(', ') || 'none'}`)
  ok(`${engine}: no errors on the page`, !errors.length, errors.slice(0, 2).join(' | '))
  await sleep(300)
  await shot(page, `zoom-frames-${engine}`)
  await ctx.close()
  await br.close()
}
finish()
