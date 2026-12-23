// What keeps clear of the person's card must follow it: a card whose file comes late (an empty one stands in first), the
// next person's card (a new element), and the no-connection notice beside an open card. On a tablet the bar and the view's
// corner once stayed under the card, and the notice lay on the corner.
import { browser, finish, ok, O, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'
import { api, collisions } from './geo.mjs'

const persons = (await api('graph')).persons
const person = persons.find((p) => p.givenName === 'Basil')
const br = await browser()

async function open([width, height]) {
  const ctx = await br.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, locale: 'en-GB', serviceWorkers: 'block' })
  await ctx.addCookies(cookiesFor(O, process.env.FG_COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  return { page, ctx, errors }
}
const card = async (page) => {
  await page.goto(`${O}/?p=${person.id}`)
  await page.locator('aside.panel .panel-tabs').waitFor({ timeout: 60000 })
  await sleep(1200)
}
const clear = async (page, tag) => {
  const bad = await collisions(page)
  ok(`${tag}: the bar and the view's corner stand clear of the card`, bad.length === 0, bad.slice(0, 4).join(' | '))
}

for (const size of [[820, 1180], [1024, 768]]) {
  const tag = `${size[0]}x${size[1]}`

  // The card's own file arrives well after the page: what stands in for it meanwhile is another element.
  {
    const { page, ctx, errors } = await open(size)
    let late = 0
    await page.route(/\/_next\/static\/.*\.js/, async (route) => {
      const response = await route.fetch(), body = await response.text()
      if (body.includes('panel-tabs')) { late++; await sleep(2000) }
      await route.fulfill({ response, body })
    })
    await card(page)
    ok(`${tag} late card: its file was held back`, late > 0)
    await clear(page, `${tag} late card`)
    ok(`${tag} late card: no script errors`, errors.length === 0, errors.join(' | '))
    await shot(page, `follow-late-${tag}`)
    await ctx.close()
  }

  // Another person chosen on the chart while a card is open: React draws a new card.
  {
    const { page, ctx, errors } = await open(size)
    await card(page)
    const point = await page.evaluate((open) => {
      for (const c of document.querySelectorAll(`.pcard:not([data-person="${open}"]) .card-main`)) {
        const r = c.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + Math.min(30, r.height / 2)
        if (r.width && x > 20 && x < innerWidth && y > 90 && y < innerHeight - 140 && c.contains(document.elementFromPoint(x, y))) return { x, y, id: c.closest('.pcard').dataset.person }
      }
      return null
    }, person.id)
    ok(`${tag} next card: another person is in view`, !!point)
    if (point) {
      const before = await page.locator('aside.panel').elementHandle()
      await page.touchscreen.tap(point.x, point.y)
      await sleep(1500)
      ok(`${tag} next card: a new card was drawn`, !(await before.evaluate((e) => e.isConnected)))
      await clear(page, `${tag} next card`)
    }
    ok(`${tag} next card: no script errors`, errors.length === 0, errors.join(' | '))
    await shot(page, `follow-next-${tag}`)
    await ctx.close()
  }

  // The connection goes with a card open, then with History beside it.
  for (const history of [false, true]) {
    const name = `${tag} no connection${history ? ' with History' : ''}`
    const { page, ctx } = await open(size)
    // The live line is never opened, so cutting the network is all the app is told by.
    await page.route(/\/api\/events/, (route) => route.abort())
    await card(page)
    if (history) { await page.locator('nav.main-bar').getByRole('button', { name: 'History', exact: true }).click(); await sleep(900) }
    await ctx.setOffline(true)
    await page.evaluate(() => dispatchEvent(new Event('offline')))
    const notice = page.locator('[data-toast]').first()
    const shown = await notice.waitFor({ timeout: 25000 }).then(() => true, () => false)
    ok(`${name}: the notice is shown`, shown)
    if (shown) {
      await sleep(900)
      const under = await page.evaluate(() => {
        const t = document.querySelector('[data-toast]').getBoundingClientRect()
        return [...document.querySelectorAll('.view-tools button, .view-bar button, .main-bar button')].filter((b) => {
          const r = b.getBoundingClientRect()
          return r.width && Math.min(r.right, t.right) - Math.max(r.left, t.left) > 2 && Math.min(r.bottom, t.bottom) - Math.max(r.top, t.top) > 2
        }).map((b) => b.getAttribute('aria-label') || b.textContent)
      })
      ok(`${name}: the notice lies on no button of the bars or the corner`, under.length === 0, under.join(', '))
      const box = await notice.boundingBox()
      ok(`${name}: the notice is wholly on the screen`, box.x >= 0 && box.y >= 0 && box.x + box.width <= size[0] + 1 && box.y + box.height <= size[1] + 1, JSON.stringify(box))
    }
    await shot(page, `follow-offline-${tag}${history ? '-history' : ''}`)
    await ctx.close()
  }
}
await br.close()
finish()
