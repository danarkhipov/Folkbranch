// A file of the app that does not arrive (a bad line, or none) is that window's trouble only: the tree stays, the window says
// so and offers a retry, nothing calls it an update and nothing reloads by itself. The page is in Russian or English.
import { browser, finish, ok, open, O, sleep, shot } from './lib.mjs'

const br = await browser()
const CODE = '**/_next/static/**/*.js*'

/** A signed-in page with the tree drawn, its background preparation blocked off (no service worker), and a mark a reload would lose. */
async function fresh() {
  const s = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  await s.ctx.route('**/sw.js', (r) => r.abort())
  // Data Saver: the windows' files are not fetched ahead either (components/warm-windows.ts), so each is missing when pressed.
  await s.ctx.addInitScript(() => Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true, addEventListener() {}, removeEventListener() {} } }))
  await s.page.goto(O)
  await s.page.locator('.pcard').first().waitFor({ timeout: 30000 })
  await sleep(1500)
  await s.page.evaluate(() => { window.__mark = 1 })
  return s
}
const state = (page) => page.evaluate(() => ({
  cards: document.querySelectorAll('.pcard').length,
  failed: !!document.querySelector('[data-lazy-failed]'),
  wholePage: /The archive is updating or unreachable/.test(document.body.innerText),
  updated: /Folkbranch was updated/.test(document.body.innerText),
  kept: window.__mark === 1,
}))
const press = (page, name) => page.locator(`button[aria-label="${name}"]:visible`).first().click()

// One dropped file: the retry is invisible.
{
  const { page, ctx, errors } = await fresh()
  let dropped = 0
  await page.route(CODE, (r) => (dropped++ ? r.continue() : r.abort('connectionreset')))
  await press(page, 'Settings')
  await page.getByRole('dialog', { name: 'Settings' }).locator('nav button:visible').first().waitFor({ timeout: 15000 })
  const s = await state(page)
  ok('one dropped file: Settings opens anyway', dropped > 0 && !s.failed && !s.updated && s.kept, JSON.stringify(s))
  ok('one dropped file: no page errors', !errors.length, errors.join(' | '))
  await ctx.close()
}

// Every attempt fails: the window says so; the tree, and the page, stay; retry brings it once the files come.
for (const [window_, button, dialog] of [['Settings', 'Settings', 'Settings'], ['History', 'History', null], ['the card', null, null]]) {
  const { page, ctx } = await fresh()
  let cut = true
  await page.route(CODE, (r) => (cut ? r.abort('connectionreset') : r.continue()))
  if (button) await press(page, button)
  // A card that nothing lies over: the bottom bars cover the lowest ones.
  else await page.evaluate(() => [...document.querySelectorAll('.pcard .card-main')].find((c) => { const r = c.getBoundingClientRect(); return c.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }).click())
  await page.locator('[data-lazy-failed]').waitFor({ timeout: 15000 })
  await sleep(6500)
  let s = await state(page)
  ok(`${window_}: its own retry, the tree stays`, s.failed && s.cards > 0 && !s.wholePage && !s.updated && s.kept, JSON.stringify(s))
  await shot(page, `lost-files-${window_.replace(' ', '-')}`)
  cut = false
  await page.locator('[data-lazy-failed] button', { hasText: 'Try again' }).click()
  await page.locator('[data-lazy-failed]').waitFor({ state: 'detached', timeout: 15000 })
  if (dialog) await page.getByRole('dialog', { name: dialog }).locator('nav button:visible').first().waitFor()
  s = await state(page)
  ok(`${window_}: retry opens it, without a reload`, !s.failed && s.kept, JSON.stringify(s))
  await ctx.close()
}

// Offline: the same, and the connection coming back brings the window without a press.
{
  const { page, ctx } = await fresh()
  await ctx.setOffline(true)
  await press(page, 'Settings')
  await page.locator('[data-lazy-failed]').waitFor({ timeout: 15000 })
  await sleep(7000)
  let s = await state(page)
  ok('offline: Settings says it did not load; no reload, no "updated"', s.failed && s.cards > 0 && !s.wholePage && !s.updated && s.kept, JSON.stringify(s))
  await shot(page, 'lost-files-offline')
  await ctx.setOffline(false)
  await page.getByRole('dialog', { name: 'Settings' }).locator('nav button:visible').first().waitFor({ timeout: 15000 })
  s = await state(page)
  ok('back online: Settings opens by itself', !s.failed && s.kept, JSON.stringify(s))
  await ctx.close()
}

// The language is drawn by the server: without it the choice says so and the app stays.
{
  const { page, ctx } = await fresh()
  await press(page, 'Settings')
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await dialog.waitFor({ timeout: 15000 })
  await dialog.locator('nav button', { hasText: 'My account' }).click()
  await dialog.getByRole('combobox', { name: 'Interface language' }).waitFor({ timeout: 15000 })
  await ctx.setOffline(true)
  await dialog.getByRole('combobox', { name: 'Interface language' }).click()
  await page.getByRole('option', { name: 'Русский', exact: true }).click()
  await sleep(2500)
  const s = await state(page)
  ok('offline language choice: the app stays, and says why', s.kept && s.cards > 0 && !s.wholePage && (await page.getByText('That did not work', { exact: false }).count()) > 0, JSON.stringify(s))
  await ctx.close()
}

// A really updated server: another build answers, and then the page says so.
{
  const { page, ctx } = await fresh()
  await page.route(CODE, (r) => r.fulfill({ status: 404, body: '' }))
  await page.route('**/api/version', (r) => r.fulfill({ json: { build: '99.0.0-new', protocol: 2, minClientProtocol: 1, maxClientProtocol: 2 } }))
  await press(page, 'Settings')
  await page.getByText('Folkbranch was updated', { exact: false }).waitFor({ timeout: 15000 })
  ok('another build on the server: the page offers a reload', true)
  await ctx.close()
}

await br.close()
finish()
