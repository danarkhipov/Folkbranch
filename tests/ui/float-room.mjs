// Every floating thing stands whole on the screen, by the room there is: flipped or moved in at an edge, no taller than
// the room (it scrolls inside), and none of them gives the page a scroll. On a tablet whose browser's own bar covers part
// of the height the page is laid out in, both ways up: the card of two people, the menus and popovers of the card, the
// pages and the chart, a badge's marker list and the bar of a line.
import { openSettledChart, browser, finish, ok, O, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'
import { api } from './geo.mjs'

const graph = await api('graph')
const person = graph.persons.find((p) => p.givenName === 'Basil')
// Markers on many, so a badge stands near each edge.
for (const [i, p] of graph.persons.slice(0, 40).entries()) await api(`persons/${p.id}`, { markers: [...(p.markers ?? []), { id: `fr-${i}`, kind: 'peacemaker' }, { id: `fr2-${i}`, kind: 'kinkeeper', note: 'Kept every letter and wrote to everyone at the new year' }] }, 'PATCH')
const br = await browser()
const BAR = 88
const covered = `(() => {
  const seen = () => document.documentElement.clientHeight - ${BAR}
  Object.defineProperty(window.visualViewport, 'height', { get: seen, configurable: true })
  Object.defineProperty(window, 'innerHeight', { get: seen, configurable: true })
})()`

/** Each floating thing on the screen: whether it is all there, and whether what does not fit can be reached by scrolling. */
const room = (page) => page.evaluate((bar) => {
  const w = document.documentElement.clientWidth, h = document.documentElement.clientHeight - bar
  const things = [...document.querySelectorAll('.geno-list:not(.is-closing), [data-slot=popover-content][data-state=open], [data-kit=menu][data-state=open], .tie-bar, .linkbar, [data-link-panel]')]
  return {
    n: things.length,
    out: things.flatMap((el) => { const r = el.getBoundingClientRect(); return r.left < -1 || r.top < -1 || r.right > w + 1 || r.bottom > h + 1 ? [`${el.className.slice(0, 30)} ${Math.round(r.left)},${Math.round(r.top)}–${Math.round(r.right)},${Math.round(r.bottom)} of ${w}x${h}`] : [] }),
    // Cut off: taller inside than outside, with nothing in it that scrolls.
    cut: things.flatMap((el) => (el.scrollHeight > el.clientHeight + 2 && ![el, ...el.querySelectorAll('*')].some((c) => /auto|scroll/.test(getComputedStyle(c).overflowY)) ? [el.className.slice(0, 40)] : [])),
    page: Math.round(document.body.getBoundingClientRect().height) - h,
    scrolled: window.scrollY + document.body.scrollTop + document.documentElement.scrollTop,
  }
}, BAR)

for (const [w, h] of [[820, 1180], [1180, 820]]) {
  const ctx = await br.newContext({ viewport: { width: w, height: h }, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(O, process.env.FG_COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  await ctx.addInitScript(covered)
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  const go = (query = '') => openSettledChart(page, `/?${query}`)
  const check = async (name) => {
    await sleep(500)
    const got = await room(page)
    ok(`${w}x${h} ${name}: on the screen whole, the page not scrolling`, got.n > 0 && !got.out.length && !got.cut.length && got.page === 0 && got.scrolled === 0, JSON.stringify(got))
    await shot(page, `float-room-${w}x${h}-${name.replace(/\W+/g, '-')}`)
  }
  /** The points of the elements that can be pressed, the lowest and the furthest right of them. */
  const edges = (selector) => page.evaluate(([selector, bar]) => {
    const h = document.documentElement.clientHeight - bar
    const all = [...document.querySelectorAll(selector)].flatMap((el) => {
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
      return y < h && r.width && el.contains(document.elementFromPoint(x, y)) ? [{ x, y }] : []
    })
    return { low: all.toSorted((a, b) => b.y - a.y)[0], right: all.toSorted((a, b) => b.x - a.x)[0], high: all.toSorted((a, b) => a.y - b.y)[0] }
  }, [selector, BAR])

  await go()
  const people = await edges('.pcard .ava')
  const target = people.low.x === people.right.x && people.low.y === people.right.y ? people.high : people.right
  await page.mouse.move(people.low.x, people.low.y); await page.mouse.down(); await page.mouse.move(target.x, target.y, { steps: 12 }); await page.mouse.up()
  await page.locator('[data-link-panel]').waitFor({ timeout: 30000 })
  await check('the card of two people')
  await page.locator('[data-link-panel] button[aria-expanded=false]').filter({ hasText: 'Details' }).click().catch(() => {})
  await page.locator('[data-link-panel] .link-panel-body').evaluate((el) => { el.scrollTop = el.scrollHeight })
  await check('the card of two people, unfolded and scrolled')
  await page.keyboard.press('Escape'); await sleep(300)

  for (const [at, mark] of Object.entries(await edges('.geno-mark'))) {
    await page.mouse.click(mark.x, mark.y)
    await check(`a marker list, the ${at} badge`)
    await page.keyboard.press('Escape'); await sleep(700)
  }

  await page.locator('.view-tools').getByRole('button', { name: 'Chart layers', exact: true }).click()
  await check('the chart layers')
  await page.keyboard.press('Escape'); await sleep(300)
  await page.locator('.bottom-row').getByRole('button', { name: 'Who to show', exact: true }).click()
  await check('who to show')
  await page.locator('[data-slot=popover-content] button[data-kit=picker]').first().click()
  await check('who to show, choosing a person')
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await sleep(300)

  // The bar of a family line, at the top of the screen and at the foot.
  const lines = await page.evaluate((bar) => {
    const h = document.documentElement.clientHeight - bar, found = []
    for (const path of document.querySelectorAll('.line-hit:not(.tie-hit)')) {
      for (const k of [0.5, 0.25, 0.75, 0.05, 0.95]) {
        const at = path.getPointAtLength(path.getTotalLength() * k).matrixTransform(path.getScreenCTM())
        if (at.x > 8 && at.x < innerWidth - 8 && at.y > 8 && at.y < h - 8 && document.elementFromPoint(at.x, at.y) === path) found.push({ x: at.x, y: at.y })
      }
    }
    return [found.toSorted((a, b) => a.y - b.y)[0], found.toSorted((a, b) => b.x - a.x)[0]]
  }, BAR)
  for (const [i, at] of lines.entries()) {
    await page.mouse.click(at.x, at.y)
    await check(`the bar of a family line ${i ? 'at the right' : 'at the top'}`)
    await page.keyboard.press('Escape'); await sleep(300)
  }

  await go(`p=${person.id}`)
  await page.locator('aside.panel').waitFor({ timeout: 30000 })
  await sleep(800)
  await page.locator('aside.panel').getByRole('button', { name: 'Person actions', exact: true }).first().click()
  await check("the card's menu")
  await page.keyboard.press('Escape'); await sleep(300)
  await page.locator('aside.panel [data-page-menu]').filter({ visible: true }).first().click()
  await check("a page's menu")
  await page.keyboard.press('Escape'); await sleep(300)
  ok(`${w}x${h}: no script errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
