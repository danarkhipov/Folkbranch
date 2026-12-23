// An icon sits in the middle of the control that holds it: the plus buttons round a portrait, the buttons of the bars and the
// rail, the badges with an icon in them, the map's marks, the locate button. Measured on the pixels the browser painted (the "ink"
// of the icon against the centre of its button or circle: tests/ui/ink.mjs), at a phone, a tablet and a laptop, at 2x and 3x:
// no more than half a pixel off, in x and in y; a symmetric shape by its box, a pointing one (a chevron, a triangle) by the
// nearer of its box and its centre of mass. And a round icon button is a button's size, not a plate: the map's locate button was
// as wide as the rail (197 px on a phone) with a 16 px icon in the middle. Invented people only.
import { browser, finish, ok, O, COOKIE, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'
import { discover, inkOffset, isolate, ISO_STYLE, isoOff, isoOn, pictureOf } from './ink.mjs'

const SIZES = [['phone', 390, 844, 3, true], ['phone', 390, 844, 2, true], ['tablet', 820, 1180, 2, true], ['tablet', 820, 1180, 3, true], ['desktop', 1440, 900, 2, false], ['desktop', 1440, 900, 3, false]]
const ASYM = /chevron|caret|arrow|play|triangle|send|corner|undo|redo|reply|forward|navigation|pointer|skip|house-plus|briefcase/i
/** What is allowed to be more than half a pixel off, and why. */
const KNOWN = [
  [/^(Speed|Скорость)/, 'a text "1×", not an icon: its digit and its sign stand on one baseline'],
]
const br = await browser()

/** Every icon in view, measured. Returns rows { key, kind, label, err, dx, dy }. */
async function measure(page, size, dpr, hover = false) {
  await page.addStyleTag({ content: ISO_STYLE }).catch(() => {})
  await sleep(250)
  const list = await page.evaluate(discover)
  const rows = []
  await page.evaluate(isoOn, hover)
  for (const it of list) {
    const loc = page.locator(`[data-ic="${it.i}"]`)
    const c = await loc.evaluate(isolate, it.kind === 'icon+label').catch(() => null)
    if (!c) continue
    const { clip, png } = await pictureOf(page, c, size)
    if (png.width !== Math.round(clip.width * dpr)) continue
    const m = inkOffset(png, c, dpr, clip)
    const label = it.label || it.glyph || it.lucide || it.own || it.anc
    const row = { key: `${label}|${it.kind}`, kind: it.kind, label, lucide: it.lucide, w: c.w, h: c.h }
    if (m.bad) { rows.push({ ...row, skipped: m.bad }); continue }
    const asym = ASYM.test(it.lucide) || ASYM.test(it.glyph)
    const ex = asym ? Math.min(Math.abs(m.bboxDx), Math.abs(m.massDx)) : Math.abs(m.bboxDx)
    const ey = it.kind === 'icon+label' ? 0 : asym ? Math.min(Math.abs(m.bboxDy), Math.abs(m.massDy)) : Math.abs(m.bboxDy)
    rows.push({ ...row, dx: m.bboxDx, dy: m.bboxDy, err: Math.max(ex, ey), plate: it.kind === 'icon' && Math.min(c.w, c.h) > 72 && Math.max(m.inkW, m.inkH) < Math.min(c.w, c.h) * 0.3 })
  }
  await page.evaluate(isoOff)
  return rows
}

// One device pixel at 2x is half a CSS pixel: the painted ink cannot stand nearer than that, and a button of 26.364 px (the zoom's steps) reads
// 0.5006. Float noise on one device pixel is not an icon off the middle.
const EPS = 0.01
const judge = (tag, rows) => {
  const off = rows.filter((r) => r.err > 0.5 + EPS && !KNOWN.some(([re]) => re.test(r.label)))
  ok(`${tag}: ${rows.filter((r) => r.err !== undefined).length} icons, none more than 0.5 px off centre`, off.length === 0, off.slice(0, 5).map((r) => `${r.label} ${r.dx.toFixed(2)},${r.dy.toFixed(2)}`).join('; '))
  const plates = rows.filter((r) => r.plate)
  ok(`${tag}: no round icon button grown into a plate`, plates.length === 0, plates.map((r) => `${r.label} ${Math.round(r.w)}x${Math.round(r.h)}`).join('; '))
}

for (const [name, w, h, dpr, touch] of SIZES) {
  const tag = `${name} ${w}x${h} @${dpr}x`
  const ctx = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(O, COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage()
  await page.goto(`${O}/`)
  await page.locator('nav.main-bar').waitFor({ timeout: 60000 })
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(1500)

  // 1. A portrait with its plus buttons: pointed at with a mouse, touched with a finger (the card opens, its buttons stay).
  const card = await page.evaluate(() => {
    const cs = [...document.querySelectorAll('.pcard .card-main')].map((c) => { const r = c.getBoundingClientRect(); return { id: c.closest('[data-person]')?.dataset.person, x: r.x + r.width / 2, y: r.y + r.height / 2, ok: c.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) } }).filter((c) => c.ok && c.y > innerHeight * 0.2 && c.y < innerHeight * 0.55)
    return cs.sort((a, b) => Math.hypot(a.x - innerWidth / 2, a.y - innerHeight * 0.35) - Math.hypot(b.x - innerWidth / 2, b.y - innerHeight * 0.35))[0]
  })
  if (touch) await page.touchscreen.tap(card.x, card.y)
  else await page.mouse.move(card.x, card.y)
  await sleep(touch ? 1800 : 600)
  const chart = await measure(page, { width: w, height: h }, dpr, !touch)
  const plus = chart.filter((r) => /^Add (parent|child|spouse|partner)/i.test(r.label) && r.err !== undefined)
  ok(`${tag}: the plus buttons round a portrait are measured (${plus.length})`, plus.length >= 3)
  ok(`${tag}: the bar and rail icons are measured`, chart.filter((r) => r.lucide && r.err !== undefined).length >= 8, `${chart.length} found`)
  judge(`${tag} chart`, chart)

  // 2. The map, after the camera was moved: the locate button is back.
  await page.locator('[aria-label="Map"]:visible').first().evaluate((e) => e.click())
  await page.locator('.leaflet-container').first().waitFor({ state: 'attached', timeout: 60000 })
  await sleep(3500)
  await page.mouse.move(w * 0.4, h * 0.5); await page.mouse.down(); await page.mouse.move(w * 0.3, h * 0.45, { steps: 8 }); await page.mouse.up()
  await sleep(1200)
  const locate = await page.locator('.map-follow').first().boundingBox()
  ok(`${tag}: the locate button is a button's size (44–64 px)`, !!locate && locate.width >= 44 && locate.width <= 64 && Math.abs(locate.width - locate.height) < 1, locate ? `${Math.round(locate.width)}x${Math.round(locate.height)}` : 'not shown')
  const map = await measure(page, { width: w, height: h }, dpr)
  ok(`${tag}: the map's marks and controls are measured`, map.filter((r) => r.err !== undefined).length >= 6, `${map.length} found`)
  judge(`${tag} map`, map)
  await ctx.close()
}
await br.close()
finish()
