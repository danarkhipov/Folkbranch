// One floating thing at a time (lib/floats.ts): a marker list, a popover, a menu, the bar of a line, the card of two
// people. One press on another opens that one and closes the first; a press anywhere else, Escape, a drag of the chart,
// a side panel, a person's card or a window closes it. Under a finger (a tablet) and with a mouse.
import { browser, finish, ok, O, openSettledChart, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'
import { api } from './geo.mjs'

const graph = await api('graph')
const marked = graph.persons.filter((p) => ['Basil', 'Agatha', 'Gleb', 'Gregory'].includes(p.givenName)).slice(0, 4)
for (const [i, p] of marked.entries()) await api(`persons/${p.id}`, { markers: [...(p.markers ?? []), { id: `of-${i}`, kind: ['patriarch', 'peacemaker', 'kinkeeper', 'caregiver'][i] }] }, 'PATCH')
// A few relationship lines, between cards that stand in a row, so one of them can be pressed.
const row = graph.persons.filter((p) => ['Basil', 'Agatha', 'Gleb', 'Gregory', 'Lucy', 'Stephen', 'Grace', 'Lydia', 'Vera', 'Sophia'].includes(p.givenName))
for (let i = 0; i + 1 < row.length; i++) await api('ties', { aId: row[i].id, bId: row[i + 1].id, kind: 'close' }).catch(() => {})
const br = await browser()

/** Everything that floats and is open, by name. */
const floats = (page) => page.evaluate(() => [
  ...[...document.querySelectorAll('.geno-list:not(.is-closing)')].map((el) => `marks:${el.dataset.person}`),
  ...[...document.querySelectorAll('[data-slot=popover-content][data-state=open]')].map(() => 'popover'),
  ...[...document.querySelectorAll('[data-kit=menu][data-state=open]')].map(() => 'menu'),
  ...[...document.querySelectorAll('.tie-bar, .linkbar')].map(() => 'linebar'),
  ...[...document.querySelectorAll('[data-link-panel]')].map(() => 'linkpanel'),
])
/** The marker list is really on the screen: drawn, not held invisible by the closing of the one before it. */
const listSeen = (page) => page.evaluate(() => {
  const el = document.querySelector('.geno-list:not(.is-closing)')
  if (!el) return false
  const r = el.getBoundingClientRect()
  return getComputedStyle(el).opacity === '1' && !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.geno-list')
})
/** The badges that can be pressed now: on the screen and not under anything. */
const badges = (page) => page.evaluate(() => [...document.querySelectorAll('.geno-mark')].flatMap((el) => {
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
  return document.elementFromPoint(x, y)?.closest('.geno-mark') === el ? [{ id: el.closest('.pcard').dataset.person, x, y }] : []
}))
/** A badge that the open list does not cover, other than `not`. */
const another = async (page, not) => {
  const list = await page.evaluate(() => document.querySelector('.geno-list')?.getBoundingClientRect().toJSON() ?? null)
  return (await badges(page)).find((b) => !not.includes(b.id) && (!list || b.x < list.x - 4 || b.x > list.x + list.width + 4 || b.y < list.y - 4 || b.y > list.y + list.height + 4))
}
/** A point of the chart with nothing on it, nor near it: a browser moves a finger's tap onto a button close by. */
const bare = (page) => page.evaluate(() => {
  const empty = (x, y) => !!document.elementFromPoint(x, y)?.matches('.canvas, .world, .world > svg')
  const list = document.querySelector('.geno-list')?.getBoundingClientRect()
  for (let y = 150; y < innerHeight - 150; y += 23) for (let x = 120; x < innerWidth - 200; x += 29) {
    if (list && x > list.left - 40 && x < list.right + 40 && y > list.top - 40 && y < list.bottom + 40) continue
    const clear = [0, 8, 16, 24].every((r) => Array.from({ length: 24 }, (_, i) => (i * Math.PI) / 12).every((a) => empty(x + r * Math.cos(a), y + r * Math.sin(a))))
    if (clear) return { x, y }
  }
})

async function open(touch) {
  const ctx = await br.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: touch, isMobile: touch, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(O, process.env.FG_COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  await openSettledChart(page)
  await page.locator('.geno-mark').first().waitFor({ timeout: 60000 })
  const press = touch ? (p) => page.touchscreen.tap(p.x, p.y) : (p) => page.mouse.click(p.x, p.y)
  const center = async (locator) => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
  return { ctx, page, errors, press, pressOn: async (locator) => press(await center(locator)) }
}

/** A drag of the chart: a finger's (through the browser's own touch events) or the mouse's. */
async function drag(page, touch, from, dx, dy) {
  if (!touch) { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + dx, from.y + dy, { steps: 6 }); await page.mouse.up(); return }
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (dx * i) / 6, y: from.y + (dy * i) / 6 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

for (const touch of [true, false]) {
  const tag = touch ? 'finger' : 'mouse'
  const { ctx, page, errors, press, pressOn } = await open(touch)
  const layers = page.locator('.view-tools').getByRole('button', { name: 'Chart layers', exact: true })
  const who = page.locator('.bottom-row').getByRole('button', { name: 'Who to show', exact: true })
  const only = async (name, want) => { await sleep(450); const have = await floats(page); ok(`${tag}: ${name}`, have.join(' ') === want.join(' '), JSON.stringify(have)) }

  const [first] = await badges(page)
  await press(first)
  await only('one press on a badge opens its list', [`marks:${first.id}`])
  let last = first
  for (let i = 0; i < 3; i++) {
    const next = await another(page, [last.id])
    await press(next)
    await only(`one press on another badge moves to its list (${i + 1})`, [`marks:${next.id}`])
    ok(`${tag}: and that list is seen (${i + 1})`, await listSeen(page))
    last = next
  }
  // Quicker than the closing takes.
  const a = await another(page, [last.id])
  await press(a); await sleep(60)
  const b = await another(page, [last.id, a.id])
  await press(b)
  await only('two badges in quick succession leave the second open', [`marks:${b.id}`])
  ok(`${tag}: and seen`, await listSeen(page))
  await shot(page, `one-float-${tag}-marks`)

  await press(await bare(page))
  await only('a press on the bare chart closes it', [])
  await press((await badges(page))[0]); await sleep(400)
  await page.keyboard.press('Escape')
  await only('Escape closes it', [])

  await press((await badges(page))[0]); await sleep(400)
  await pressOn(layers)
  await only('one press on Chart layers closes the list and opens the layers', ['popover'])
  await pressOn(who)
  await only('one press on Who to show swaps one popover for the other', ['popover'])
  ok(`${tag}: and it is the one asked for`, (await who.getAttribute('aria-expanded')) === 'true' && (await layers.getAttribute('aria-expanded')) === 'false')
  const badge = await another(page, [])
  await press(badge)
  await only('one press on a badge closes the popover and opens the list', [`marks:${badge.id}`])
  await pressOn(who)
  await only('and back', ['popover'])
  await press(await bare(page))
  await only('a press on the bare chart closes a popover', [])

  await press((await badges(page))[0]); await sleep(400)
  await drag(page, touch, await bare(page), 90, 60)
  await only('a drag of the chart closes it', [])

  await press((await badges(page))[0]); await sleep(400)
  await pressOn(page.locator('nav.main-bar').getByRole('button', { name: 'History', exact: true }))
  await only('opening a side panel closes it', [])
  ok(`${tag}: and the panel is open`, await page.locator('.side-sheet:not([hidden])').count() > 0)
  await pressOn(page.locator('nav.main-bar').getByRole('button', { name: 'History', exact: true }))
  await sleep(400)

  await pressOn(who); await sleep(300)
  await pressOn(page.locator('nav.main-bar').getByRole('button', { name: 'Settings', exact: true }))
  await page.locator('.settings-window').waitFor({ timeout: 30000 })
  await only('opening a window closes it', [])
  await page.keyboard.press('Escape')
  await sleep(500)

  // The bar of a relationship line: a list inside it keeps it, a badge takes its place.
  const tie = await page.evaluate(() => {
    for (const path of document.querySelectorAll('.tie-hit')) {
      for (const k of [0.5, 0.3, 0.7, 0.15, 0.85]) {
        const at = path.getPointAtLength(path.getTotalLength() * k).matrixTransform(path.getScreenCTM())
        if (document.elementFromPoint(at.x, at.y) === path) return { x: at.x, y: at.y }
      }
    }
  })
  if (tie) {
    await press(tie)
    await only('a press on a relationship line opens its bar', ['linebar'])
    await pressOn(page.locator('.tie-bar .tie-kind'))
    await sleep(400)
    ok(`${tag}: the list of kinds opens and the bar stays`, (await page.locator('.tie-kind-list').count()) === 1 && (await page.locator('.tie-bar').count()) === 1)
    await page.keyboard.press('Escape'); await sleep(300)
    const other = await another(page, [])
    await press(other)
    await only('a badge takes the place of the line bar', [`marks:${other.id}`])
  } else ok(`${tag}: a relationship line is on the screen to press`, false)

  // The card of a person, opened over a list.
  await press((await badges(page))[0]); await sleep(400)
  const person = await page.evaluate(() => {
    for (const el of document.querySelectorAll('.pcard .card-main')) {
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.bottom - 12
      if (document.elementFromPoint(x, y)?.closest('.card-main') === el) return { x, y }
    }
  })
  await press(person)
  await page.locator('aside.panel').waitFor({ timeout: 30000 })
  await only("opening a person's card closes it", [])
  ok(`${tag}: no script errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// Two people dragged onto each other: their card goes by a press elsewhere, as every other floating thing.
{
  const { ctx, page, errors, press } = await open(false)
  const two = await page.evaluate(() => [...document.querySelectorAll('.pcard .ava')].flatMap((el) => {
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
    return r.width && x > 150 && x < innerWidth - 150 && y > 120 && y < innerHeight - 150 && el.contains(document.elementFromPoint(x, y)) ? [{ x, y }] : []
  }).slice(0, 2))
  await page.mouse.move(two[0].x, two[0].y); await page.mouse.down(); await page.mouse.move(two[1].x, two[1].y, { steps: 10 }); await page.mouse.up()
  await page.locator('[data-link-panel]').waitFor({ timeout: 30000 })
  await sleep(400)
  ok('mouse: two people dragged onto each other open their card', (await floats(page)).join() === 'linkpanel')
  await press(await bare(page))
  await sleep(400)
  ok('mouse: a press elsewhere closes the card of two people', (await floats(page)).length === 0, JSON.stringify(await floats(page)))
  ok('mouse: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
