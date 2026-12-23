// The loader must keep turning smoothly while the page loads, whatever the main thread is doing.
// A cold load at 6x CPU slowdown, the opening held up by a slow archive; while the mark is on screen the page's main
// thread is blocked on purpose (three busy loops of 600 ms). The frames the browser really produced (CDP screencast,
// which comes from the compositor, not from the page's own thread) are read for the mark's orientation: the angle must
// keep advancing from frame to frame while the thread is blocked.
//   UI_STRIPS=dir  where the frame strips go (default: the screenshots folder)
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { browser, finish, ok, open, O, SHOTS, sleep } from './lib.mjs'

const STRIPS = path.resolve(process.env.UI_STRIPS ?? path.join(SHOTS, 'loader-smooth'), new URL(O).port === '3742' ? 'big' : 'small')
mkdirSync(STRIPS, { recursive: true })
const W = 1280, H = 800
const BLOCK = 600, BLOCKS = 3, PAUSE = 120

const br = await browser()
const { page, ctx, errors } = await open(br, { width: W, height: H })
// What the page sees of its own first paint.
await ctx.addInitScript(() => {
  const fb = (window.__smooth = {})
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (e.name === 'first-contentful-paint') {
        const s = document.querySelector('.fb-loader-screen')
        fb.fcp = { at: performance.timeOrigin + e.startTime, loader: !!s, turning: !!s && s.getAnimations({ subtree: true }).some((a) => a.animationName === 'fb-turn') }
      }
    }).observe({ type: 'paint', buffered: true })
  } catch {}
  // When the mark began to go (the class is set by the app; the clock is the same one the frames carry).
  try {
    new MutationObserver(() => { if (fb.leavingAt == null && document.querySelector('.fb-loader-screen.leaving')) fb.leavingAt = performance.timeOrigin + performance.now() })
      .observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] })
  } catch {}
})

// Cold: no cache, a first visit, and a processor six times slower. The archive answers late, as a big family does.
const cdp = await ctx.newCDPSession(page)
await cdp.send('Network.enable')
await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
await page.route('**/api/v1/**', async (route) => { await sleep(4500); await route.continue() })

// Frames, as the browser produces them.
const frames = []
cdp.on('Page.screencastFrame', (f) => {
  frames.push({ t: f.metadata.timestamp * 1000, data: f.data })
  cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
})
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: W, maxHeight: H, everyNthFrame: 1 })

const t0 = Date.now()
await page.goto(O + '/', { waitUntil: 'commit' })
await page.waitForFunction(() => document.querySelector('.fb-loader-screen'), undefined, { timeout: 30000 })
await sleep(500)
const windows = []
for (let i = 0; i < BLOCKS; i++) {
  const from = Date.now()
  await page.evaluate((ms) => { const end = Date.now() + ms; let n = 0; while (Date.now() < end) n++; return n }, BLOCK)
  windows.push({ from, to: Date.now() })
  await sleep(PAUSE)
}
const stillThere = await page.locator('.fb-loader-screen').count()
await page.locator('.pcard').first().waitFor({ timeout: 60000 })
await sleep(600)
await cdp.send('Page.stopScreencast')
const smooth = await page.evaluate(() => window.__smooth)

// The shell: what the server sends before any script or style file is loaded.
const html = await (await ctx.request.get(O + '/')).text()
const head = html.slice(0, html.indexOf('</head>'))
const inlineMark = /<style[^>]*>[^<]*fb-turn/.test(head) && /class="fb-loader-screen/.test(html)

// ── Reading the frames, in a page of its own so Node needs no image library ────────────────────────────────────
const reader = await ctx.newPage()
await reader.goto('about:blank')
const read = await reader.evaluate(async ({ list, W, H }) => {
  const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d', { willReadFrequently: true })
  const out = []
  const R = 80
  for (const f of list) {
    const bin = atob(f.data), bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const img = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }))
    g.clearRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H)
    // The mark stands a little above the middle (8 % of the height: loader-progress.ts).
    const px = g.getImageData(W / 2 - R, H / 2 - H * 0.08 - R, 2 * R, 2 * R).data
    // The accent half of the mark: warm, saturated pixels. Its centre of mass from the middle is the mark's angle.
    // Measured from the middle of the whole mark (its dark half too), as it grows smaller while the work gets done.
    let n = 0, sx = 0, sy = 0, m = 0, mx = 0, my = 0
    for (let y = 0; y < 2 * R; y++) for (let x = 0; x < 2 * R; x++) {
      const i = (y * 2 * R + x) * 4, r = px[i], gr = px[i + 1], b = px[i + 2]
      if (r > gr + 45 && r > b + 70 && r < 235) { n++; sx += x; sy += y; m++; mx += x; my += y }
      else if (r < 110 && gr < 110 && b < 110) { m++; mx += x; my += y }
    }
    out.push({ t: f.t, n, angle: n > 8 && m > 16 ? (Math.atan2(sy / n - my / m, sx / n - mx / m) * 180) / Math.PI : null })
  }
  return out
}, { list: frames, W, H })

const seen = read.filter((f) => f.angle != null)
// Unwrapped angle, turning one way.
let turns = 0
const unwrapped = seen.map((f, i) => {
  if (i) { const d = f.angle - seen[i - 1].angle; if (d < -180) turns++; else if (d > 180) turns-- }
  return { t: f.t, a: f.angle + 360 * turns }
})
// fb-turn slows between its two half-turns, without stopping. There the angle changes little from frame to frame, so those
// moments have a budget of their own.
const zero = unwrapped[0]?.a ?? 0
const midTurn = (a) => { const m = (((a - zero) % 180) + 180) % 180; return m > 15 && m < 165 }
const inside = (w) => unwrapped.filter((f) => f.t >= w.from && f.t <= w.to)
const report = windows.map((w) => {
  const fs = inside(w)
  let gap = 0, back = 0, step = 0
  // A gap is time between frames that really differ; the ease slows the mark to a stop at each turn's end and start,
  // so a frame equal to the one before (under 0.4°) is not an update.
  let last = fs[0]
  for (const f of fs) {
    if (Math.abs(f.a - last.a) >= 0.4) { if (midTurn(last.a)) gap = Math.max(gap, f.t - last.t); step = Math.max(step, Math.abs(f.a - last.a)); last = f }
    if (f.a < last.a - 2) back++
  }
  if (last && midTurn(last.a)) gap = Math.max(gap, w.to - last.t)
  return { ms: w.to - w.from, frames: fs.length, moved: fs.length ? Math.round(fs.at(-1).a - fs[0].a) : 0, maxGap: Math.round(gap), maxStep: Math.round(step), back }
})
console.log('windows (blocked main thread):', JSON.stringify(report))
const all = report.reduce((m, r) => ({ frames: m.frames + r.frames, ms: m.ms + r.ms, gap: Math.max(m.gap, r.maxGap), back: m.back + r.back, step: Math.max(m.step, r.maxStep) }), { frames: 0, ms: 0, gap: 0, back: 0, step: 0 })
const expected = Math.round((all.ms / 1000) * 60)
console.log(`blocked ${all.ms} ms: ${all.frames} distinct frames of ~${expected} at 60 fps (${Math.max(0, expected - all.frames)} dropped); longest wait between visible updates ${all.gap} ms; biggest step ${all.step}°; backward steps ${all.back}`)
// The whole life of the mark, from its first frame to the moment it began to go.
{
  const life = unwrapped.filter((f) => f.t <= (smooth?.leavingAt ?? Infinity))
  let gap = 0, last = life[0], at = 0, hold = 0
  for (const f of life) {
    if (!midTurn(last.a)) hold = Math.max(hold, f.t - last.t)
    if (Math.abs(f.a - last.a) < 0.4) continue
    if (midTurn(last.a) && f.t - last.t > gap) { gap = f.t - last.t; at = last.t - t0 }
    last = f
  }
  all.hold = Math.round(hold)
  all.lifeGap = Math.round(gap); all.lifeGapAt = Math.round(at); all.lifeFrames = life.length; all.lifeMs = Math.round((smooth?.leavingAt ?? life.at(-1).t) - life[0].t)
  all.lifeExpected = Math.round((all.lifeMs / 1000) * 60)
  console.log(`whole life of the mark: ${all.lifeMs} ms, ${all.lifeFrames} distinct frames of ~${all.lifeExpected}; longest wait between updates ${all.lifeGap} ms (at ${all.lifeGapAt} ms)`)
}
const firstMark = seen[0]
const firstMs = firstMark ? Math.round(firstMark.t - t0) : null
const fcp = smooth?.fcp
console.log(`first frame with the mark ${firstMs} ms after navigation; first contentful paint: ${JSON.stringify(fcp)}; inline mark and CSS in the shell: ${inlineMark}`)

// A strip of frames from the first blocked window, for the eye.
try {
  const w0 = windows[0]
  const pick = read.filter((f) => f.t >= w0.from - 100 && f.t <= w0.to + 100)
  const sel = pick.filter((_, i) => i % Math.max(1, Math.ceil(pick.length / 14)) === 0).slice(0, 14)
  const idx = new Set(sel.map((f) => f.t))
  const chosen = frames.filter((f) => idx.has(f.t))
  const png = await reader.evaluate(async ({ list, W, H }) => {
    const cell = 170, cv = new OffscreenCanvas(cell * list.length, cell + 16), g = cv.getContext('2d')
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height)
    for (let i = 0; i < list.length; i++) {
      const bin = atob(list[i].data), bytes = new Uint8Array(bin.length)
      for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k)
      const img = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }))
      g.drawImage(img, W / 2 - 85, H / 2 - H * 0.08 - 85, 170, 170, i * cell, 0, cell, cell)
      g.fillStyle = '#000'; g.font = '11px monospace'
      g.fillText(`${Math.round(list[i].t - list[0].t)} ms`, i * cell + 4, cell + 12)
    }
    const b = await cv.convertToBlob({ type: 'image/png' })
    const buf = new Uint8Array(await b.arrayBuffer()); let s = ''
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
    return btoa(s)
  }, { list: chosen, W, H })
  writeFileSync(path.join(STRIPS, 'strip-blocked.png'), Buffer.from(png, 'base64'))
  writeFileSync(path.join(STRIPS, 'report.json'), JSON.stringify({ report, all, expected, firstMs, fcp, inlineMark, windows: windows.map((w) => [w.from - t0, w.to - t0]), series: unwrapped.map((f) => [Math.round(f.t - t0), Math.round(f.a * 10) / 10]) }))
} catch (e) { console.log('strip failed:', e.message) }
await reader.close()

ok('the shell carries the mark and its styles inline, before any script or style file', inlineMark)
ok('the mark is painted with the first contentful paint, and already turning', !!fcp?.loader && fcp.turning, JSON.stringify(fcp))
ok('the mark was still on screen through the blocked time', stillThere === 1)
ok('the main thread was really blocked', report.every((r) => r.ms >= BLOCK - 20))
ok('while the thread is blocked the browser keeps drawing new frames of the mark', all.frames >= expected * 0.5, `${all.frames} of ~${expected}`)
ok('no wait of more than 80 ms between visible updates of the angle', all.gap <= 80, `${all.gap} ms`)
ok('between the half-turns it slows and does not stop', all.hold <= 150, `${all.hold} ms`)
ok('during motion the mark never waits more than 100 ms for its next update', all.lifeGap <= 100, `${all.lifeGap} ms at ${all.lifeGapAt}`)
ok('it turns one way, never back or jumping', all.back === 0 && all.step < 60, `back ${all.back}, biggest step ${all.step}°`)
// Where it is seen to slow and to hurry: degrees a second over 60 ms, near the half-turns and near their middles.
const pace = { slow: [], fast: [] }
for (const f of unwrapped) {
  const g = unwrapped.find((x) => x.t - f.t >= 60 && x.t - f.t <= 110)
  if (!g) continue
  const at = (((((f.a + g.a) / 2 - zero) % 180) + 180) % 180), v = (g.a - f.a) / (g.t - f.t) * 1000
  if (at < 8 || at > 172) pace.slow.push(v); else if (at > 65 && at < 115) pace.fast.push(v)
}
const typical = (v) => v.toSorted((a, b) => a - b)[v.length >> 1] ?? 0
ok('it hurries through the middle of a half-turn and slows to its end', typical(pace.slow) > 15 && typical(pace.fast) > 3 * typical(pace.slow), `${Math.round(typical(pace.slow))}°/s at the ends, ${Math.round(typical(pace.fast))}°/s in the middle`)
ok('no script error', errors.length === 0, errors.join(' | '))
await ctx.close()
await br.close()
finish()
