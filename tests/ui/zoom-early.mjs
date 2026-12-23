// A pinch out at once after the opening (components/chart-view.ts, components/chart-reveal.ts, lib/chart-faces.ts), as a phone owner
// does it: Pixel 7 (360 × 800, its pixel density, touch), the processor four times slower, the chart opened, 300 ms after the loader
// has gone a pinch to a quarter. In every snapshot from the gesture's end: every card in the window there, every face that has a photo
// shown (they all came under the loader), and the chart no layer of its own once the fingers are off (a layer kept at the zoom it was
// first shown at needed many times the tiles a phone has: lines with no cards, paper with no dots). And a pinch while the chart still
// grows out of the loader ends the growing at once and is not lost. The tile budget is limited to 16 MB. The full frames-and-pixels
// version of this is prototypes/portrait-frames/tools/early (PROTOCOL.md).
import sharp from 'sharp'
import { chromium } from 'playwright-core'
import { finish, ok, O, COOKIE } from './lib.mjs'
import { cookiesFor } from './serve.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const look = () => {
  const world = document.querySelector('.world'), m = new DOMMatrix(getComputedStyle(world).transform)
  const inView = (r) => r.width > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight - 96
  let cards = 0, waiting = 0
  for (const c of world.querySelectorAll(':scope > .pcard')) {
    if (!inView(c.getBoundingClientRect())) continue
    cards++
    const p = c.querySelector('.portrait')
    // A photo on its way: the card asks for one (its silhouette is there) and none is shown yet.
    if (p && (p.querySelector('.portrait-wait') || p.style.backgroundImage) && p.dataset.here === undefined) waiting++
  }
  const stage = world.parentElement
  return { k: +m.a.toFixed(3), cards, waiting, layer: world.style.willChange, growing: stage.getAnimations().some((a) => a.playState === 'running') }
}

const br = await chromium.launch({ args: ['--use-mock-keychain', '--password-store=basic', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--enable-low-end-device-mode', '--force-gpu-mem-available-mb=16', '--num-raster-threads=1'] })
async function visit(when) {
  const ctx = await br.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, locale: 'ru-RU' })
  await ctx.addCookies(cookiesFor(O, COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  if (when === 'opened') await ctx.addInitScript(() => {
    const seen = window.openingFrames = { positions: [], promoted: false }
    const widths = new Map()
    const sample = () => {
      const mark = document.querySelector('.fb-loader-size'), step = document.querySelector('.fb-step')
      if (document.querySelector('.world')?.style.willChange === 'transform') seen.promoted = true
      requestAnimationFrame(sample)
      if (!mark || mark.getAnimations().length) return
      const bar = document.querySelector('.fb-bar')
      if (step && bar) {
        const range = document.createRange()
        range.selectNodeContents(step)
        const width = range.getBoundingClientRect().width
        if (!widths.has(step.textContent)) widths.set(step.textContent, width)
        const xy = [mark, step, bar].flatMap((el) => {
          const r = el.getBoundingClientRect()
          return [r.x, r.y]
        })
        seen.positions.push([...xy, width - widths.get(step.textContent)])
      } else seen.positions.push([NaN])
    }
    requestAnimationFrame(sample)
  })
  const pictures = []
  if (when === 'opened') {
    // Let the first phrase paint before the chart font arrives, even on localhost.
    await page.route('**/literata-*.woff2*', async (route) => { await sleep(450); await route.continue() })
    cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
      pictures.push(Buffer.from(data, 'base64'))
      void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    })
  }
  await page.goto(O + '/', { waitUntil: 'commit', timeout: 60000 })
  if (when === 'growing') await page.waitForFunction(() => { const s = document.querySelector('.world-stage'); return s && s.getAnimations().some((a) => Number(a.currentTime) > Number(a.effect.getTiming().delay) + 150) }, null, { timeout: 60000, polling: 20 })
  else { await page.waitForFunction(() => document.querySelector('.pcard') && !document.querySelector('.fb-loader-screen'), null, { timeout: 60000, polling: 50 }); await sleep(300) }
  if (when === 'opened') await cdp.send('Page.startScreencast', { format: 'jpeg', maxWidth: 360, maxHeight: 800 })
  const before = await page.evaluate(look)
  await cdp.send('Input.synthesizePinchGesture', { x: 180, y: 400, scaleFactor: 0.28, relativeSpeed: 1200, gestureSourceType: 'touch' })
  const snaps = []
  for (let i = 0; i < 20; i++) { await sleep(100); snaps.push(await page.evaluate(look)) }
  const opening = await page.evaluate(() => window.openingFrames)
  await ctx.close()
  return { before, snaps, errors, opening, pictures }
}

const now = await visit('opened')
const after = now.snaps.slice(1)
const frames = now.opening.positions
ok('mark, step, bar and the width of each phrase stay fixed until shrink', frames.length > 1 && frames.every((row) => row.length === 7 && row.every((v, i) => v === frames[0][i])), frames.length)
ok('a touch pinch never promotes and drops the whole chart', !now.opening.promoted)
// Count ink away from the fixed controls. Zoom changes the area gradually. A flash loses it and gets it right back.
const ink = await Promise.all(now.pictures.map(async (image) => {
  const pixels = await sharp(image).resize(360, 800).extract({ left: 0, top: 120, width: 360, height: 510 }).greyscale().raw().toBuffer()
  return pixels.reduce((n, v) => n + Number(v < 155), 0)
}))
ok('no blank or flashing chart during the pinch', ink.length >= 3 && ink.every((n, i) => n > 100 && n >= 0.5 * Math.min(ink[i - 1] ?? n, ink[i + 1] ?? n)), ink.join(' '))
ok('a pinch out just after the opening zooms out', now.snaps.at(-1).k < now.before.k * 0.5, `${now.before.k} → ${now.snaps.at(-1).k}`)
ok('from 100 ms after it, every face with a photo in the window is shown (they came under the loader)', after.every((s) => s.waiting === 0), after.map((s) => `${s.waiting}/${s.cards}`).join(' '))
ok('and the chart is no layer of its own once the fingers are off', after.slice(2).every((s) => s.layer === ''), after.map((s) => s.layer || '-').join(' '))
ok('no errors on the page', !now.errors.length, now.errors.join(' | '))

const early = await visit('growing')
ok('a pinch while the chart grows ends the growing at once', early.snaps[0].growing === false && early.before.growing === true, JSON.stringify({ before: early.before.growing, after: early.snaps[0].growing }))
ok('and is not lost: the chart zooms out', early.snaps.at(-1).k < early.before.k * 0.5, `${early.before.k} → ${early.snaps.at(-1).k}`)
await br.close()
finish()
