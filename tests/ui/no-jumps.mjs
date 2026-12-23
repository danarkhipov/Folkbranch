// Nothing moves once it is drawn: a person's card and the windows opened most stand in their final place from the first frame.
// Every visible element is followed frame by frame after the tap (shift-probe.mjs), with the server's answers held back as on a
// tablet over Wi-Fi: 1 px at most, and no layout shift inside the window.
import { browser, finish, ok, O, COOKIE, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'
import { shiftProbe } from './shift-probe.mjs'

const call = async (path, json) => { const r = await fetch(`${O}/api/v1/${path}`, { method: json ? 'POST' : 'GET', headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json && JSON.stringify(json) }); if (!r.ok) throw new Error(`${path} ${r.status}`); return r.json() }
const before = await call('graph')
const written = before.persons.find((p) => before.withPages.includes(p.id) && p.birthDate && p.facts.length)
const anchor = before.persons.find((p) => p.givenName === 'Basil') ?? before.persons[0]
// With dates and no biography a card opens on Details: the one that used to open on Biography and change its mind.
await call('persons', { person: { givenName: 'Nobiography', surname: 'Person', sex: 'M', birthDate: '1950', living: false }, relation: { type: 'son', to: anchor.id }, notDuplicate: true })
const plain = (await call('graph')).persons.find((p) => p.givenName === 'Nobiography')
ok('the graph says who has a biography', !!written && !(await call('graph')).withPages.includes(plain.id))

const CARD = 'aside.panel', PANEL = 'aside.panel [role=tabpanel][data-state=active]', DIALOG = '[data-slot=dialog-content], [data-window-frame][role=dialog]', POP = '[data-slot=popover-content]', SHEET = 'aside.side-sheet', SECTION = '.settings-window [data-settings-scroll]'
const br = await browser()
const button = (page, scope, name) => page.locator(scope).locator('button:visible').and(page.getByRole('button', { name: new RegExp(`^${name}`) })).first()
async function app(size) {
  const ctx = await br.newContext({ viewport: size, isMobile: true, hasTouch: true, deviceScaleFactor: 1, locale: 'en-GB', serviceWorkers: 'block' })
  await ctx.addCookies([...cookiesFor(O, COOKIE), { name: 'folkbranch-lang', value: 'en', url: O }])
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  await ctx.addInitScript(shiftProbe)
  const page = await ctx.newPage()
  await page.route('**/api/v1/**', async (r) => { if (r.request().method() === 'GET' && !r.request().url().includes('/live')) await sleep(120); await r.continue().catch(() => {}) })
  return { page, ctx }
}
const home = async (page, query = '') => { await page.goto(`${O}/${query}`); await page.locator('.pcard').first().waitFor({ timeout: 60000 }); await sleep(2500) }
const tap = async (page, loc) => { await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2) }
async function measure(page, name, sel, act, around = []) {
  await page.evaluate(([s, around]) => window.__shift.start(s, { around }), [sel, around])
  await act()
  await sleep(1500)
  const r = await page.evaluate(() => window.__shift.stop())
  const m = r?.moved[0]
  ok(`${name}: stands still from its first frame`, !!r && r.max <= 1 && r.cls === 0, r ? `${r.max} px, CLS ${r.cls}, quiet after ${r.settled} ms${m ? `: ${r.moved.slice(0, 3).map((x) => `${x.name} (${x.dx}, ${x.dy}) at ${x.at} ms`).join('; ')}` : ''}` : 'it did not open')
}
/** What stands beside the card: it makes way for it in the card's own first frame. */
const BARS = ['nav.main-bar', '.view-tools', '.bottom-lane', '.legend-panel[data-open]']
/** The card opened as a tap on the chart opens it, without depending on where the chart put this person. */
const tapPerson = (page, id) => page.evaluate((id) => document.querySelector(`.pcard[data-person="${id}"] .card-main`).click(), id)

for (const [label, size] of [['tablet 820', { width: 820, height: 1180 }], ['tablet 1180', { width: 1180, height: 820 }], ['phone 390', { width: 390, height: 844 }]]) {
  const phone = size.width < 640
  for (const [who, person, tab] of [['with a biography', written, 'Biography'], ['without one', plain, 'Details']]) {
    const { page, ctx } = await app(size)
    // The chart goes to this person; the card is shut again.
    await home(page, `?p=${person.id}`)
    await tap(page, button(page, CARD, 'Close')); await page.locator(CARD).waitFor({ state: 'detached' }); await sleep(600)
    await measure(page, `${label}: the card ${who}, and the bars beside it`, CARD, () => tapPerson(page, person.id), BARS)
    ok(`${label}: the card ${who} opens on ${tab}`, (await page.locator(`${CARD} [role=tab][data-state=active]`).textContent()) === tab)
    const other = await page.evaluate((id) => [...document.querySelectorAll('.pcard[data-person]')].find((c) => c.dataset.person !== id && c.querySelector('.card-main')).dataset.person, person.id)
    await measure(page, `${label}: from that card to another person's`, CARD, () => tapPerson(page, other), BARS)
    await ctx.close()
  }
  const { page, ctx } = await app(size)
  await home(page, `?p=${written.id}`)
  for (const tab of ['Details', 'Family', 'Photos', 'Stories', 'Genogram', 'History', 'Biography']) {
    const one = page.locator(`${CARD} [role=tab]`, { hasText: tab }).first()
    await one.evaluate((e) => e.scrollIntoView({ inline: 'center', block: 'nearest' })); await sleep(300)
    await measure(page, `${label}: the ${tab} tab`, PANEL, () => tap(page, one))
  }
  await ctx.close()
  // The windows opened most. Each in a page of its own: the first opening is the one that jumps.
  const bar = async (p, name) => { const b = button(p, 'body', name); if (!(await b.count())) { await tap(p, button(p, 'nav.main-bar', 'More')); await sleep(500) } ; return button(p, 'body', name) }
  for (const [name, sel] of [['Search people', DIALOG], ['Settings', DIALOG], ['History', SHEET], ['Review', SHEET], ['AI assistant', 'aside.assistant'], ['Print or picture', DIALOG], ['Family overview', DIALOG], ['Who to show', POP], ['Chart layers', POP]]) {
    if (phone && name === 'Who to show') continue
    const s = await app(size)
    await home(s.page)
    const b = await bar(s.page, name)
    await measure(s.page, `${label}: ${name}`, sel, () => tap(s.page, b))
    if (name === 'Settings') for (const section of ['Users and access', 'AI', 'My account']) {
      const back = s.page.locator('[data-settings-back]:visible'); if (await back.count()) { await back.tap(); await sleep(200) }
      const item = button(s.page, '.settings-window nav', section)
      await measure(s.page, `${label}: Settings, ${section}`, SECTION, () => tap(s.page, item))
    }
    await s.ctx.close()
  }
}
await br.close()
finish()
