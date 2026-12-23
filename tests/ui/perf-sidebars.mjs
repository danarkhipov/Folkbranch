// Side panels open fast: on 600 people with a stand's genogram data, a slowed CPU (4×), the person's card shows its frame in the
// next frame or so, nothing blocks the page for long while it opens, and the panels that were slow (History, Settings)
// do not hold the page either. The numbers are generous: they fail on a return of the old lag (a card's first frame took
// 155 ms and a long task of 130 ms before), not on a slow machine's noise. The full report is `node scripts/perf-sidebars.mjs`.
import { browser, finish, ok, O, COOKIE, sleep } from './lib.mjs'
import { openPage, throttle, measure, median, seedStand } from './perf-lib.mjs'
// A task over this holds the page. On a shared CI machine the same page measures a few percent slower, so it gets some room there.
const HOLD = process.env.CI ? 150 : 120

const RUNS = 5
const br = await browser()
const { page, cdp, errors } = await openPage(br, O, COOKIE, { width: 914, height: 992 })
await page.goto(O + '/')
await page.locator('.pcard').first().waitFor({ timeout: 90000 })
await page.locator('.fb-loader-screen').waitFor({ state: 'detached' })
// Seed a card someone can actually click. DOM order can start outside the viewport.
const id = await page.locator('.pcard[data-person]').evaluateAll(cards => cards.map(el => {
  const r = el.getBoundingClientRect()
  return { id: el.dataset.person, distance: Math.hypot(r.x + r.width / 2 - innerWidth / 2, r.y + r.height / 2 - innerHeight / 2) }
}).sort((a, b) => a.distance - b.distance)[0].id)
await seedStand(O, COOKIE, id)
await page.reload()
await page.locator(`.pcard[data-person="${id}"] .card-main`).waitFor({ state: 'attached', timeout: 60000 })
await sleep(2000)
await throttle(cdp, 4)

const card = `.pcard[data-person="${id}"] .card-main`
const many = async (name, once) => {
  const runs = []
  for (let i = 0; i < RUNS; i++) runs.push(await once())
  const first = median(runs.map((r) => r.first)), worst = Math.max(...runs.map((r) => r.longDuring)), settle = median(runs.map((r) => r.settle))
  console.log(`  ${name}: first ${first} ms, settle ${settle} ms, longest task during the open ${worst} ms, commits ${median(runs.map((r) => r.commits))}`)
  return { first, worst, settle, runs }
}

const closeCard = async () => { await page.locator('aside.panel header button[aria-label="Close"]').click(); await page.locator('aside.panel').waitFor({ state: 'detached' }); await sleep(500) }
const open = await many('card', async () => { const r = await measure(page, () => page.locator(card).click(), 'aside.panel'); await closeCard(); return r })
ok('the card shows its frame within 150 ms of the click (4× slower CPU, 600 people)', open.first != null && open.first <= 150, `${open.first} ms`)
ok(`the card opens without a task over ${HOLD} ms`, open.worst <= HOLD, `${open.worst} ms`)
ok('the card is still and complete a moment later (frame, then content)', open.settle <= 1200, `${open.settle} ms`)

await page.locator(card).click()
await page.locator('aside.panel').waitFor(); await sleep(1500)
for (const tab of ['family', 'genogram']) {
  const t = await many(`tab ${tab}`, async () => { await page.locator('aside.panel [role=tab]').nth(tab === 'family' ? 0 : 1).click(); await sleep(600); return measure(page, () => page.locator(`[role=tab][id$="-trigger-${tab}"]`).click(), `[role=tabpanel][id$="-content-${tab}"]`) })
  ok(`the ${tab} tab answers within 150 ms`, t.first != null && t.first <= 150, `${t.first} ms`)
  ok(`the ${tab} tab does not hold the page for over ${HOLD} ms`, t.worst <= HOLD, `${t.worst} ms`)
}
await closeCard()

const side = await many("History", async () => {
  const r = await measure(page, () => page.locator('button[aria-label="History"]').click(), 'aside.side-sheet')
  await page.locator('button[aria-label="History"]').click(); await sleep(500)
  return r
})
ok("History shows its sheet within 150 ms", side.first != null && side.first <= 150, `${side.first} ms`)
ok(`History does not hold the page for over ${HOLD} ms`, side.worst <= HOLD, `${side.worst} ms`)

const settings = await many('Settings', async () => {
  const r = await measure(page, () => page.locator('button[aria-label^="Settings"]').first().click(), '[role=dialog]')
  await page.keyboard.press('Escape'); await sleep(500)
  return r
})
ok('Settings shows its window within 150 ms', settings.first != null && settings.first <= 150, `${settings.first} ms`)
ok(`Settings does not hold the page for over ${HOLD} ms`, settings.worst <= HOLD, `${settings.worst} ms`)

// What a person sees stays as it was: the card, its tabs and the chart's selection are all there once things settle.
await page.locator(card).click()
await page.locator('aside.panel [role=tabpanel][data-state=active]').first().waitFor({ timeout: 10000 })
await sleep(1500)
ok('the card has its tab content after settling', (await page.locator('aside.panel [role=tabpanel][data-state=active] *').count()) > 0)
ok('the chart marks the selected person', await page.locator(`.pcard.focus[data-person="${id}"]`).count() === 1)
ok('the address names the person', new URL(page.url()).searchParams.get('p') === id)
ok('no script error', errors.length === 0, errors.join(' | '))
await br.close()
finish()
