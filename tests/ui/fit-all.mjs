// "Show everyone" (the chart's context menu, and the 0 key): the whole chart ends up inside the free area of the
// screen, centred, however it was panned or zoomed before, with the card open or not, flipped or not; asking again
// changes nothing. Runs on a large archive and on the demo family, at a laptop, a narrow window and a phone.
import { browser, finish, ok, open, openSettledChart, O, COOKIE, shot, sleep } from './lib.mjs'

const graph = await fetch(`${O}/api/v1/graph`, { headers: { cookie: COOKIE } }).then((r) => r.json())
const people = graph.persons.length
console.log(`${people} people`)
const br = await browser()
const SIZES = [{ width: 1440, height: 900 }, { width: 914, height: 992 }, { width: 390, height: 844 }]

/** The free area, from what the page really shows: below the top bar, above the bottom row, left of the card. */
const free = (page) => page.evaluate(() => {
  const r = (s) => document.querySelector(s)?.getBoundingClientRect()
  const W = innerWidth, H = innerHeight
  const nav = r('nav.main-bar'), row = r('.bottom-row'), panel = r('aside.panel'), rail = r('.view-tools:not(.folded)')
  const phone = W <= 640
  // The bars hug the top on a laptop and the bottom on a phone; the rail is a strip in a corner.
  const topBar = Math.max(nav && nav.top < H / 2 ? nav.bottom : 0, rail && rail.width > rail.height ? rail.bottom : 0)
  const bottomBar = Math.min(row ? row.top : H, nav && nav.top >= H / 2 ? nav.top : H)
  return {
    W, H,
    left: 0, top: topBar, bottom: bottomBar,
    right: Math.min(panel && !phone ? panel.left : W, rail && rail.height >= rail.width && rail.left > (panel && !phone ? panel.left : W) / 2 ? rail.left : W),
    panelTop: panel && phone ? panel.top : null,
  }
})
const boxes = (page) => page.evaluate(() => [...document.querySelectorAll('.pcard')].map((e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom] }))
const union = (bs) => [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))]

/** An empty spot of the chart to press on. */
const emptySpots = (page, room = false) => page.evaluate((room) => {
  const pn = document.querySelector('aside.panel')?.getBoundingClientRect()
  const out = []
  const canvas = document.querySelector('.canvas, [data-chart], main#chart > div') ?? document.body
  for (let y = 120; y < innerHeight - 140; y += 23) for (let x = 40; x < innerWidth - 40; x += 29) {
    // The menu is 230 × 230: it must fit before the card's panel, which lies over it.
    if (room && pn && (innerWidth > 640 ? x + 240 > pn.left : y + 240 > pn.top)) continue
    if (room && (x + 240 > innerWidth || y + 240 > innerHeight)) continue
    const e = document.elementFromPoint(x, y)
    if (e && canvas.contains(e) && !e.closest('.pcard, .float, aside, nav, button, svg path, [role=menu]') && !e.closest('.bottom-row, .view-tools')) out.push({ x, y })
  }
  return out
}, room)

async function showEveryone(page) {
  await page.locator('.toast').getByRole('button', { name: 'Close' }).click({ timeout: 300 }).catch(() => {})
  const item = page.getByRole('menuitem', { name: 'Show everyone' })
  const spots = await emptySpots(page, true)
  let opened = false
  // Some empty-looking spots belong to a line's hit area; try others until the chart's own menu opens.
  for (const at of spots.filter((_, i) => i % 7 === 0).slice(0, 12)) {
    await page.mouse.click(at.x, at.y, { button: 'right' })
    if (await item.isVisible({ timeout: 600 }).catch(() => false)) { opened = true; break }
    await page.keyboard.press('Escape')
  }
  if (opened) await item.click()
  else {
    // Keyboard activation moves focus into the panel, where chart shortcuts are disabled.
    const panel = page.locator('aside.panel:focus')
    if (await panel.count()) await panel.blur()
    await page.keyboard.press('0')
  }
  await sleep(900)
  // Fitting a large tree redraws its captions over several frames.
  await page.waitForFunction(() => {
    const world = document.querySelector('.world')
    const k = Number(document.querySelector('.canvas').style.getPropertyValue('--k'))
    return !world.getAnimations().length && Math.abs(new DOMMatrix(getComputedStyle(world).transform).a - k) < 0.00001
  }, undefined, { timeout: 5000 })
}

async function check(page, name) {
  const f = await free(page)
  const bs = await boxes(page)
  // Fit includes relationship curves and labels that can extend beyond the last card.
  const ties = await page.evaluate(() => [...document.querySelectorAll('.tie-stroke, .tie-fill, .tie-chip')].map((el) => {
    const r = el.getBoundingClientRect()
    return [r.left, r.top, r.right, r.bottom]
  }))
  const u = union([...bs, ...ties])
  const m = 1.5
  const toast = await page.getByText('too large to fit even at the smallest zoom').count()
  const inside = u[0] >= f.left - m && u[2] <= f.right + m && u[1] >= f.top - m && u[3] <= (f.panelTop ?? f.bottom) + m && u[3] <= f.bottom + m
  ok(`${name}: the fixture fits without a zoom warning`, toast === 0)
  ok(`${name}: every person is drawn (${bs.length} of ${people})`, bs.length === people)
  ok(`${name}: the whole chart is in the free area`, inside, `chart ${u.map(Math.round)} free l${f.left} t${Math.round(f.top)} r${Math.round(f.right)} b${Math.round(f.panelTop ?? f.bottom)}`)
  const bottom = Math.min(f.bottom, f.panelTop ?? f.bottom)
  const cx = (u[0] + u[2]) / 2 - (f.left + f.right) / 2, cy = (u[1] + u[3]) / 2 - (f.top + bottom) / 2
  ok(`${name}: centred within 2 %`, Math.abs(cx) <= 0.02 * (f.right - f.left) + 2 && Math.abs(cy) <= 0.02 * (bottom - f.top) + 2, `off by ${Math.round(cx)}, ${Math.round(cy)}`)
  return u
}

for (const size of SIZES) {
  const label = `${size.width}`
  const { page, ctx, errors } = await open(br, size)
  await openSettledChart(page)
  // The view the chart opens with, before anyone has touched it: the whole family centred when it is readable that way,
  // otherwise a readable zoom with people in view (the whole of it is one "Show everyone" away).
  {
    const k = await page.evaluate(() => Number(document.querySelector('.canvas')?.style.getPropertyValue('--k')))
    const inView = await page.evaluate(() => [...document.querySelectorAll('.pcard')].filter((e) => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight }).length)
    ok(`${label}: as opened, the chart is readable with people in view`, k >= 0.64 && inView >= 3, `k ${k.toFixed(2)}, ${inView} in view`)
  }

  // Panned and zoomed by hand first.
  await page.mouse.move(size.width / 2, size.height / 2)
  await page.mouse.wheel(0, -900); await sleep(300)
  const spot = (await emptySpots(page))[3]
  if (spot) { await page.mouse.move(spot.x, spot.y); await page.mouse.down(); await page.mouse.move(spot.x - 150, spot.y - 60, { steps: 6 }); await page.mouse.up() }
  await sleep(300)
  await showEveryone(page)
  const first = await check(page, `${label}: after zoom and pan`)
  await shot(page, `fit-all-${label}-${people}`)
  await showEveryone(page)
  const again = union(await boxes(page))
  ok(`${label}: asking again changes nothing`, first.every((v, i) => Math.abs(v - again[i]) <= 1), `${first.map(Math.round)} → ${again.map(Math.round)}`)

  // The zoom-out far past the chart, then the menu.
  await page.mouse.move(size.width / 2, size.height / 2)
  await page.mouse.wheel(0, 2500); await sleep(300)
  await showEveryone(page)
  await check(page, `${label}: after zooming far out`)

  // With a card open.
  // Overview markers can be smaller than a CSS pixel, with no reliable click point.
  const card = page.locator('.pcard .card-main').first()
  const bounds = await card.boundingBox()
  if (bounds && Math.min(bounds.width, bounds.height) < 2) await card.press('Enter')
  else await card.click({ timeout: 5000 })
  await page.locator('aside.panel').waitFor({ timeout: 10000 })
  await sleep(800)
  await showEveryone(page)
  await check(page, `${label}: card open`)
  await shot(page, `fit-all-${label}-${people}-card`)
  await page.keyboard.press('Escape'); await sleep(500)
  if (await page.locator('aside.panel').count()) await page.locator('aside.panel [aria-label*="lose"]').first().click().catch(() => {})
  await sleep(600)

  // Flipped.
  const at = (await emptySpots(page, true))[0]
  if (at) {
    await page.mouse.click(at.x, at.y, { button: 'right' })
    await page.getByRole('menuitem', { name: 'Flip the chart' }).click()
    await sleep(1500)
    await showEveryone(page)
    await check(page, `${label}: flipped`)
    await page.mouse.click(5, 5).catch(() => {})
  }
  ok(`${label}: no page errors`, errors.length === 0, errors.join('; '))
  await ctx.close()
}
await br.close()
finish()
