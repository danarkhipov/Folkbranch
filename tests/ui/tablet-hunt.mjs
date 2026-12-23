// Faults found by going through the app on tablets, with a finger: each check is one of them.
import { browser, finish, ok, O, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'
import { api, collisions } from './geo.mjs'

const br = await browser()
async function open([width, height], query) {
  const ctx = await br.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(O, process.env.FG_COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage()
  await page.goto(`${O}/?${query}`)
  await page.locator('nav.main-bar').waitFor({ timeout: 60000 })
  if (query.includes('p=')) await page.locator('aside.panel').waitFor({ timeout: 30000 })
  await sleep(1200)
  return { page, ctx }
}

// Adding a child where the other parent has a very long name: the window keeps everything inside itself.
{
  const person = (await api('graph')).persons.find((p) => p.givenName === 'Basil')
  const graph = await api('graph')
  const union = graph.unions.find((u) => u.aId === person.id || u.bId === person.id)
  const spouse = union.aId === person.id ? union.bId : union.aId
  await api(`persons/${spouse}`, { givenName: 'Anastasia-Alexandrina', patronymic: 'Konstantinovna-Vsevolodovna', surname: 'Preobrazhenskaya-Voskresenskaya-Belozerskaya' }, 'PATCH')
  const { page, ctx } = await open([820, 1180], `p=${person.id}`)
  await page.getByRole('button', { name: 'Add child' }).first().tap()
  const dialog = page.locator('[data-slot=dialog-content]')
  await dialog.waitFor()
  await sleep(500)
  const out = await dialog.evaluate((d) => {
    const box = d.getBoundingClientRect()
    return [...d.querySelectorAll('button, input, [role=combobox]')].map((e) => ({ name: e.getAttribute('aria-label') || e.textContent, right: Math.round(e.getBoundingClientRect().right), edge: Math.round(box.right) })).filter((e) => e.right > e.edge)
  })
  ok('add child, long name of the other parent: nothing sticks out of the window', out.length === 0, JSON.stringify(out))
  await shot(page, 'tablet-hunt-add-child')
  await ctx.close()
}

// A tablet lying on its side with the keyboard up: the window with matches under the name stays on the screen and scrolls.
for (const size of [[1138, 430], [700, 380]]) {
  const person = (await api('graph')).persons.find((p) => p.givenName === 'Basil')
  const { page, ctx } = await open(size, `p=${person.id}`)
  await page.getByRole('button', { name: 'Add child' }).first().tap()
  const dialog = page.locator('[data-slot=dialog-content]')
  await dialog.waitFor()
  await page.getByRole('textbox', { name: 'Full name' }).fill(person.surname.slice(0, 3))
  await sleep(600)
  const box = await dialog.evaluate((d) => { const r = d.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight, matches: d.textContent.includes('Already in the archive') } })
  ok(`${size.join('x')} add child with matches: the window is whole on a short screen`, box.matches && box.top >= 0 && box.bottom <= box.h, JSON.stringify(box))
  await shot(page, `tablet-hunt-short-${size.join('x')}`)
  await ctx.close()
}

// The card with a side panel beside it, then the tablet is turned upright: one of them stays, and nothing lies on the other's buttons.
for (const panel of ['History', 'Review', 'AI assistant']) {
  const person = (await api('graph')).persons.find((p) => p.givenName === 'Basil')
  const { page, ctx } = await open([1180, 820], `p=${person.id}`)
  await page.getByRole('button', { name: panel, exact: true }).first().tap()
  await sleep(700)
  await page.setViewportSize({ width: 820, height: 1180 })
  await sleep(1200)
  const bad = await collisions(page)
  const open2 = await page.evaluate(() => ({ card: !!document.querySelector('aside.panel'), sheet: !!document.querySelector('.side-sheet:not([hidden])') }))
  ok(`card and ${panel}, turned upright: the card stays, the panel is put away, no control is covered`, open2.card && !open2.sheet && bad.length === 0, JSON.stringify(open2) + ' ' + bad.slice(0, 3).join(' | '))
  await shot(page, `tablet-hunt-turned-${panel.split(' ')[0]}`)
  await ctx.close()
}

// Zooming out as far as it goes leaves a tree on the screen, not a speck on a grey field.
{
  const { page, ctx } = await open([820, 1180], '')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await page.mouse.move(410, 590)
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 2000); await sleep(120) }
  await sleep(600)
  const k = await page.locator('.canvas > *').first().evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a)
  ok('zoomed out to the end, the tree is still there', k >= 0.04, `zoom ${k.toFixed(3)}`)
  await shot(page, 'tablet-hunt-zoomed-out')
  await ctx.close()
}

// The page a relative opens from a link ("please tell us") scrolls under a finger: its record button is below the fold on a low screen.
{
  const person = (await api('graph')).persons.find((p) => p.givenName === 'Basil')
  const { token } = await api('story-requests', { personId: person.id, tellerName: 'Grandma', question: 'Where were you born?\nHow did you meet?\nWhat did your parents do?\nWhat do you remember of the war?' })
  const ctx = await br.newContext({ viewport: { width: 700, height: 380 }, hasTouch: true, isMobile: true, locale: 'en-GB' })
  const page = await ctx.newPage()
  await page.goto(`${O}/tell/${token}`)
  await page.locator('main button').first().waitFor({ timeout: 30000 })
  const cdp = await ctx.newCDPSession(page)
  // A finger stays on the screen until the swipe ends. The synthetic
  // scroll command can report completion without dispatching any touches.
  await page.waitForFunction(() => { const m = document.querySelector('main'); return m.scrollHeight > m.clientHeight })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 350, y: 340 }] })
  for (let y = 320; y >= 40; y -= 20) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 350, y }] })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await sleep(700)
  const moved = await page.locator('main').evaluate((m) => ({ top: Math.round(m.scrollTop), more: m.scrollHeight - m.clientHeight }))
  ok('the "tell us" page scrolls with a finger', moved.more > 0 && moved.top > 0, JSON.stringify(moved))
  await shot(page, 'tablet-hunt-tell-scrolled')
  await ctx.close()
}

// With the connection gone, a card opened for the first time and the first screen of the settings say so, with a retry.
{
  const person = (await api('graph')).persons.find((p) => p.givenName === 'Basil')
  const { page, ctx } = await open([820, 1180], '')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(12000)
  await ctx.setOffline(true)
  await page.locator('.pcard', { hasText: person.givenName }).first().tap({ force: true })
  await page.locator('aside.panel').waitFor()
  await sleep(2500)
  ok('offline: the biography tab says it did not load', await page.locator('aside.panel [data-no-answer], aside.panel [data-lazy-failed]').first().isVisible(), await page.locator('aside.panel').innerText().then((t) => t.slice(-120)))
  await shot(page, 'tablet-hunt-offline-card')
  await page.locator('aside.panel').getByRole('button', { name: 'Close' }).tap()
  await page.locator('nav.main-bar').getByRole('button', { name: 'Settings' }).tap()
  await sleep(2500)
  ok('offline: "Getting started" says it did not load', await page.locator('[role=dialog] [data-no-answer], [role=dialog] [data-lazy-failed]').first().isVisible())
  await shot(page, 'tablet-hunt-offline-settings')
  await ctx.close()
}

// The map beside an open card on a narrow window: the followed person's face stays on the line of the name.
{
  const person = (await api('graph')).persons.find((p) => p.givenName === 'Basil')
  const { page, ctx } = await open([678, 744], `view=map&p=${person.id}`)
  const chip = page.locator('.map-chip')
  await chip.waitFor({ timeout: 60000 })
  const beside = await chip.evaluate((c) => c.querySelector('.map-chip-who').getBoundingClientRect().top < c.querySelector('img').getBoundingClientRect().bottom)
  ok('map, narrow with a card: the name stands beside the face', beside)
  await shot(page, 'tablet-hunt-map-chip')
  await ctx.close()
}

// A photo with several people tagged: under a finger their names have room, not a column a word wide.
{
  const photo = (await api('media')).find((m) => m.tags.filter((t) => t.personId).length > 1)
  const person = photo && photo.tags.find((t) => t.personId).personId
  const { page, ctx } = await open([820, 1180], `p=${person}`)
  await page.locator('aside.panel').getByRole('tab', { name: 'Photos' }).tap()
  await page.locator(`aside.panel [role=tabpanel] img[alt="${photo.caption.replaceAll('"', '\\"')}"]`).first().tap()
  const names = page.locator('[data-slot=dialog-content] .break-anywhere')
  await names.first().waitFor({ timeout: 30000 })
  const widths = await names.evaluateAll((n) => n.map((e) => Math.round(e.getBoundingClientRect().width)))
  const column = await page.locator('[data-slot=dialog-content] .group').first().evaluate((e) => Math.round(e.parentElement.getBoundingClientRect().width))
  ok('photo window on a tablet: the side column is wide enough for names', column >= 280, `column ${column}, names ${widths.join(', ')}`)
  await shot(page, 'tablet-hunt-photo-tags')
  await ctx.close()
}

await br.close()
finish()
