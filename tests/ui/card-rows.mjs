// The rows of the card's Genogram tab are one card each (components/ui/card-row.tsx): the hover fill covers the whole row,
// the trash button inside it; every badge is the same disc; no row carries a title that repeats its text; and pointing at a
// relationship (or a marker), with the mouse or the keyboard, steps the rest of the chart back and keeps that line and its
// two people (or that badge) at full strength, then lets go. At a phone, the 914 window and a laptop. Invented people only.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const call = async (path, json, method = 'POST') => {
  const r = await fetch(`${O}/api/v1/${path}`, { method, headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const person = async (givenName, surname) => (await call('persons', { person: { givenName, surname, sex: 'F', living: false, birthDate: '1901' } })).id
const hub = await person('Rowa', 'Hubertson')
const [b, c, d] = [await person('Bela', 'Rowtest'), await person('Cora', 'Rowtest'), await person('Dina', 'Rowtest')]
const note = 'Диплом инженера-механика, полученный в Ленинградском политехническом институте после войны; сохранились зачётная книжка и письмо матери. '.repeat(2)
await call(`persons/${hub}`, { markers: [
  { id: 'r1', kind: 'peacemaker', from: '1940', note },
  { id: 'r2', kind: 'breadwinner', from: '1920' },
  { id: 'r3', kind: 'patriarch' },
] }, 'PATCH')
for (const [i, other] of [b, c, d].entries()) await call('ties', { aId: hub, bId: other, kind: ['close', 'distant', 'conflict'][i], direction: 'mutual', ...(i === 0 ? { from: '1930', to: '1945' } : {}) })

const VIEWS = { phone: { width: 390, height: 844 }, w914: { width: 914, height: 992 }, laptop: { width: 1440, height: 900 } }
const br = await browser()
const SHOT = process.env.CR_PREFIX ?? 'card-rows'
const panel = (page) => page.locator('aside.panel [role=tabpanel][data-state=active]')

for (const [view, size] of Object.entries(VIEWS)) {
  const { page, errors } = await open(br, size, { lang: 'en' })
  await page.goto(`${O}/?p=${hub}`)
  await page.locator('aside.panel').waitFor({ timeout: 60000 })
  await page.locator('aside.panel [role=tab]').filter({ hasText: /Genogram/ }).first().click()
  await panel(page).locator('[data-card-row]').first().waitFor({ timeout: 15000 })
  await sleep(600)
  await page.locator('.world .pcard').first().waitFor({ state: 'attached', timeout: 30000 })
  const rows = panel(page).locator('[data-card-row]')
  const count = await rows.count()
  ok(`${view}: three markers and three relationships are rows of the kit`, count === 6, String(count))
  await shot(page, `${SHOT}-${view}-rest`)

  // 1. The hover fill is the whole row, the trash inside it.
  const geometry = []
  for (let i = 0; i < count; i++) {
    const row = rows.nth(i)
    await row.scrollIntoViewIfNeeded()
    await row.locator('[data-card-row-main]').hover()
    await sleep(250)
    const g = await row.evaluate((el) => {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el)
      const main = el.querySelector('[data-card-row-main]').getBoundingClientRect()
      const act = el.querySelector('[data-card-row-actions]'), a = act?.getBoundingClientRect()
      const btn = act?.querySelector('button')?.getBoundingClientRect()
      const rgba = cs.backgroundColor.match(/[\d.]+/g).map(Number)
      return { r: [r.left, r.top, r.right, r.bottom], bg: cs.backgroundColor, painted: rgba.length < 4 || rgba[3] > 0, mainLeft: main.left - r.left, mainH: main.height - r.height, actionsRight: a ? r.right - a.right : null, btnInside: btn ? btn.left >= r.left - 0.5 && btn.right <= r.right + 0.5 && btn.top >= r.top - 0.5 && btn.bottom <= r.bottom + 0.5 : null, btnOpacity: act ? +getComputedStyle(act).opacity : null, btnW: btn ? btn.width : null, btnH: btn ? btn.height : null }
    })
    geometry.push(g)
  }
  ok(`${view}: hovering a row paints the whole row`, geometry.every((g) => g.painted), geometry.map((g) => g.bg).join(' | '))
  ok(`${view}: the trash button is inside the painted row, at its right edge`, geometry.every((g) => g.btnInside === true && g.actionsRight <= 8), JSON.stringify(geometry.map((g) => [g.btnInside, g.actionsRight])))
  ok(`${view}: the pressed area fills the row's height and starts at its left edge`, geometry.every((g) => Math.abs(g.mainH) <= 1 && g.mainLeft <= 48), JSON.stringify(geometry.map((g) => [g.mainLeft, g.mainH])))
  ok(`${view}: the actions are shown on the hovered row`, geometry.every((g) => g.btnOpacity === 1))
  if (size.width <= 640) ok(`${view}: a finger's target is at least 44 px`, geometry.every((g) => g.btnW >= 43.5 && g.btnH >= 43.5), JSON.stringify(geometry.map((g) => [g.btnW, g.btnH])))
  await page.mouse.move(0, 0)
  if (size.width > 640) {
    await sleep(250)
    const idle = await rows.first().evaluate((el) => +getComputedStyle(el.querySelector('[data-card-row-actions]')).opacity)
    ok(`${view}: the actions of a row at rest stay out of sight with a mouse`, idle === 0, String(idle))
  }

  // 2. Every badge is the same disc.
  const badges = await panel(page).locator('.crow-badge').evaluateAll((els) => els.map((e) => { const cs = getComputedStyle(e); return { radius: cs.borderTopLeftRadius, w: cs.borderTopWidth, bg: cs.backgroundColor, round: e.getBoundingClientRect().width === e.getBoundingClientRect().height } }))
  ok(`${view}: the markers' badges are one treatment: round, bordered, tinted`, badges.length === 3 && badges.every((x) => x.round && parseFloat(x.radius) >= 14 && x.w === '1px' && x.bg !== 'rgba(0, 0, 0, 0)' && x.w === badges[0].w), JSON.stringify(badges))

  // 3. No title that repeats the text.
  const titles = await panel(page).evaluate((root) => [...root.querySelectorAll('[data-card-row] [title], [data-card-row][title]')].filter((el) => el.tagName !== 'BUTTON').map((el) => ({ t: el.title.slice(0, 40), cut: el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1 })))
  ok(`${view}: no row has a title before it is pointed at`, titles.length === 0, JSON.stringify(titles))
  if (size.width > 640) {
    const tipped = []
    for (let i = 0; i < count; i++) {
      await rows.nth(i).scrollIntoViewIfNeeded()
      await rows.nth(i).locator('.crow-title').hover()
      await sleep(1000)
      const tip = await page.locator('#hint-box').count()
      const cut = await rows.nth(i).locator('.crow-title').evaluate((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)
      if (tip && !cut) tipped.push(i)
    }
    ok(`${view}: a row whose title shows whole gets no tooltip`, tipped.length === 0, tipped.join(','))
    await page.mouse.move(0, 0)
  }

  // 4. A relationship row lights its line and its two people.
  const tieRows = panel(page).locator('[data-card-row][data-tie]')
  const probe = (tieId, ends) => page.evaluate(([tieId, ends]) => {
    const world = document.querySelector('.world')
    const op = (el) => (el ? +getComputedStyle(el).opacity : null)
    const people = [...world.querySelectorAll('.pcard')].map((p) => ({ id: p.dataset.person, o: op(p), ring: getComputedStyle(p.querySelector('.ava') ?? p).outlineStyle }))
    return { focus: world.dataset.focus ?? null, line: op(world.querySelector(`[data-tie-line="${tieId}"]`)), lineW: parseFloat(getComputedStyle(world.querySelector(`[data-tie-line="${tieId}"] .tie-stroke`) ?? world).strokeWidth), others: [...world.querySelectorAll('[data-tie-line]')].filter((t) => t.dataset.tieLine !== tieId).map(op), ends: people.filter((p) => ends.includes(p.id)), rest: people.filter((p) => !ends.includes(p.id)) }
  }, [tieId, ends])
  const tieId = await tieRows.first().getAttribute('data-tie')
  await sleep(1500)
  const base = await probe(tieId, [hub, b])
  ok(`${view}: nothing is dimmed at rest`, base.focus === null && base.rest.every((p) => p.o === 1) && base.ends.length >= 1, JSON.stringify([base.focus, base.ends, base.rest.map((p) => p.o)]))
  await tieRows.first().scrollIntoViewIfNeeded()
  await tieRows.first().locator('[data-card-row-main]').hover()
  await sleep(400)
  const lit = await probe(tieId, [hub, b])
  ok(`${view}: pointing at a relationship keeps its line and its two people at full strength`, lit.focus === 'tie' && lit.line === 1 && lit.ends.every((p) => p.o === 1 && p.ring !== 'none'), JSON.stringify(lit))
  ok(`${view}: ...and steps everything else back`, lit.rest.length > 0 && lit.rest.every((p) => p.o <= 0.35) && lit.others.every((o) => o <= 0.35), JSON.stringify([lit.rest.map((p) => p.o), lit.others]))
  ok(`${view}: the lit line is heavier than at rest`, lit.lineW > base.lineW, `${base.lineW} → ${lit.lineW}`)
  if (view === 'laptop') await shot(page, `${SHOT}-${view}-tie-hover`)
  await page.mouse.move(0, 0)
  await sleep(400)
  const after = await probe(tieId, [hub, b])
  ok(`${view}: leaving the row puts the chart back`, after.focus === null && after.rest.every((p) => p.o === 1) && after.others.every((o) => o === base.others[0] || o >= 0.6), JSON.stringify(after))

  // 5. A marker row lights its badge on the person's card.
  const markerRow = panel(page).locator('[data-card-row][data-marker-kind="peacemaker"]')
  const dots = () => page.evaluate((id) => [...document.querySelectorAll(`.world [data-person="${id}"] .geno-dot`)].map((d) => ({ kind: d.dataset.kind, o: +getComputedStyle(d).opacity, ring: getComputedStyle(d).boxShadow !== 'none' && d.hasAttribute('data-focus-hit') })), hub)
  await markerRow.locator('[data-card-row-main]').hover()
  await sleep(400)
  const dotsLit = await dots()
  const mine = dotsLit.find((x) => x.kind === 'peacemaker')
  ok(`${view}: pointing at a marker rings its badge on the card and dims the card's other badges`, !!mine && mine.ring && mine.o === 1 && dotsLit.length === 3 && dotsLit.filter((x) => x.kind !== 'peacemaker').every((x) => x.o <= 0.35), JSON.stringify(dotsLit))
  ok(`${view}: ...and leaves the other cards alone`, await page.evaluate(() => [...document.querySelectorAll('.world .pcard:not([data-focus-hit])')].every((p) => +getComputedStyle(p).opacity === 1)))
  await page.mouse.move(0, 0)
  await sleep(400)
  ok(`${view}: leaving the marker row puts the badges back`, (await dots()).every((x) => x.o === 1 && !x.ring))

  // 6. The keyboard does the same.
  await page.keyboard.press('Shift')
  await tieRows.nth(1).locator('[data-card-row-main]').focus()
  await sleep(400)
  const tie2 = await tieRows.nth(1).getAttribute('data-tie')
  const kb = await probe(tie2, [hub, c])
  ok(`${view}: focusing a relationship with the keyboard lights it the same way`, kb.focus === 'tie' && kb.line === 1 && kb.ends.every((p) => p.o === 1) && kb.rest.every((p) => p.o <= 0.35), JSON.stringify(kb))
  await page.evaluate(() => document.activeElement?.blur())
  await sleep(300)
  ok(`${view}: moving the focus away lets go`, (await probe(tie2, [hub, c])).focus === null)

  // 7. Closing the card lets go as well.
  await tieRows.first().locator('[data-card-row-main]').hover()
  await sleep(300)
  await page.keyboard.press('Escape')
  await sleep(700)
  ok(`${view}: closing the card clears the highlight`, await page.evaluate(() => !document.querySelector('.world')?.dataset.focus))
  ok(`${view}: no script errors`, !errors.length, errors.join(' | '))
  await page.context().close()
}
await br.close()
finish()
