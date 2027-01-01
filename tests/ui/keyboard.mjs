// The app under a keyboard and for a screen reader: closing a window or a card puts the focus back, the chart is one stop per
// person with a way out, the page editor has a name, the chosen card keeps its "+" buttons on a computer, the two fields of
// the add window are labelled, and on a phone the map's note does not stand under the top buttons.
import { open, ok, finish, sleep, browser, shot, O } from './lib.mjs'

const br = await browser()
const { page, ctx, errors } = await open(br, { width: 1280, height: 800 })
await page.goto(O)
await page.locator('.card-main').first().waitFor({ timeout: 60000 })
await page.locator('.fb-loader-screen').waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
await sleep(2000)

const focus = () => page.evaluate(() => {
  const a = document.activeElement
  return { tag: a?.tagName, card: a?.closest('[data-person]')?.getAttribute('data-person') ?? null, main: !!a?.matches('.card-main'), tool: !!a?.matches('.tool'), chart: !!a?.closest('#chart'), label: a?.getAttribute('aria-label') ?? a?.textContent?.trim().slice(0, 40) }
})

// Settings, closed with Escape.
const settings = page.locator('[data-warm=settings]').first()
await settings.focus(); await page.keyboard.press('Enter')
await page.locator('[role=dialog]').first().waitFor()
await sleep(800)
await page.keyboard.press('Escape')
await sleep(600)
ok('closing Settings with Escape returns the focus to its button', await settings.evaluate((b) => b === document.activeElement), JSON.stringify(await focus()))

// Search, then Enter: the focus is on the person found.
await page.keyboard.press('ControlOrMeta+k')
await page.locator('[role=dialog] input').waitFor()
const name = await page.evaluate(async () => { const g = await (await fetch('/api/v1/graph')).json(); const p = g.persons.find((x) => x.givenName && x.surname); return `${p.givenName} ${p.surname}` })
await page.locator('[role=dialog] input').fill(name)
await sleep(900)
await page.keyboard.press('Enter')
await sleep(1500)
let at = await focus()
ok('after picking someone in search the focus is on their card, not on the page', at.main, JSON.stringify(at))
const picked = at.card
await page.keyboard.press('Escape')
await sleep(800)
at = await focus()
ok('closing the card with Escape leaves the focus on the person', at.main && at.card === picked, JSON.stringify(at))

// The chart: one stop for a person whose card is not open, and Escape leads out of it.
// From a person whose card is not open (the card was just closed): one press leaves them.
await page.locator('.card-main').nth(2).focus()
await page.keyboard.press('Tab')
await sleep(500)
at = await focus()
ok('Tab from a person goes on, not through four "+" buttons', at.chart && !at.tool, JSON.stringify(at))
await page.keyboard.press('Escape')
await sleep(300)
at = await focus()
ok('Escape on a person leads out of the chart', at.tag !== 'BODY' && !at.chart, JSON.stringify(at))

// The chosen card keeps its "+" buttons on a computer, with the pointer elsewhere.
await page.mouse.click(5, 400)
await page.locator('.card-main').nth(1).evaluate((b) => b.click())
await sleep(800)
await page.evaluate(() => document.activeElement?.blur())
await page.mouse.move(5, 790)
await sleep(400)
ok('the chosen card shows its "+" buttons without the pointer over it', await page.evaluate(() => getComputedStyle(document.querySelector('.pcard.focus .tools') ?? document.body).opacity === '1' && !!document.querySelector('.pcard.focus .tool')))

// The add window: both fields have visible names.
await page.locator('.pcard.focus .tool.add').first().evaluate((b) => b.click())
const dialog = page.locator('[role=dialog]').filter({ has: page.locator('form') })
await dialog.waitFor()
ok('both fields of the add window carry a visible label', (await dialog.locator('form label').allTextContents()).filter(Boolean).length >= 2, JSON.stringify(await dialog.locator('form label').allTextContents()))
await page.keyboard.press('Escape')
await sleep(600)

// The versions form no longer has a dropdown. Use the group list in the
// marker picker to exercise two immediate Escapes without mutating a person.
await page.goto(`${O}/?p=${picked}`)
const panel = page.locator('aside.panel')
await panel.getByRole('tab', { name: /Genogram/ }).click()
const addMarkers = panel.getByRole('button', { name: 'Add markers' })
await addMarkers.click()
const picker = page.getByRole('dialog')
await picker.getByRole('combobox', { name: 'Go to a group' }).click()
await page.getByRole('option').first().waitFor()
await page.keyboard.press('Escape')
await page.keyboard.press('Escape')
await picker.waitFor({ state: 'hidden', timeout: 5000 })
ok('two Escapes close the group list and its picker, leaving the person open', await page.getByRole('option').count() === 0 && await addMarkers.isVisible())

// The page editor says what it is.
const host = await page.evaluate(async () => {
  const g = await (await fetch('/api/v1/graph')).json()
  const p = g.persons.find((x) => x.givenName)
  // And someone the map cannot place, so that it has something to say.
  await fetch('/api/v1/persons', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ person: { givenName: 'Nobody', surname: 'Anywhere' } }) })
  await fetch('/api/v1/pages', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ personId: p.id, title: 'Keyboard check', markdown: 'A line of text.' }) })
  return p.id
})
await page.goto(`${O}/?p=${host}`)
await page.locator('[contenteditable=true]').first().waitFor({ timeout: 60000 }).catch(() => {})
if (!(await page.locator('[contenteditable=true]').count())) await page.getByRole('tab', { name: /Pages/ }).click().catch(() => {})
await page.locator('[contenteditable=true].ProseMirror').first().waitFor({ timeout: 60000 })
await sleep(1000)
ok('the page editor has an accessible name', await page.evaluate(() => !!document.querySelector('.ProseMirror[contenteditable=true]')?.getAttribute('aria-label')))
await ctx.close()

// A phone on the map: the note about who is missing stands clear of the buttons at the top.
const phone = await open(br, { width: 390, height: 844 })
await phone.page.goto(`${O}/?view=map`)
await phone.page.locator('.map-face, .map-bar').first().waitFor({ state: 'attached', timeout: 60000 })
await phone.page.locator('.map-gaps button').first().waitFor({ timeout: 30000 }).catch(() => {})
await sleep(2500)
const covered = await phone.page.evaluate(() => {
  const note = document.querySelector('.map-gaps button')?.getBoundingClientRect()
  if (!note) return ['no note']
  return [...document.querySelectorAll('nav.main-bar button, nav.main-bar a, .view-tools button')].filter((b) => {
    const r = b.getBoundingClientRect()
    return r.width && r.left < note.right && r.right > note.left && r.top < note.bottom && r.bottom > note.top
  }).map((b) => b.getAttribute('aria-label') ?? b.textContent)
})
await shot(phone.page, 'keyboard-map-phone')
ok('on a phone the map note does not lie under the top buttons', !covered.length, JSON.stringify(covered))
await phone.ctx.close()

ok('no errors', !errors.length && !phone.errors.length, [...errors, ...phone.errors].join(' | '))
await br.close()
finish()
