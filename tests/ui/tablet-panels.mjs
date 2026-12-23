// Tablets and small laptops, with panels open together: the card with History, Review, the assistant, search, the legend and
// the map. At every size each control is hit at its own centre (elementFromPoint) and no two lie on each other. The card's
// tab line keeps the chosen tab whole and says when there is more, the map's name never breaks inside a word, and "Print or
// picture" stays within reach.
import { browser, finish, ok, O, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'
import { api, collisions } from './geo.mjs'

const SIZES = [[820, 1180], [1024, 768], [1180, 820], [1366, 1024], [1280, 720]]
const NAME = { givenName: 'Anastasia-Maria', patronymic: 'Konstantinovna', surname: 'Zadneprovskaya-Konstantinopolskaya' }
const person = (await api('graph')).persons.find((p) => p.givenName === 'Basil')
const kinds = ['patriarch', 'breadwinner', 'family-historian', 'kinkeeper', 'peacemaker', 'caregiver', 'orphan', 'absent-parent', 'single-parent']
await api(`persons/${person.id}`, { ...NAME, markers: kinds.map((kind, i) => ({ id: `tp-${i}`, kind })) }, 'PATCH')

const br = await browser()
async function open([width, height], query, { touch = true } = {}) {
  const ctx = await br.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(O, process.env.FG_COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  await page.goto(`${O}/?${query}`)
  await page.locator('nav.main-bar').waitFor({ timeout: 60000 })
  await page.locator(query.includes('view=map') ? '.map-bar' : '.pcard').first().waitFor({ timeout: 60000 })
  if (query.includes('p=')) await page.locator('aside.panel').waitFor({ timeout: 30000 })
  await sleep(1200)
  return { page, ctx, errors }
}
// A button another control lies on cannot be pressed: that is a failure to report, not a reason to stop the run.
const press = async (page, name, root = 'nav.main-bar') => {
  await page.locator(root).getByRole('button', { name, exact: true }).click({ timeout: 8000 }).catch((e) => ok(`"${name}" can be pressed`, false, e.message.split('\n').find((l) => l.includes('intercepts'))?.trim() ?? e.message.split('\n')[0]))
  await sleep(700)
}
const steps = {
  History: (page) => press(page, 'History'),
  Review: (page) => press(page, 'Review'),
  Search: (page) => press(page, 'Search people'),
  AI: (page) => press(page, 'AI assistant', '#app-shell'),
  Legend: (page) => press(page, 'Legend', '.view-tools'),
}
// What is open afterwards, so a state that did not come about cannot pass by showing nothing.
const shown = (page) => page.evaluate(() => ({
  card: !!document.querySelector('aside.panel'), sheet: !!document.querySelector('.side-sheet:not([hidden])'),
  legend: !!document.querySelector('.legend-panel[data-open]'), dialog: !!document.querySelector('[role=dialog][data-state=open] [cmdk-input]'),
}))

// [name, address, what is pressed, what must then be open at a tablet or wider (1000 px), and below it]
const card = `p=${person.id}`
const STATES = [
  ['card', card, [], { card: true }],
  ['history', '', ['History'], { sheet: true }],
  ['card-history', card, ['History'], { card: true, sheet: true }, { sheet: true, card: false }],
  ['card-review', card, ['Review'], { card: true, sheet: true }, { sheet: true, card: false }],
  ['card-assistant', card, ['AI'], { card: true }, { card: false }],
  ['card-search', card, ['Search'], { card: true, dialog: true }],
  ['card-legend', card, ['Legend'], { card: true, legend: true }],
  // A side sheet asked for after the legend: where both do not fit beside the card, the legend gives way.
  ['card-legend-history', card, ['Legend', 'History'], { card: true, sheet: true }, { sheet: true }],
  ['history-legend', '', ['History', 'Legend'], { legend: true }],
  ['map-card', `view=map&${card}`, [], { card: true }],
  ['map-card-history', `view=map&${card}`, ['History'], { card: true, sheet: true }, { sheet: true }],
  ['map-history', 'view=map', ['History'], { sheet: true }],
]
for (const size of SIZES) {
  for (const [name, query, pressed, wide, narrow] of STATES) {
    const tag = `${size[0]}x${size[1]} ${name}`
    const { page, ctx, errors } = await open(size, query)
    for (const step of pressed) await steps[step](page)
    await sleep(600)
    const want = size[0] < 1000 && narrow ? narrow : wide
    const have = await shown(page)
    ok(`${tag}: the state is open`, Object.entries(want).every(([k, v]) => have[k] === v), JSON.stringify(have))
    const bad = await collisions(page)
    ok(`${tag}: every control is hit at its centre and none lies on another`, bad.length === 0, bad.slice(0, 4).join(' | '))
    ok(`${tag}: no script errors`, errors.length === 0, errors.join(' | '))
    await shot(page, `tablet-${tag.replace(' ', '-')}`)
    await ctx.close()
  }
  // With the card open the chart's own buttons stand in the bottom row, or behind its one button: print is within reach.
  const tag = `${size[0]}x${size[1]}`
  const { page, ctx } = await open(size, card)
  const fold = page.locator('.bottom-row .view-fold')
  if (await fold.isVisible()) await fold.click()
  const pressed = await page.getByRole('button', { name: 'Print or picture' }).click({ timeout: 8000 }).then(() => true, () => false)
  const dialog = page.locator('[role=dialog]').filter({ hasText: /Print|Picture/ })
  ok(`${tag} card: "Print or picture" is there and opens its window`, pressed && await dialog.first().waitFor({ timeout: 15000 }).then(() => true, () => false))
  await ctx.close()
}

// The card's tabs: the chosen one is whole and clear of the fade, a fade says there is more (with a mouse an arrow too, under a
// finger none), the keyboard walks the line.
const tabState = (page) => page.evaluate(() => {
  const row = document.querySelector('aside.panel .panel-tabs')
  const tab = row.querySelector('[role=tab][data-state=active]')
  const r = row.getBoundingClientRect(), t = tab.getBoundingClientRect()
  const fadeL = row.hasAttribute('data-before') ? 24 : 0, fadeR = row.hasAttribute('data-after') ? 24 : 0
  return { name: tab.textContent, whole: t.left >= r.left + fadeL - 1 && t.right <= r.right - fadeR + 1, overflow: row.scrollWidth > row.clientWidth + 1, arrows: [...document.querySelectorAll('aside.panel .tab-arrow')].map((b) => b.checkVisibility()), before: !!fadeL, after: !!fadeR }
})
for (const [size, touch] of [[[1024, 768], true], [[820, 1180], true], [[1280, 720], false]]) {
  const tag = `${size[0]}x${size[1]} tabs`
  const { page, ctx } = await open(size, card, { touch })
  const s0 = await tabState(page)
  const way = (s) => (touch ? !s.arrows.some(Boolean) : s.arrows[0] === s.before && s.arrows[1] === s.after)
  ok(`${tag}: the line does not fit and says so with a fade, ${touch ? 'and has no arrows' : 'and an arrow on the same side'}`, s0.overflow && s0.after && way(s0), JSON.stringify(s0))
  const names = await page.locator('aside.panel .panel-tabs [role=tab]').allTextContents()
  await page.locator('aside.panel .panel-tabs [role=tab][data-state=active]').focus()
  const cut = []
  await page.keyboard.press('Home'); await sleep(700)
  for (let i = 0; i < names.length; i++) {
    const s = await tabState(page)
    if (!s.whole || s.name !== names[i]) cut.push(`${names[i]}: ${JSON.stringify(s)}`)
    await page.keyboard.press('ArrowRight'); await sleep(700)
  }
  ok(`${tag}: each tab reached with the arrow keys is chosen and wholly in view`, cut.length === 0, cut.join(' | '))
  await page.keyboard.press('End'); await sleep(700)
  const end = await tabState(page)
  ok(`${tag}: at the last tab the way back is offered`, end.whole && end.before && !end.after && way(end), JSON.stringify(end))
  if (!touch) {
    await page.locator('aside.panel .tab-arrow[data-way=before]').click(); await sleep(700)
    ok(`${tag}: the arrow moves the line`, (await tabState(page)).after)
  }
  await shot(page, `tablet-${tag.replace(' ', '-')}`)
  await ctx.close()
}

// The map's follow chip: a long name wraps between words (a hyphen counts), never inside one.
for (const size of [[820, 1180], [1024, 768]]) {
  const tag = `${size[0]}x${size[1]} map name`
  const { page, ctx } = await open(size, `view=map&${card}`)
  const chip = page.locator('.map-chip-who > span:first-child > span:first-child')
  await chip.waitFor({ timeout: 30000 })
  const s = await chip.evaluate((el) => {
    const broken = [], node = el.firstChild
    for (const m of node.textContent.matchAll(/[^\s-]+/g)) {
      const range = new Range()
      range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length)
      if (new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size > 1) broken.push(m[0])
    }
    return { broken, title: el.title, text: el.textContent, width: Math.round(el.getBoundingClientRect().width) }
  })
  ok(`${tag}: no word of the name is broken`, s.broken.length === 0, JSON.stringify(s))
  ok(`${tag}: the whole name is in its tooltip`, s.title === s.text && s.title.includes(NAME.surname), s.title)
  await shot(page, `tablet-${tag.replaceAll(' ', '-')}`)
  await ctx.close()
}
await br.close()
finish()
