// A card's marker badge and its list, by the mouse: resting on a badge for about half a second always opens its list, whatever came
// before (in and out, another person's badge and back, at any speed); the list goes within a moment of the mouse
// leaving the badge and the list, wherever it goes, the same person's portrait or name included, and stays gone while
// the mouse rests there. A tap or the keyboard keeps a list until a tap elsewhere, Escape or its ✕, mouse or not.
// Real mouse moves through the browser, at 914 × 992 and 1440 × 900. Invented people only (the demo family).
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const { persons } = await api('graph')
// Markers for several people, a different number each: badges side by side on the chart, as on a real tree.
const KINDS = ['breadwinner', 'many-children', 'profession-dynasty', 'peacemaker', 'ww2-participant', 'family-historian', 'kinkeeper', 'refugee', 'caregiver']
const withMarks = persons.filter((p) => !p.hidden).slice(0, 12)
for (const [i, p] of withMarks.entries()) {
  const mine = KINDS.slice(i % 4, (i % 4) + 3 + (i % 5)).map((kind, j) => ({ id: `mh-${i}-${j}`, kind }))
  await api(`persons/${p.id}`, { markers: [...(p.markers ?? []), ...mine] }, 'PATCH')
}

// A small seeded generator: the same sequences every run, so a failure can be run again.
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 }
const live = (page) => page.locator('.geno-list:not(.is-closing)')
// Once the loader has gone and the chart has grown out of it (components/chart-reveal.ts): the badges are where they stay.
const chart = async (page) => { await page.goto(O + '/'); await page.locator('.pcard').first().waitFor({ timeout: 60000 }); await page.waitForFunction(() => !document.querySelector('.fb-loader-screen'), null, { timeout: 30000 }); await sleep(600) }
/** Badges in the window, with their person. */
const pills = (page) => page.evaluate(() => [...document.querySelectorAll('.pcard .geno-mark')].map((el) => {
  const r = el.getBoundingClientRect()
  return { id: el.closest('.pcard').dataset.person, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, hit: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.geno-mark') === el }
}).filter((b) => b.hit && b.x > 20 && b.y > 90 && b.x < innerWidth - 20 && b.y < innerHeight - 20 && b.w > 0))
/** A point on the person's portrait, as close to the open list as it can be without being on it: the hardest place to go to. */
const portraitOf = (page, id) => page.evaluate((id) => {
  const a = document.querySelector(`[data-person="${id}"] .ava`).getBoundingClientRect()
  const l = document.querySelector('.geno-list:not(.is-closing)')?.getBoundingClientRect()
  let best = { x: a.left + a.width * 0.3, y: a.top + a.height * 0.6 }, bestD = Infinity
  if (l) for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const x = a.left + a.width * i / 12, y = a.top + a.height * j / 12
    const dx = Math.max(l.left - x, 0, x - l.right), dy = Math.max(l.top - y, 0, y - l.bottom), d = Math.hypot(dx, dy)
    if (d >= 6 && d < bestD && document.elementFromPoint(x, y)?.closest('.ava')) { bestD = d; best = { x, y } }
  }
  return best
}, id)
const nameOf = (page, id) => page.evaluate((id) => { const r = document.querySelector(`[data-person="${id}"] .cap .nm`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }, id)
const AWAY = { x: 6, y: 520 }
/** Longer than a closed list keeps its badge quiet (lib/marker-hover.ts, BLOCK_MS). */
const BLOCK = 700
const goto = async (page, at, steps = 6) => { await page.mouse.move(at.x, at.y, { steps }) }
/** The list is not open (a closing one, shrinking back, is not open) and, after it, none is left in the page. */
const closedWithin = async (page, ms) => {
  const end = Date.now() + ms
  while (Date.now() < end) { if ((await live(page).count()) === 0) return true; await sleep(15) }
  return (await live(page).count()) === 0
}
/** The list opens 450 ms after the pointer comes to rest on a badge: wait for the list itself, with a margin. */
const WAIT = 1500
const openWithin = async (page, id, ms) => {
  const end = Date.now() + ms
  while (Date.now() < end) { if ((await live(page).count()) === 1 && (await live(page).getAttribute('data-person')) === id) return true; await sleep(15) }
  return false
}

const br = await browser()
for (const size of [{ width: 914, height: 992 }, { width: 1440, height: 900 }]) {
  const tag = `${size.width}`
  const { page, ctx, errors } = await open(br, size)
  await chart(page)
  // The tour and any panel out of the way.
  await page.keyboard.press('Escape')
  const all = await pills(page)
  ok(`${tag}: the chart shows badges of several people`, all.length >= 3, `${all.length}`)
  const [A, B] = all

  // (a) The list opens on the badge, and goes when the mouse moves onto the person's portrait or name.
  for (const label of ['portrait', 'name']) {
    await goto(page, AWAY)
    await sleep(300)
    await goto(page, A, 10)
    ok(`${tag}: resting on the badge opens its list (${label} case)`, await openWithin(page, A.id, WAIT))
    await sleep(300)
    const where = label === 'portrait' ? await portraitOf(page, A.id) : await nameOf(page, A.id)
    await goto(page, where, 8)
    ok(`${tag}: the mouse moved onto the person's ${label}, the list is gone within 250 ms`, await closedWithin(page, 250))
    await sleep(900)
    ok(`${tag}: and stays gone while the mouse rests on the ${label}`, (await live(page).count()) === 0)
  }
  // Moving onto the portrait through the list's own box too: the list was open, the mouse crosses it, then settles beside it.
  await goto(page, AWAY)
  await goto(page, A, 10)
  await openWithin(page, A.id, WAIT)
  const lb = await live(page).boundingBox()
  await goto(page, { x: lb.x + lb.width / 2, y: lb.y + lb.height / 2 }, 6)
  await sleep(200)
  ok(`${tag}: moving inside the list keeps it`, (await live(page).count()) === 1)
  await shot(page, `marker-hover-open-${tag}`)
  await goto(page, await portraitOf(page, A.id), 10)
  ok(`${tag}: from inside the list onto the portrait, it goes`, await closedWithin(page, 300))

  // (b) In and out of badges at every speed, with pauses; whatever rests on a badge past the 450 ms pause opens its list.
  const next = rng(914 + size.width)
  let failedOpens = 0, stuck = 0, tried = 0
  for (let run = 0; run < 24; run++) {
    const pl = await pills(page)
    const steps = 2 + Math.floor(next() * 3) + (run % 4)
    await goto(page, AWAY, 3)
    await sleep(120 + next() * 200)
    for (let k = 0; k < steps; k++) {
      const target = pl[Math.floor(next() * pl.length)]
      const fast = next() < 0.4
      const jitter = { x: target.x + (next() - 0.5) * target.w * 0.5, y: target.y + (next() - 0.5) * target.h * 0.4 }
      await goto(page, jitter, fast ? 3 : 14)
      const rest = next()
      if (rest < 0.35) { await sleep(20 + next() * 50); continue } // a pass over it: no need to open
      // An open list may lie over this badge (a neighbour's): the mouse is then on that list, which stays; no test of it.
      if (!(await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.geno-mark'), jitter))) continue
      tried++
      if (!(await openWithin(page, target.id, rest < 0.6 ? WAIT : WAIT + 300))) { failedOpens++; console.log(`  no list: run ${run}, step ${k}, badge ${target.id}`) }
      await sleep(next() * 120)
      // Out: onto the card's own portrait, the empty chart, or straight onto another badge.
      const out = next()
      if (out < 0.4) await goto(page, await portraitOf(page, target.id), fast ? 2 : 9)
      else if (out < 0.7) await goto(page, AWAY, fast ? 2 : 9)
    }
    // Rest on a portrait (one that no open list lies over: a mouse on a list keeps it, rightly).
    const want = await portraitOf(page, pl[0].id)
    const rest = (await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.ava'), want)) ? want : AWAY
    await goto(page, rest, 5)
    await sleep(350)
    // The way there may have crossed a badge and opened its list right where the mouse now rests: on its list, it stays, rightly.
    const onList = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.geno-list'), rest)
    if (!onList && (await live(page).count()) !== 0) { stuck++; console.log(`  stuck list: run ${run}`) }
  }
  ok(`${tag}: ${tried} rests on a badge in 24 random in-and-out runs: every one opened its list`, tried > 20 && failedOpens === 0, `${failedOpens} failed of ${tried}`)
  ok(`${tag}: after each run the list is gone while the mouse rests on a portrait`, stuck === 0, `${stuck} stuck`)


  // (b2) Intent: a mouse sweeping across the chart over many badges opens no list; resting on one opens it after the pause.
  {
    const row = (await pills(page)).sort((p, q) => p.x - q.x).slice(0, 10)
    await goto(page, AWAY, 3)
    await sleep(400)
    let seen = 0
    // At about 1 px/ms (a normal hand), through the centre of every badge of up to ten cards, one after the other.
    let at = AWAY
    for (const target of [...row, AWAY]) {
      const dist = Math.hypot(target.x - at.x, target.y - at.y)
      const n = Math.max(1, Math.ceil(dist / 16))
      for (let i = 1; i <= n; i++) {
        await page.mouse.move(at.x + (target.x - at.x) * i / n, at.y + (target.y - at.y) * i / n)
        await sleep(16)
        seen += await live(page).count()
      }
      at = target
    }
    await sleep(WAIT / 2)
    seen += await live(page).count()
    ok(`${tag}: a sweep at normal speed across ${row.length} cards with badges opens no list`, row.length >= 3 && seen === 0, `${row.length} badges, ${seen} sightings`)
    // Resting: not at once, but after the pause.
    await goto(page, AWAY, 3); await sleep(300)
    await goto(page, A, 8)
    await sleep(200)
    ok(`${tag}: 200 ms after reaching a badge nothing is open yet`, (await live(page).count()) === 0)
    await sleep(400)
    ok(`${tag}: resting 600 ms on the badge opens its list`, await openWithin(page, A.id, 400))
    await goto(page, AWAY, 4); await closedWithin(page, 400)
  }

  // The same badge again and again, with the pointer leaving fast.
  await goto(page, AWAY)
  let again = 0
  for (let i = 0; i < 6; i++) {
    await goto(page, A, 4)
    if (await openWithin(page, A.id, WAIT)) again++
    await goto(page, AWAY, 2)
    await closedWithin(page, 400)
  }
  ok(`${tag}: the same badge, six times in a row, opens every time`, again === 6, `${again}/6`)

  // Onto another person's badge: switches to that person's list.
  if (B) {
    await goto(page, AWAY)
    await goto(page, A, 8)
    await openWithin(page, A.id, WAIT)
    await goto(page, AWAY, 5); await sleep(40)
    await goto(page, B, 8)
    ok(`${tag}: from one badge to another person's, the other list opens`, await openWithin(page, B.id, WAIT))
    await goto(page, A, 8)
    ok(`${tag}: and back`, await openWithin(page, A.id, WAIT))
  }

  // A mouse click must not pin the first person's list over the second badge.
  await goto(page, AWAY)
  await sleep(300)
  await page.mouse.click(A.x, A.y)
  ok(`${tag}: clicking a badge opens its own list`, await openWithin(page, A.id, WAIT))
  await sleep(300)
  const other = (await pills(page)).find(b => b.id !== A.id)
  ok(`${tag}: another badge is within reach`, !!other)
  if (other) {
    await goto(page, other, 6)
    const switched = await openWithin(page, other.id, WAIT)
    ok(`${tag}: moving to another badge replaces the clicked list`, switched && await live(page).count() === 1)
    await shot(page, `marker-after-click-${tag}`)
  }
  await goto(page, AWAY)
  ok(`${tag}: leaving the two surfaces closes the list even after a click`, await closedWithin(page, 500))
  await page.keyboard.press('Escape')
  await page.mouse.click(A.x, A.y)
  await sleep(300)
  await goto(page, await portraitOf(page, A.id), 8)
  ok(`${tag}: leaving a clicked badge for its portrait closes the list`, await closedWithin(page, 500))
  await page.keyboard.press('Escape')
  await goto(page, A, 6)
  await goto(page, AWAY, 6)
  await page.mouse.click(A.x, A.y)
  await sleep(300)
  await page.locator('.geno-list-close').click()
  ok(`${tag}: the ✕ closes it`, await closedWithin(page, 500))
  await goto(page, AWAY, 4)
  await page.mouse.click(A.x, A.y)
  await sleep(300)
  await page.mouse.click(AWAY.x + 4, AWAY.y)
  ok(`${tag}: a click elsewhere closes it`, await closedWithin(page, 500))
  // The keyboard.
  await goto(page, AWAY, 2)
  await page.keyboard.press('Shift')
  await page.locator(`[data-person="${A.id}"] .geno-mark`).focus()
  await sleep(300)
  ok(`${tag}: focusing a badge from the keyboard opens its list`, (await live(page).count()) === 1)
  await goto(page, B ?? A, 6); await goto(page, AWAY, 6)
  await sleep(500)
  ok(`${tag}: and the mouse passing by does not close it`, (await live(page).count()) === 1)
  await page.keyboard.press('Escape')
  ok(`${tag}: Escape closes it`, await closedWithin(page, 500))
  // (c) The mouse rests on a badge, and before its list is due a line is chosen from the keyboard: the line's bar stays.
  // The waiting list used to open after all and put the bar away at once (seen after closing the assistant, when the
  // chart slides a badge under the pointer).
  {
    let kept = 0, tried = 0
    for (let i = 0; i < 10; i++) {
      await goto(page, AWAY, 3)
      await sleep(BLOCK)
      const badge = (await pills(page))[0]
      const n = await page.evaluate(({ x, y }) => [...document.querySelectorAll('.line-hit[role=button]')].findIndex((el) => { const r = el.getBoundingClientRect(); return Math.hypot(r.x + r.width / 2 - x, r.y + r.height / 2 - y) > 300 && r.x > 0 && r.x < innerWidth && r.y > 0 && r.y < innerHeight }), badge)
      await goto(page, badge, 1)
      await sleep(100)
      await page.locator('.line-hit[role=button]').nth(n).focus()
      await page.keyboard.press('Enter')
      await sleep(900)
      tried += n >= 0 ? 1 : 0
      const now = await page.evaluate(() => ({ bar: !!document.activeElement?.closest('.linkbar'), list: !!document.querySelector('.geno-list:not(.is-closing)') }))
      if (now.bar && !now.list) kept++
      await page.keyboard.press('Escape')
      await sleep(200)
    }
    ok(`${tag}: ten lines chosen from the keyboard while the mouse waits on a badge: each keeps its bar, no list opens over it`, tried === 10 && kept === 10, `${kept} of ${tried}`)
    await goto(page, AWAY, 3)
    await sleep(BLOCK)
  }

  ok(`${tag}: no errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// A phone's finger never takes the hover way: a tap opens a pinned list, and it stays.
{
  const { page, ctx } = await open(br, { width: 390, height: 844 })
  await chart(page)
  const pl = await pills(page)
  if (pl.length) {
    await page.touchscreen.tap(pl[0].x, pl[0].y)
    await sleep(500)
    ok('phone: a tap opens a pinned list', (await page.locator('.geno-list').count()) === 1 && (await page.locator('.geno-list').getAttribute('data-mode')) === 'pinned')
    await sleep(1200)
    ok('phone: and it stays', (await live(page).count()) === 1)
  } else ok('phone: a badge is on the chart', false)
  await ctx.close()
}
await br.close()
finish()
