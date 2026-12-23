// The dots of the paper belong to the chart: read from the pixels of each frame, they keep their place on it while the wheel or two
// fingers zoom, and during the animated zoom of the + and − keys. In Chromium and, where it is installed, WebKit (Safari rounds the
// step of a repeated picture to a pixel: that is how the dots used to tremble, by up to 49 px from frame to frame).
import { CHART_LOOK } from '../../lib/release-flags.ts'
import { GRID_W } from '../../lib/chart-sheet.ts'
import { existsSync } from 'node:fs'
import { webkit } from 'playwright-core'
import sharp from 'sharp'
import { browser, COOKIE, finish, O, ok, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'

// The step of the dots, and of the squares an archive may choose instead.
const STEPS = { dots: 22, grid: 24 }
const W = 1180, H = 820, DPR = 2

/** The columns of dots in a frame: their middles, in css px, the marks' surroundings left out. Also the two marks. */
async function read(png, markRadius) {
  const { data, info: { width, height } } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const marks = [{ n: 0, x: 0, y: 0 }, { n: 0, x: 0, y: 0 }], tone = new Uint32Array(766)
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 3) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
    tone[r + g + b]++
    for (const [m, v] of [[marks[0], r - Math.max(g, b) - 40], [marks[1], b - Math.max(r, g) - 40]]) if (v > 0) { m.n += v; m.x += v * (x + 0.5); m.y += v * (y + 0.5) }
  }
  const paper = tone.indexOf(Math.max(...tone)), at = marks.map((m) => ({ x: m.x / m.n / DPR, y: m.y / m.n / DPR })), col = new Float64Array(width)
  for (let y = 0; y < height; y++) {
    if (at.some((m) => Math.abs(m.y - y / DPR) < markRadius)) continue
    for (let x = 0, i = y * width * 3; x < width; x++, i += 3) { const d = paper - data[i] - data[i + 1] - data[i + 2]; if (d > 1) col[x] += d }
  }
  // A line across every column (the squares have them) says nothing of where the columns are.
  const least = Math.min(...col)
  for (let x = 0; x < width; x++) col[x] -= least
  const floor = Math.max(...col) * 0.12, dots = []
  for (let i = 0; i < width;) {
    if (col[i] <= floor) { i++; continue }
    let sum = 0, mid = 0, j = i
    for (; j < width && col[j] > floor; j++) { sum += col[j] - floor; mid += (col[j] - floor) * (j + 0.5) }
    if (i > 0 && j < width) dots.push(mid / sum / DPR)
    i = j
  }
  return { at, dots }
}

/** How far each column is from its place on the chart, counted from neighbour to neighbour, so that a wrong step adds up and shows. */
function errors(dots, origin, k, STEP) {
  const gaps = dots.slice(1).map((d, i) => d - dots[i]).sort((a, b) => a - b), gap = gaps[gaps.length >> 1]
  const step = STEP * k * 2 ** Math.max(0, Math.round(Math.log2(gap / (STEP * k)))), first = origin + STEP / 2 * k
  const by = new Map()
  let n = Math.round((dots[0] - first) / step)
  dots.forEach((d, i) => { if (i) n += Math.round((d - dots[i - 1]) / gap); by.set(n, d - (first + n * step)) })
  return { step, gap, by }
}

async function run(br, name, pattern = 'dots') {
  const what = pattern === 'dots' ? 'dot' : 'line'
  const ctx = await br.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, hasTouch: true, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(O, COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage()
  await page.goto(O); await page.locator('.pcard').first().waitFor({ timeout: 60000 }); await sleep(5000)
  // The 1.12 server does not offer paper settings. Exercise the same grid renderer
  // by setting its sheet inputs directly, leaving all pixel and movement checks in place.
  if (pattern === 'grid' && !CHART_LOOK) await page.locator('.paper').evaluate((paper, width) => {
    paper.dataset.pattern = 'grid'
    for (const sheet of paper.children) {
      sheet.removeAttribute('stroke-dasharray')
      sheet.setAttribute('stroke-width', String(sheet === paper.lastElementChild ? 2 * width : width))
    }
  }, GRID_W)
  ok(`${name}: the right pattern is selected`, await page.locator('.paper').getAttribute('data-pattern') === pattern)
  await page.evaluate(() => {
    const css = document.createElement('style')
    // Only the paper and two marks lying on the chart; the keys' animation slowed down, to be looked at frame by frame.
    css.textContent = `/* Not the grain, which stays with the screen. */ .canvas.canvas.canvas { background-image: none !important }
      body *:not(.paper, .paper *) { visibility: hidden !important } body .canvas.canvas.canvas, body .world .paper-mark.paper-mark.paper-mark { visibility: visible !important }
      .paper-mark { position: absolute; width: 16px; height: 16px; margin: -8px; border-radius: 50% } .slow .animate { transition-duration: 4s !important }`
    document.head.append(css)
    const world = document.querySelector('.world'), canvas = document.querySelector('.canvas'), marks = ['#f00', '#00f'].map((c) => { const m = document.createElement('i'); m.className = 'paper-mark'; m.style.background = c; world.append(m); return m })
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const view = () => { const m = new DOMMatrix(getComputedStyle(world).transform); return { x: m.e, k: m.a, y: m.f } }
    window.paperCheck = {
      view, frame, canvas,
      wheel: (dy) => { canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: 590, clientY: 410, deltaY: dy })); return frame() },
      fingers: (type, apart) => {
        const e = new Event(type, { bubbles: true, cancelable: true }), touches = [-1, 1].map((s, i) => ({ identifier: i + 1, target: canvas, clientX: 590 + s * apart, clientY: 410, pageX: 590 + s * apart, pageY: 410 }))
        Object.defineProperties(e, { touches: { value: type === 'touchend' ? [] : touches }, changedTouches: { value: touches }, targetTouches: { value: touches } })
        canvas.dispatchEvent(e); return frame()
      },
      /** The marks so many px to each side of the middle, at this zoom; returns where the first is on the chart and how far apart they are there. */
      mark: (out) => { const v = view(), x = (590 - v.x) / v.k, y = (410 - v.y) / v.k, d = out / v.k; marks.forEach((m, i) => { m.style.left = `${x + (i ? d : -d)}px`; m.style.top = `${y}px`; m.style.transform = `scale(${1 / v.k})` }); return { x: x - d, apart: 2 * d, k: v.k } },
    }
  })
  const zoomTo = async (k) => { for (let i = 0; i < 40; i++) { const now = (await page.evaluate(() => window.paperCheck.view())).k; if (Math.abs(now / k - 1) < 0.003) break; await page.evaluate((d) => window.paperCheck.wheel(d), Math.max(-400, Math.min(400, 500 * Math.log2(now / k)))) } await sleep(150) }

  const scene = async (title, { from, frames, act, animated = false }) => {
    await zoomTo(from)
    // Far apart where the zoom is read from them: half a pixel between near marks would be three at the window's edge.
    const mark = await page.evaluate((out) => window.paperCheck.mark(out), animated ? 400 : 100)
    let off = 0, shake = 0, before = null, used = 0, kMin = Infinity, kMax = 0
    for (let i = 0; i < frames; i++) {
      await act(i)
      const png = await page.screenshot(), live = await page.evaluate(() => window.paperCheck.view())
      const { at, dots } = await read(png, 8 * live.k / mark.k * 1.2 + 8)
      // An animated chart has moved on by the time it is asked: where it was is read from the marks of the same frame.
      const k = animated ? (at[1].x - at[0].x) / mark.apart : live.k, origin = animated ? at[0].x - mark.x * k : live.x
      if (dots.length < 10 || !Number.isFinite(k)) continue
      const now = errors(dots, origin, k, STEPS[pattern])
      used++; kMin = Math.min(kMin, k); kMax = Math.max(kMax, k)
      off = Math.max(off, ...[...now.by.values()].map(Math.abs))
      if (before && before.step / before.k === now.step / k) for (const [n, e] of now.by) if (before.by.has(n)) shake = Math.max(shake, Math.abs(e - before.by.get(n)))
      before = { ...now, k }
    }
    ok(`${name} ${title}: every ${what} stays on its place of the chart`, used === frames && off < 1, `${off.toFixed(2)} px off at most, ${used} of ${frames} frames, zoom ${kMin.toFixed(2)}–${kMax.toFixed(2)}`)
    ok(`${name} ${title}: no ${what} trembles from frame to frame`, shake < 1, `${shake.toFixed(2)} px`)
  }
  await scene('wheel in', { from: 0.9, frames: 24, act: () => page.evaluate(() => window.paperCheck.wheel(-25)) })
  await shot(page, `paper-${name}-close`)
  await scene('pinch', { from: 0.88, frames: 16, act: (i) => page.evaluate((i) => window.paperCheck.fingers(i ? 'touchmove' : 'touchstart', 60 + i * 2.3), i) })
  await page.evaluate(() => window.paperCheck.fingers('touchend', 95))
  await scene('wheel out, at the next level of dots', { from: 0.55, frames: 12, act: () => page.evaluate(() => window.paperCheck.wheel(20)) })
  for (const [key, from] of [['+', 0.9], ['-', 1.3]]) {
    await page.evaluate(() => window.paperCheck.canvas.classList.add('slow'))
    await scene(`the ${key} key`, { from, frames: 8, animated: true, act: async (i) => { if (!i) await page.keyboard.press(key) } })
    await page.evaluate(() => window.paperCheck.canvas.classList.remove('slow'))
    await sleep(4200)
  }
  await ctx.close()
}

const choose = async (pattern) => { const headers = { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, look = await fetch(`${O}/api/v1/chart-look`, { headers }).then((r) => r.json()); await fetch(`${O}/api/v1/chart-look`, { method: 'PUT', headers, body: JSON.stringify({ ...look, pattern, contrast: 'medium' }) }) }
const withWebkit = existsSync(webkit.executablePath())
if (!withWebkit) console.log('SKIP webkit is not installed: npx playwright-core install webkit')
for (const pattern of ['dots', 'grid']) {
  if (pattern === 'grid' && CHART_LOOK) await choose(pattern)
  for (const name of withWebkit ? ['chromium', 'webkit'] : ['chromium']) {
    const br = await (name === 'webkit' ? webkit.launch() : browser())
    await run(br, pattern === 'dots' ? name : `${name}, squares,`, pattern); await br.close()
  }
}
finish()
