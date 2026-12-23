// The preview of the print window is as fine as the screen shows it, and fills its place: at a tablet's pixel density, whole
// and looked at closer (2×, 4×, 8×), after the window is turned, and after the paper or the way of saving changes. A part
// looked at closely is drawn again at the screen's own resolution (data-print=detail); the picture under it is only a
// stand-in. Nothing in the window moves when a setting changes.
import sharp from 'sharp'
import { browser, finish, ok, O, COOKIE, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'
import { mode } from './print-window.mjs'

const br = await browser()
const ctx = await br.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, locale: 'en-GB' })
await ctx.addCookies(cookiesFor(O, COOKIE))
await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)))
await page.goto(O + '/')
await page.locator('.pcard').first().waitFor({ timeout: 60000 })
await sleep(800)
await page.locator('[data-warm=print]').first().click()
await page.getByRole('dialog').first().waitFor()

/** Whole drawing and, if there is one, the close-up are on the screen. */
const settled = async () => {
  await sleep(250)
  await page.waitForFunction(() => { const b = document.querySelector('[data-print=preview]'); return b?.dataset.preview === 'ready' && b.dataset.detail !== 'busy' }, null, { timeout: 90000 })
  await sleep(150)
}
const zoomTo = (to) => page.evaluate((target) => {
  const el = document.querySelector('[data-print=preview]'), r = el.getBoundingClientRect(), z = Number(el.dataset.zoom)
  el.dispatchEvent(new WheelEvent('wheel', { deltaY: -Math.log(target / z) / 0.01, ctrlKey: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }))
}, to)
/** Image pixels to the screen's physical pixels: 1 or more is as fine as the screen can show. */
const fineness = () => page.evaluate(() => {
  const d = document.querySelector('[data-print=detail]') ?? document.querySelector('[data-print=drawing]'), r = d.getBoundingClientRect()
  return { kind: d.dataset.print, ratio: d.naturalWidth / (r.width * devicePixelRatio) }
})
const rect = (sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round) }, sel)
const edges = async (clip) => {
  const { data, info } = await sharp(await page.screenshot({ clip })).greyscale().raw().toBuffer({ resolveWithObject: true })
  const g = []
  for (let y = 0; y < info.height - 1; y++) for (let x = 0; x < info.width - 1; x++) { const i = y * info.width + x; g.push(Math.hypot(data[i + 1] - data[i], data[i + info.width] - data[i])) }
  g.sort((a, b) => a - b)
  const top = g.slice(Math.floor(g.length * 0.99))
  return top.reduce((a, b) => a + b, 0) / top.length
}

await mode(page, 'Picture')
await settled()
const box = await rect('[data-print=preview]'), dialog = await rect('[data-print=dialog]')
ok('the preview fills the dialog down to its foot, not half of it', box[1] + box[3] >= dialog[1] + dialog[3] - 24, `preview ${box.join(',')}, dialog ${dialog.join(',')}`)
let f = await fineness()
ok('whole: the drawing has a pixel for every pixel of the screen', f.ratio >= 0.95, f.ratio.toFixed(2))

for (const z of [2, 4, 8]) {
  await zoomTo(z)
  await settled()
  f = await fineness()
  ok(`${z}×: the part in view is drawn again at the screen's own resolution`, f.kind === 'detail' && f.ratio >= 0.95, `${f.kind} ${f.ratio.toFixed(2)}`)
}
// Against the whole drawing stretched to the same size (what it was before): the close-up has far sharper edges.
const clip = await page.evaluate(() => { const r = document.querySelector('[data-print=preview]').getBoundingClientRect(); return { x: r.x + 4, y: r.y + 4, width: r.width - 8, height: r.height - 8 } })
const sharpEdges = await edges(clip)
await page.addStyleTag({ content: '[data-print=detail]{visibility:hidden!important}' })
await sleep(200)
const stretched = await edges(clip)
ok('8×: edges are at least 1.3 times sharper than the whole drawing stretched to the same size', sharpEdges >= stretched * 1.3, `${sharpEdges.toFixed(0)} against ${stretched.toFixed(0)}`)
await page.evaluate(() => { for (const s of document.querySelectorAll('style')) if (s.textContent.includes('[data-print=detail]{visibility')) s.remove() })

// Turning the window: the preview is made for the new place and is as fine again.
await zoomTo(1)
await settled()
for (const [w, h] of [[820, 1180], [1024, 768], [1180, 820]]) {
  await page.setViewportSize({ width: w, height: h })
  await settled()
  const b = await rect('[data-print=preview]'), d = await rect('[data-print=dialog]'), p = await rect('[data-print=page]')
  f = await fineness()
  ok(`${w}×${h}: the drawing fits its place and is fine`, p[2] <= b[2] && p[3] <= b[3] && f.ratio >= 0.95 && b[3] > 0.3 * d[3], `page ${p.slice(2).join('×')} in ${b.slice(2).join('×')}, ${f.ratio.toFixed(2)}`)
}

// A setting changed: the window keeps its place and size.
const still = await rect('[data-print=preview]')
for (const name of ['One sheet', 'Sheets', 'Picture']) {
  await mode(page, name)
  await settled()
  ok(`${name}: the preview does not move or change size`, (await rect('[data-print=preview]')).join() === still.join(), (await rect('[data-print=preview]')).join())
}
ok('no page error', errors.length === 0, errors.join('; '))
await br.close()
finish()
