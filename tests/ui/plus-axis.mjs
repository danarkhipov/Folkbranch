// The round plus buttons around a hovered (or selected) card sit exactly on the axes of the portrait: the top one on
// the vertical axis where the parent line enters the card, the bottom one under it, the two side ones on the
// horizontal axis at the same distance - whatever the card's width, a wrapped name, a role tag or a marker badge, at
// every zoom, with a mouse and with a finger - and they never touch the badge. Invented people only.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const person = async (givenName, surname, sex, kinds = []) => {
  const p = await api('persons', { person: { givenName, surname, sex, living: false, markers: kinds.map((kind, i) => ({ id: `pa-${givenName}-${i}`, kind })) } })
  return p.id
}
const K = ['patriarch', 'matriarch', 'breadwinner', 'family-historian', 'kinkeeper', 'peacemaker', 'caregiver', 'many-children', 'profession-dynasty', 'ww2-participant', 'refugee']
const long = await person('Maximilian-Alexander', 'Featherstonehaugh-Montgomery', 'M', K.slice(0, 1))
const wife = await person('Ann', 'Lee', 'F')
await api('relations', { type: 'spouse', to: long, other: wife })
const kids = {
  three: await person('Tamara', 'Belova', 'F', K.slice(0, 3)),
  eleven: await person('Ivan', 'Belov', 'M', K),
  plain: await person('Zed', 'Ko', 'M'),
}
for (const id of Object.values(kids)) await api('relations', { type: id === kids.three ? 'daughter' : 'son', to: long, other: id, otherParentId: wife })

const SPECS = [['long name, one badge', long], ['tag, three badges', kids.three], ['tag, eleven badges', kids.eleven], ['tag, no badge', kids.plain], ['spouse, tag', wife]]
const ZOOMS = [0.6, 1, 1.5]
const meets = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const br = await browser()

/** Where everything is on the screen, for one card with its buttons showing. */
const measure = (page, id) => page.evaluate((id) => {
  const card = document.querySelector(`[data-person="${id}"]`)
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 } }
  const ava = box(card.querySelector('.ava'))
  const tools = Object.fromEntries([...card.querySelectorAll('.tool')].map((el) => [el.classList[2] ?? el.className, box(el)]))
  const pill = card.querySelector('.geno-mark')
  // The line that meets the card from above: the end of a stroke nearest to the portrait's top.
  const ends = []
  for (const path of document.querySelectorAll('svg.links path.line, svg path.line')) {
    const len = path.getTotalLength(), m = path.getScreenCTM()
    for (const l of [0, len]) { const p = path.getPointAtLength(l); ends.push({ x: p.x * m.a + p.y * m.c + m.e, y: p.x * m.b + p.y * m.d + m.f }) }
  }
  const line = ends.filter((e) => Math.abs(e.x - ava.cx) < 30 && e.y > ava.y - 40 && e.y < ava.y + 10).sort((a, b) => Math.abs(a.x - ava.cx) - Math.abs(b.x - ava.cx))[0] ?? null
  return { ava, tools, pill: pill ? box(pill) : null, line, lbl: getComputedStyle(card.querySelector('.tools') ?? card).getPropertyValue('--lbl'), mk: getComputedStyle(card).getPropertyValue('--mk') }
}, id)

/** The chart at a zoom, as the zoom handler would leave it, with the card in the middle of the window. */
const zoomTo = (page, id, k) => page.evaluate(([id, k]) => {
  const canvas = document.querySelector('.canvas'), world = document.querySelector('.world'), card = document.querySelector(`[data-person="${id}"]`)
  world.classList.remove('animate'); world.style.transition = 'none'
  const cur = new DOMMatrix(getComputedStyle(world).transform)
  const x0 = (card.getBoundingClientRect().x + card.offsetWidth * cur.a / 2 - canvas.getBoundingClientRect().x - cur.e) / cur.a
  const y0 = (card.getBoundingClientRect().y + 40 * cur.a - canvas.getBoundingClientRect().y - cur.f) / cur.a
  const r = canvas.getBoundingClientRect()
  const x = r.width / 2 - x0 * k, y = r.height / 2 - y0 * k
  world.style.transform = `translate(${x}px,${y}px) scale(${k})`
  world.classList.toggle('far', k < 0.35)
  const s = canvas.style
  s.setProperty('--tx', `${x}px`); s.setProperty('--ty', `${y}px`); s.setProperty('--k', String(k))
  // The size of the words and of the badge stands on each card (components/chart-cards.tsx).
  card.style.setProperty('--lbl', String(Math.round(Math.min(1.3, Math.max(1, 1 / k)) * 20) / 20))
  card.style.setProperty('--mk', String(Math.round(Math.min(1.7, Math.max(1, 0.95 / k)) * 10) / 10))
}, [id, k])

const HALF_TOL = 0.5
for (const mode of ['mouse', 'touch']) {
  const { page, ctx, errors } = await open(br, mode === 'touch' ? { width: 390, height: 844 } : { width: 1440, height: 900 })
  await page.goto(O); await page.locator('.pcard').first().waitFor({ timeout: 60000 }); await sleep(1500)
  // The grandparent in focus gives the others their role tags.
  await page.locator(`[data-person="${long}"] .ava`).first().click({ force: true }).catch(() => {})
  await sleep(600)
  if (await page.locator('.panel').count()) await page.locator('.panel header button[aria-label="Close"]').click().catch(() => {})
  await sleep(400)
  for (const [name, id] of SPECS) for (const k of ZOOMS) {
    const label = `${mode}, ${name}, zoom ${k}`
    // A card far from the window is not drawn yet: the chart is told to bring it in view first.
    if (!(await page.locator(`[data-person="${id}"]`).count())) { await page.goto(`${O}/?p=${id}`); await page.locator(`[data-person="${id}"]`).waitFor({ timeout: 30000 }); await sleep(1200); if (await page.locator('.panel').count()) await page.locator('.panel header button[aria-label="Close"]').click().catch(() => {}); await sleep(500) }
    if (mode === 'mouse') await page.mouse.move(2, 2)
    await zoomTo(page, id, k); await sleep(150)
    const cardEl = page.locator(`[data-person="${id}"]`)
    if (mode === 'mouse') await cardEl.locator('.ava').hover({ timeout: 5000 })
    else {
      // On touch the plus buttons belong to the opened card (a touch leaves no hover behind, since 1.12). Opening it by its address
      // is what a finger's tap ends in, and does not depend on where the test's own zoom left the card on the screen.
      if (!(await page.locator(`[data-person="${id}"].focus`).count())) { await page.goto(`${O}/?p=${id}`); await cardEl.waitFor({ timeout: 30000 }); await sleep(1200); await zoomTo(page, id, k); await sleep(150) }
    }
    await page.locator(`[data-person="${id}"] .tool.top`).first().waitFor({ timeout: 4000 }).catch(() => {})
    await sleep(250)
    const m = await measure(page, id)
    if (mode === 'touch' && await page.locator('.panel').count()) { await page.locator('.panel header button[aria-label="Close"]').click().catch(() => {}); await sleep(300) }
    const t = m.tools
    if (!t.top || !t.bottom || !t.left || !t.right) { ok(`${label}: four plus buttons`, false, Object.keys(t).join(',')); continue }
    const off = {
      top: t.top.cx - m.ava.cx, bottom: t.bottom.cx - m.ava.cx,
      left: t.left.cy - m.ava.cy, right: t.right.cy - m.ava.cy,
      gap: (m.ava.cx - t.left.cx) - (t.right.cx - m.ava.cx),
      line: m.line ? t.top.cx - m.line.x : null,
    }
    const fine = Math.abs(off.top) <= HALF_TOL && Math.abs(off.bottom) <= HALF_TOL && Math.abs(off.left) <= HALF_TOL && Math.abs(off.right) <= HALF_TOL && Math.abs(off.gap) <= HALF_TOL
    ok(`${label}: every plus is on its axis`, fine, `top ${off.top.toFixed(2)} bottom ${off.bottom.toFixed(2)} left ${off.left.toFixed(2)} right ${off.right.toFixed(2)} side-gap ${off.gap.toFixed(2)} px`)
    if (m.line) ok(`${label}: the top plus is under the parent line`, Math.abs(off.line) <= HALF_TOL, `${off.line.toFixed(2)} px`)
    if (m.pill) {
      const hit = Object.entries(t).filter(([, b]) => meets(b, m.pill)).map(([s]) => s)
      ok(`${label}: the badge touches no plus`, hit.length === 0, hit.join(',') || `lbl ${m.lbl} mk ${m.mk}`)
    }
    if (k === 1 || k === 0.6) await shot(page, `plus-axis-${mode}-${name.replace(/\W+/g, '-')}-${k}`)
  }
  ok(`${mode}: no script errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
