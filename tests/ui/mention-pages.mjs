// The "@" popup of the page editor lists this person's pages after the people: a "Pages" section (icon, title, the path above),
// filtered by the same words, at most five with a line asking to keep typing, the arrows going on from the people to the pages,
// and a chosen page becoming the same page link "Link to page" puts in. A reader has no popup. Invented people only.
import { showPageList, browser, finish, ok, open, O, COOKIE, shot, sleep, SIZES } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const person = async (givenName, surname) => (await api('persons', { person: { givenName, surname, sex: 'M', living: false, birthDate: '1890' } })).id
const host = await person('Mentionhost', 'Quillfeather')
await person('Quillard', 'Quillfeather')
const root = await api('pages', { personId: host, title: 'Biography', icon: '📖', markdown: 'First paragraph.\n\nLast paragraph.' })
const farm = await api('pages', { personId: host, title: 'The Quillfarm', icon: '🏠', markdown: 'Fields.' })
await api(`pages/${farm.id}/move`, { parentPageId: root.id, position: 0 })
const barn = await api('pages', { personId: host, title: 'Quillbarn', markdown: 'Hay.' })
await api(`pages/${barn.id}/move`, { parentPageId: farm.id, position: 0 })
for (let i = 1; i <= 6; i++) await api('pages', { personId: host, title: `Zebrapage ${i}`, markdown: 'x' })

const br = await browser()
const toEnd = (loc) => loc.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r) })
// On a phone the list of pages is a sheet over the card, outside its box.
const panelOf = (page) => page.locator('aside.panel, [data-pages-sheet]')
const openBio = async (page) => {
  await page.goto(`${O}/?p=${host}`)
  await panelOf(page).getByRole('tab', { name: /^Biography$/ }).click({ timeout: 60000 })
  await sleep(1200)
  const tree = panelOf(page).getByRole('tree')
  if (!(await tree.isVisible())) { await showPageList(page); await sleep(500) }
  await tree.locator('[role=treeitem]', { hasText: 'Biography' }).first().click()
  await panelOf(page).locator('.bn-editor').first().waitFor()
  await sleep(800)
}

for (const [name, size] of [['laptop', SIZES['desktop-1440']], ['phone', SIZES['phone-390']]]) {
  const { page, ctx, errors } = await open(br, size)
  const panel = panelOf(page)
  await openBio(page)
  const text = panel.locator('.bn-editor p', { hasText: 'Last paragraph' })
  await text.click({ force: true })
  await toEnd(text)
  await page.keyboard.press('Enter')
  await page.keyboard.type('See @Quill')
  const menu = page.locator('[data-mention-menu]')
  await menu.waitFor({ timeout: 5000 })
  await sleep(400)
  const opts = menu.locator('[role=option]')
  const kinds = await opts.evaluateAll((els) => els.map((e) => e.getAttribute('data-mention-kind')))
  ok(`${name} @pages: people come first, then the pages`, kinds.includes('person') && kinds.includes('page') && kinds.lastIndexOf('person') < kinds.indexOf('page'), kinds.join(','))
  ok(`${name} @pages: a Pages heading stands over the pages`, await menu.locator('[data-mention-section=pages]').isVisible())
  const pageRows = menu.locator('[data-mention-kind=page]')
  ok(`${name} @pages: the same words filter the pages`, (await pageRows.count()) === 2 && (await pageRows.first().innerText()).includes('The Quillfarm') && (await pageRows.last().innerText()).includes('Quillbarn'))
  ok(`${name} @pages: a page row has its icon and the path above it`, (await pageRows.first().locator('svg.page-icon').count()) === 1 && (await pageRows.last().innerText()).includes('Biography › The Quillfarm'))
  const box = await menu.boundingBox()
  ok(`${name} @pages: the popup stays inside the window`, box.x >= 0 && box.x + box.width <= size.width + 1 && box.y >= 0 && box.y + box.height <= size.height + 1, JSON.stringify(box))
  await shot(page, `mention-pages-${name}`)
  // The arrows go on over the people into the pages; Enter on a page puts in the page link block.
  const before = await panel.locator('[data-page-link]').count()
  const people = await menu.locator('[data-mention-kind=person]').count()
  for (let i = 0; i < people; i++) await page.keyboard.press('ArrowDown')
  ok(`${name} @pages: the arrows reach the first page`, (await pageRows.first().getAttribute('aria-selected')) === 'true')
  await page.keyboard.press('Enter')
  await sleep(700)
  ok(`${name} @pages: Enter puts the page in as a page link, and the popup closes`, (await panel.locator(`[data-page-link="${farm.id}"]`).count()) >= 1 && (await panel.locator('[data-page-link]').count()) === before + 1 && (await menu.count()) === 0)
  ok(`${name} @pages: the typed words are gone from the text`, (await panel.locator('.bn-editor', { hasText: '@Quill' }).count()) === 0)
  // A click on a page row works too, and only five pages show with a line asking to keep typing.
  await page.keyboard.type(' @Zebra')
  await menu.waitFor()
  await sleep(400)
  ok(`${name} @pages: at most five pages, then a line to keep typing`, (await menu.locator('[data-mention-kind=page]').count()) === 5 && (await menu.locator('[data-mention-more]').isVisible()))
  await page.keyboard.type('page 6')
  await sleep(400)
  ok(`${name} @pages: typing more narrows to one page and the line goes`, (await menu.locator('[data-mention-kind=page]').count()) === 1 && (await menu.locator('[data-mention-more]').count()) === 0)
  await menu.locator('[data-mention-kind=page]').first().click()
  await sleep(700)
  ok(`${name} @pages: a click on a page row puts in a second page link`, (await panel.locator('[data-page-link]').count()) === before + 2)
  await sleep(2500)
  const saved = await api(`pages/${root.id}`)
  ok(`${name} @pages: it is stored in the same shape as Link to page: a pageLink block holding the page's id`, (saved.content.match(/"type":"pageLink"/g) ?? []).length >= 2 && saved.content.includes(farm.id), JSON.stringify(saved).slice(0, 300))
  ok(`${name} @pages: no errors`, !errors.length, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
