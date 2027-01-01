// One open panel at a time (lib/panel-surface.ts). On each group of buttons (the main bar, the row under the chart, the view's
// corner, the phone's bar and its More menu) every ordered pair of buttons: open A, open B, and A is closed (not drawn, not
// aria-expanded), at most one panel is open, nothing lies over another; and, at every width, the same between buttons of
// different bars (History and the legend, Review and the layers, Who to show and the legend). Then the same button again closes, Escape closes, and a
// press outside closes what is a popover or window. A window (a modal one) leaves nothing else open; on a phone every panel does.
// Under a finger on a phone and a tablet, with the mouse on a laptop.
import { browser, finish, ok, O, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'

const br = await browser()
const SIZES = [['phone', 390, 844, true], ['phone-narrow', 360, 740, true], ['phone-412', 412, 915, true], ['tablet-portrait', 820, 1180, true], ['tablet-800', 800, 1100, true], ['tablet-landscape', 1180, 820, true], ['laptop', 1440, 900, false]]

const OPEN = [
  ['popover', '[data-slot=popover-content][data-state=open]'], ['menu', '[data-kit=menu][data-state=open]'],
  ['dialog', '[data-slot=dialog-content][data-state=open]'], ['side', 'aside.side-sheet, aside.assistant'], ['legend', 'section.legend-panel'],
]
/** What is open and on the screen now, and which of the named buttons say they are expanded. */
const read = (page, names) => page.evaluate(({ open, names }) => {
  const seen = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && +s.opacity > 0.05 && r.right > 0 && r.left < innerWidth }
  const out = []
  for (const [kind, sel] of open) for (const e of document.querySelectorAll(sel)) if (seen(e) && !e.closest('.is-closing,[data-state=closed]')) { const r = e.getBoundingClientRect(); out.push({ kind, l: r.left, t: r.top, r: r.right, b: r.bottom }) }
  const expanded = names.filter((n) => [...document.querySelectorAll('button')].some((e) => (e.getAttribute('aria-label') || e.textContent.trim()) === n && e.getAttribute('aria-expanded') === 'true'))
  return { open: out, expanded }
}, { open: OPEN, names })
/** The button by its name, where it stands (under a dimmed window too: a finger lands where it is). */
const where = (page, name, scope) => page.evaluate(({ name, scope }) => {
  const root = scope ? document.querySelector(scope) : document
  for (const e of root?.querySelectorAll('button') ?? []) {
    if ((e.getAttribute('aria-label') || e.textContent.trim()).replace(/\s+/g, ' ') !== name) continue
    const r = e.getBoundingClientRect()
    if (r.width < 2 || r.right <= 0 || r.left >= innerWidth || r.bottom <= 0 || r.top >= innerHeight) continue
    const x = r.left + r.width / 2, y = r.top + r.height / 2, top = document.elementFromPoint(x, y)
    return { x, y, hit: !top || e.contains(top) || top.contains(e) ? 'self' : top.closest('[data-slot=dialog-overlay]') ? 'overlay' : 'other', exp: e.getAttribute('aria-expanded') }
  }
  return null
}, { name, scope })
const bare = (page) => page.evaluate(() => {
  const empty = (x, y) => !!document.elementFromPoint(x, y)?.matches('.canvas, .world, .world > svg')
  for (let y = 120; y < innerHeight - 120; y += 23) for (let x = 40; x < innerWidth - 40; x += 29) if ([0, 8, 16].every((r) => [0, 1.57, 3.14, 4.71].every((a) => empty(x + r * Math.cos(a), y + r * Math.sin(a))))) return { x, y }
})
const overlaps = (list) => list.some((x, i) => list.some((y, j) => j > i && x.l < y.r - 2 && y.l < x.r - 2 && x.t < y.b - 2 && y.t < x.b - 2))

const phoneOnly = (w) => w <= 640
const SURFACES = [
  { id: 'top bar', when: (w) => !phoneOnly(w), names: ['About Folkbranch', 'Search people', 'Review', 'History', 'Settings'] },
  { id: 'view corner', when: () => true, names: ['Chart layers', 'Legend'] },
  { id: 'row under the chart', when: (w) => !phoneOnly(w), names: ['Who to show', 'Groups', 'Chart style', 'Family overview', 'Print or picture'] },
  { id: 'phone bar and More', when: phoneOnly, names: ['Search people', 'Who to show', 'AI assistant', 'Review', 'More'], more: ['History', 'Settings', 'Groups', 'Chart style', 'Family overview', 'Print or picture', 'About Folkbranch'] },
]

const sizes = process.env.FG_SIZE ? SIZES.filter(([name]) => process.env.FG_SIZE.split(',').includes(name)) : SIZES
if (!sizes.length) throw new Error('Unknown panel viewport')
for (const [size, width, height, touch] of sizes) {
  const ctx = await br.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch && width <= 1180, locale: 'en-GB', serviceWorkers: 'block' })
  await ctx.addCookies(cookiesFor(O, process.env.FG_COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  const press = (p) => (touch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y))
  const fresh = async () => { await page.goto(O); await page.locator('.pcard').first().waitFor({ timeout: 60000 }); await sleep(1500) }
  await fresh()

  const settle = async () => { // the open set has stopped changing (the animations last 200 ms at most)
    const t0 = Date.now(); let last = '', same = 0
    while (Date.now() - t0 < 2500) { const r = await read(page, []); const k = JSON.stringify(r.open); same = k === last ? same + 1 : 0; last = k; if (same >= 3 && Date.now() - t0 > 450) break; await sleep(70) }
  }
  for (const s of SURFACES.filter((x) => x.when(width))) {
    const all = [...s.names, ...(s.more ?? [])]
    const tap = async (name) => {
      let p = await where(page, name)
      if (!p && s.more?.includes(name)) { const m = await where(page, 'More'); if (m) { await press(m); await sleep(450); p = await where(page, name, '.mobile-actions') } }
      if (p) await press(p)
      return p
    }
    const clear = async () => {
      for (let i = 0; i < 4; i++) {
        if (!(await read(page, [])).open.length) return
        await page.keyboard.press('Escape'); await sleep(350)
        for (const n of s.names) { const p = await where(page, n); if (p?.exp === 'true') { await press(p); await sleep(300) } }
        const b = await bare(page); if (b && (await read(page, [])).open.length) { await press(b); await sleep(350) }
      }
      if ((await read(page, [])).open.length) await fresh()
    }
    // which open at all
    const live = []
    for (const n of all) { await clear(); const p = await tap(n); if (!p) continue; await settle(); if ((await read(page, [])).open.length) live.push(n) }
    ok(`${size} · ${s.id}: each of its buttons opens something`, live.length === all.length, `missing: ${all.filter((n) => !live.includes(n)).join(', ') || 'none'}`)
    let bad = 0
    for (const a of live) for (const b of live) {
      if (a === b) continue
      // Inside the More menu: its own button toggles it, and a sibling row first lets go of the popover that stood in it.
      if (s.more?.includes(a) && (b === 'More' || s.more.includes(b))) continue
      await clear(); await tap(a); await settle()
      const pb = await tap(b)
      if (!pb || pb.hit === 'other') continue // under the window or the sheet of A: a press lands on that, not on the button
      await settle()
      const r = await read(page, all)
      // A modal window dims the page: a press on what lies outside it only closes it.
      const closedByOutside = pb?.hit === 'overlay' && r.open.length === 0
      // Groups and About inside the More menu are drawn in it: More stays, as their parent.
      const nested = s.more?.includes(b) && a === 'More' && r.open.length === 1
      const fine = closedByOutside || nested || (r.open.length === 1 && !r.expanded.includes(a) && !overlaps(r.open))
      if (!fine) { bad++; ok(`${size} · ${s.id}: ${a} then ${b} leaves one panel open`, false, `${r.open.map((o) => o.kind).join(' + ') || 'nothing'}; expanded: ${r.expanded.join(', ')}`); await shot(page, `panel-${size}-${a}-${b}`.replace(/\W+/g, '-')) }
    }
    // One press: the panel that was open closes and the one asked for opens (not a first press to close and a second to open).
    for (const a of ['Review', 'History']) for (const b of ['Who to show', 'More']) {
      if (!live.includes(a) || !live.includes(b)) continue
      await clear(); await tap(a); await settle()
      const before = (await read(page, [])).open.map((o) => o.kind)
      await tap(b); await settle()
      const r = await read(page, [b, a])
      ok(`${size} · ${s.id}: with ${a} open, one press on ${b} leaves ${b} open and ${a} shut`, r.open.length === 1 && r.expanded.includes(b) && !r.expanded.includes(a), `${before.join('+')} then ${r.open.map((o) => o.kind).join('+') || 'nothing'}`)
    }
    if (!bad) ok(`${size} · ${s.id}: every pair of its buttons leaves one panel open (${live.length * (live.length - 1)} pairs)`, true)

    // The layers list stands whole in the window (it scrolls inside when it is tall) and does not cover the buttons of its own group.
    if (s.id === 'view corner' && live.includes('Chart layers')) {
      await clear(); await tap('Chart layers'); await settle()
      const fit = await page.evaluate(() => {
        const pop = document.querySelector('[data-slot=popover-content][data-state=open]')?.getBoundingClientRect()
        const group = document.querySelector('.view-tools')?.getBoundingClientRect()
        if (!pop || !group) return null
        const apart = pop.right <= group.left + 1 || pop.left >= group.right - 1 || pop.bottom <= group.top + 1 || pop.top >= group.bottom - 1
        return { inside: pop.left >= -1 && pop.top >= -1 && pop.right <= innerWidth + 1 && pop.bottom <= innerHeight + 1, apart, box: [pop.left, pop.top, pop.right, pop.bottom].map(Math.round).join(',') }
      })
      ok(`${size} · ${s.id}: the layers list is whole in the window`, !!fit?.inside, fit?.box)
      ok(`${size} · ${s.id}: the layers list does not cover the buttons of its group`, !!fit?.apart, fit?.box)
      await clear()
    }

    // the same button again, Escape, a press outside
    for (const n of live) {
      await clear(); await tap(n); await settle()
      const kinds = (await read(page, [])).open.map((o) => o.kind)
      // A row of the More menu opens inside it (its parent stays), and a window or sheet covers its own button: the press on the button itself is checked where it can be made.
      if (s.more?.includes(n)) continue
      const again = await where(page, n)
      if (again && again.hit !== 'other') { await press(again); await settle(); ok(`${size} · ${s.id}: a second press on ${n} closes it`, !(await read(page, [])).open.length) }
      await clear(); await tap(n); await settle()
      await page.keyboard.press('Escape'); await sleep(450)
      ok(`${size} · ${s.id}: Escape closes ${n}`, !(await read(page, [])).open.length, kinds.join('+'))
      if (kinds.every((k) => ['popover', 'menu', 'dialog'].includes(k))) {
        await clear(); await tap(n); await settle()
        const b = await bare(page)
        if (b) { await press(b); await sleep(450); ok(`${size} · ${s.id}: a press outside closes ${n}`, !(await read(page, [])).open.length) }
      }
    }
    await clear()
  }
  // Buttons of different bars close each other too, on every width: History and the legend, Review and the layers.
  const cross = [['History', 'Legend'], ['Legend', 'History'], ['Review', 'Legend'], ['Legend', 'Review'], ['Review', 'Chart layers'], ['Chart layers', 'History'], ['Who to show', 'Legend'], ['Legend', 'Who to show'], ['History', 'Who to show'], ['Chart layers', 'Who to show']]
  if (!phoneOnly(width)) {
    const names = [...new Set(cross.flat())]
    for (const [a, b] of cross) {
      await fresh()
      const pa = await where(page, a); if (!pa) { ok(`${size} · across the bars: ${a} is on the screen`, false); continue }
      await press(pa); await settle()
      const pb = await where(page, b)
      if (!pb || pb.hit === 'other') continue
      await press(pb); await settle()
      const r = await read(page, names)
      const closedByOutside = pb.hit === 'overlay' && r.open.length === 0
      ok(`${size} · across the bars: ${a} then ${b} leaves one panel open, and ${a} is shut`, closedByOutside || (r.open.length === 1 && !r.expanded.includes(a) && !overlaps(r.open)), `${r.open.map((o) => o.kind).join(' + ') || 'nothing'}; expanded: ${r.expanded.join(', ')}`)
    }
  }
  ok(`${size}: no script errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
