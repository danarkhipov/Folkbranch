// A person's pages on the Biography tab, kept the way Notion keeps them: in the folded card the tree waits in a dropdown
// above the page instead of pushing it down, one line per page with actions on hover; expanded, a sidebar whose width can
// be dragged, pages dragged into each other with a thin line and no frame, the same moves from the keyboard, the list of
// all pages, and the contents of a page from its headings; a page copied with the pages inside it as one change, Escape
// cancelling a rename without closing the dropdown, and a long press dragging a page on a touch screen. Laptop and phone.
import { showPageList, browser, finish, ok, open, O, COOKIE, shot, sleep, SIZES } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const { persons } = await api('graph')
const person = persons.find((p) => p.givenName === 'Basil') ?? persons[0]
const LONG = 'Aleksei in the ports of the Black Sea in the summer of 1912, before the war'
// A person has one root page, and the pages made here stand inside it: make sure there is one that is not the page under test.
if (!(await api(`persons/${person.id}/pages`)).length) await api('pages', { personId: person.id, title: 'Main page', icon: '📖' })
const bio = await api('pages', { personId: person.id, title: 'Life in headings', icon: '📖', markdown: '## Childhood\n\nA house by the river.\n\n## The war\n\nLetters from the front.\n\n### After\n\nHome again.' })
const ports = await api('pages', { personId: person.id, title: LONG, parentPageId: bio.id })
const letters = await api('pages', { personId: person.id, title: 'Letters' })
const pagesNow = () => api(`persons/${person.id}/pages`)
const parentOf = async (id) => (await pagesNow()).find((p) => p.id === id)?.parentPageId ?? null
// A person has one root page; the pages made here stand inside it, so "out a level" from bio means into the root.
const rootId = (await pagesNow()).find((p) => !p.parentPageId).id

const br = await browser()
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)
const openBiography = async (page) => {
  await page.goto(`${O}/?p=${person.id}`)
  await page.getByRole('tab', { name: 'Biography' }).click({ timeout: 60000 })
  await page.getByRole('tree', { name: 'Pages' }).or(page.locator('aside.panel [data-page-title]')).first().waitFor({ timeout: 20000 })
  await sleep(600)
}
/** The list of pages in front, in a folded card. */
const toList = async (panel) => {
  if (!(await panel.getByRole('tree').isVisible())) { await showPageList(panel.page()); await sleep(500) }
}
// A new page that nobody typed in goes away when it is left, and Escape returns to where it was made, inside the same card.
const blankNewPageLeaves = async (page, label) => {
  const panel = page.locator('aside.panel, [data-pages-sheet]')
  await toList(panel)
  const pagesBefore = (await pagesNow()).length
  const entriesBefore = (await api('history?limit=500')).length
  await panel.getByRole('button', { name: 'New page', exact: true }).click()
  await sleep(900)
  ok(`${label}: a new page opens with the cursor in its title`, await panel.locator('[data-page-title]').evaluate((el) => el === document.activeElement))
  await page.keyboard.press('Escape')
  await sleep(900)
  ok(`${label}: Escape on a blank new page keeps the card open`, await panel.first().isVisible())
  ok(`${label}: and returns to the list it was made from`, await panel.getByRole('tree', { name: 'Pages' }).isVisible())
  ok(`${label}: the blank page is not kept`, (await pagesNow()).length === pagesBefore)
  ok(`${label}: and leaves nothing in the history`, (await api('history?limit=500')).length === entriesBefore)
  // Leaving by going back to the list does the same.
  await panel.getByRole('button', { name: 'New page', exact: true }).click()
  await sleep(900)
  await showPageList(page)
  await sleep(900)
  ok(`${label}: going back to the list drops the blank page too`, (await pagesNow()).length === pagesBefore)
}
const row = (scope, title) => scope.locator(`[role=treeitem]`, { hasText: title }).first()

// Laptop, folded card: the list and the page take turns.
{
  const { page, ctx, errors } = await open(br, SIZES['desktop-1440'])
  await openBiography(page)
  const panel = page.locator('aside.panel, [data-pages-sheet]')
  await toList(panel)
  const menu = panel.getByRole('tree', { name: 'Pages' })
  ok('folded: the list of pages is not on top of a page', (await panel.locator('[data-page-title]').count()) === 0 && (await page.locator('[data-slot=popover-content]').count()) === 0)
  ok('folded: no dashed "New page" pill any more', (await panel.locator('.add-btn').count()) === 0)
  ok('folded: "New page" is a + button by the list heading', await panel.getByRole('button', { name: 'New page', exact: true }).isVisible())
  await blankNewPageLeaves(page, 'folded')
  await shot(page, 'pages-folded-desktop')

  const long = row(menu, LONG)
  const box = await long.boundingBox()
  ok('list: a long title takes two lines at most', box && box.height <= 44, `${box?.height}px`)
  ok('list: and only then is cut, the whole title on hover', await long.locator('span[dir=auto]').first().evaluate((el) => el.scrollHeight > el.clientHeight || el.getBoundingClientRect().height > 30 ? el.getAttribute('title')?.length > 40 : false))
  const more = long.getByRole('button', { name: 'More' })
  const actionsOpacity = () => more.evaluate((el) => Math.min(Number(getComputedStyle(el).opacity), Number(getComputedStyle(el.parentElement).opacity)))
  ok('list: row actions hide until the row is pointed at', (await actionsOpacity()) === 0)
  await long.hover()
  await sleep(200)
  ok('list: and show on hover', (await actionsOpacity()) > 0.9)
  // From the keyboard, the way a focus ring shows.
  await long.focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowUp')
  const ring = await long.evaluate((el) => ({ outline: getComputedStyle(el).outlineStyle, offset: parseFloat(getComputedStyle(el).outlineOffset), shadow: getComputedStyle(el).boxShadow, focused: el === document.activeElement }))
  ok('list: a focused row has one ring, inside it, not a double frame', ring.focused && ring.outline === 'solid' && ring.offset < 0 && ring.shadow === 'none', JSON.stringify(ring))
  await shot(page, 'pages-switcher-desktop')

  // Escape while renaming only cancels the rename.
  await row(menu, 'Letters').hover()
  await row(menu, 'Letters').getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: /^Rename/ }).click()
  const field = menu.getByRole('textbox', { name: 'Title' })
  await field.waitFor()
  await field.fill('Should not stick')
  await page.keyboard.press('Escape')
  await sleep(300)
  ok('rename: Escape cancels the rename', (await field.count()) === 0)
  ok('rename: and leaves the list where it is', await menu.isVisible())
  ok('rename: the title did not change', (await pagesNow()).find((p) => p.id === letters.id)?.title === 'Letters')
  await row(menu, 'Life in headings').click()
  await sleep(1000)
  ok('folded: a page opens in place of the list', (await menu.count()) === 0 && (await panel.locator('[data-page-title]').first().inputValue()) === 'Life in headings')

  const contents = panel.getByRole('button', { name: 'Contents' })
  ok('folded: a page with headings offers its contents', await contents.isVisible())
  await contents.click()
  const toc = page.locator('nav[aria-label="Contents"]').last()
  ok('contents: one line per heading', (await toc.getByRole('button').count()) === 3)
  await toc.getByRole('button', { name: 'After' }).click()
  await sleep(500)
  ok('contents: a click closes it and stays on the page', (await page.locator('nav[aria-label="Contents"]:visible').count()) === 0)

  // Expanded: the sidebar.
  await panel.getByRole('button', { name: 'Expand' }).click()
  await sleep(600)
  const tree = panel.getByRole('tree', { name: 'Pages' })
  ok('expanded: the tree stands in a sidebar', await tree.isVisible())
  ok('expanded: the contents stand beside the page', await panel.locator('nav[aria-label="Contents"]').isVisible())
  const side = tree.locator('xpath=ancestor::div[contains(@class,"border-e")][1]')
  const w0 = (await side.boundingBox()).width
  const edge = panel.getByRole('separator', { name: 'Page list width' })
  const e = await edge.boundingBox()
  await page.mouse.move(e.x + e.width / 2, e.y + e.height / 2)
  await page.mouse.down()
  await page.mouse.move(e.x + 90, e.y + e.height / 2, { steps: 6 })
  await page.mouse.up()
  const w1 = (await side.boundingBox()).width
  ok('expanded: the sidebar is as wide as it is dragged', w1 > w0 + 60, `${w0} → ${w1}`)

  // Drag "Letters" into "Biography": a highlight, no frame, and it lands inside.
  const from = await row(tree, 'Letters').boundingBox()
  const to = await row(tree, 'Life in headings').boundingBox()
  // Grabbed by the middle of the row's text, away from the icon (a row inside the root is indented more).
  await page.mouse.move(from.x + 180, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + 180, to.y + to.height / 2, { steps: 10 })
  await sleep(100)
  const look = await row(tree, 'Life in headings').evaluate((el) => ({ outline: getComputedStyle(el).outlineStyle, shadow: getComputedStyle(el).boxShadow, bg: getComputedStyle(el).backgroundColor }))
  ok('drag: the page it goes into is tinted, not framed', look.outline === 'none' && look.shadow === 'none', JSON.stringify(look))
  await shot(page, 'pages-drag-desktop')
  await page.mouse.up()
  await sleep(800)
  ok('drag: the page went inside', (await parentOf(letters.id)) === bio.id, `${await parentOf(letters.id)} vs ${bio.id}, root ${rootId}`)

  // The same from the keyboard: out one level.
  await row(tree, 'Letters').focus()
  await page.keyboard.press('Alt+Shift+ArrowLeft')
  await sleep(800)
  ok('keyboard: Alt+Shift+← takes the page out a level', (await parentOf(letters.id)) === rootId)

  // Duplicate copies the page with the pages inside it, as one change.
  const before = await pagesNow()
  const entries = (await api('history?limit=500')).length
  await row(tree, 'Life in headings').hover()
  await row(tree, 'Life in headings').getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Duplicate', exact: true }).click()
  await sleep(1000)
  const after = await pagesNow()
  const copy = after.find((p) => p.title === 'Life in headings (copy)')
  const inside = after.filter((p) => p.parentPageId === copy?.id)
  ok('duplicate: the page and the page inside it are copied', after.length === before.length + 2 && inside.length === 1 && inside[0].title === LONG, `${before.length} → ${after.length}`)
  ok('duplicate: only the top page is named a copy', after.filter((p) => p.title.endsWith('(copy)')).length === 1)
  ok('duplicate: the copy stands right after the original', (() => { const top = after.filter((p) => p.parentPageId === bio.parentPageId || p.parentPageId === rootId).sort((a, b) => a.position - b.position).map((p) => p.id); return top.indexOf(copy?.id) === top.indexOf(bio.id) + 1 })())
  ok('duplicate: one entry in the history', (await api('history?limit=500')).length === entries + 1)
  for (const p of after.filter((x) => x.title.endsWith('(copy)') || x.parentPageId === copy?.id)) await api(`pages/${p.id}`, null, 'DELETE').catch(() => {})

  // The copies above were deleted behind the app's back: give the list a moment to hear of it.
  // The card opens folded again, on the page it was left on: the list is one step back.
  await openBiography(page)
  await toList(panel)
  const listed = async () => (await tree.locator('[role=treeitem]').count()) === (await pagesNow()).length
  for (let i = 0; i < 10 && !(await listed()); i++) await sleep(300)
  ok('index: every page of the person is listed', await listed())
  ok('index: the heading stands once, with the count', (await panel.getByRole('heading', { name: /^Pages\b/ }).filter({ visible: true }).count()) === 1)
  ok('index: one way to make a page, the + above', (await panel.getByRole('button', { name: 'New page', exact: true }).count()) === 1)
  await shot(page, 'pages-index-desktop')
  ok('desktop: no errors on the page', !errors.length, errors.join(' | '))
  await ctx.close()
}

// Phone: the list fits, nothing scrolls sideways.
{
  const { page, ctx, errors } = await open(br, SIZES['phone-390'])
  await openBiography(page)
  ok('phone: no sideways scroll', await noSideScroll(page))
  await blankNewPageLeaves(page, 'phone')
  const panel = page.locator('aside.panel, [data-pages-sheet]')
  const menu = panel.getByRole('tree', { name: 'Pages' })
  await menu.waitFor()
  const b = await menu.boundingBox()
  ok('phone: the list of pages stands inside the screen', b.x >= 0 && b.x + b.width <= 391, JSON.stringify(b))
  ok('phone: each row offers its menu without hover', Number(await row(menu, 'Letters').getByRole('button', { name: 'More' }).evaluate((el) => getComputedStyle(el).opacity)) > 0.9)
  await shot(page, 'pages-switcher-phone')

  // A long press lifts the page and drags it; a swipe only scrolls.
  const cdp = await ctx.newCDPSession(page)
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const lifted = page.locator('div.fixed.pointer-events-none').filter({ hasText: 'Letters' })
  // Measured on the title once the list has settled: a press on the row's icon opens the icon picker.
  await menu.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)))
  await row(menu, 'Letters').scrollIntoViewIfNeeded()
  const letterBox = await row(menu, 'Letters').getByText('Letters', { exact: true }).boundingBox()
  const lx = letterBox.x + Math.min(30, letterBox.width / 2), ly = letterBox.y + letterBox.height / 2
  await touch('touchStart', lx, ly)
  await touch('touchMove', lx + 40, ly)
  await sleep(550)
  ok('touch: a swipe before the press is over does not lift the page', (await lifted.count()) === 0)
  await touch('touchEnd')
  await sleep(300)
  await touch('touchStart', lx, ly)
  await sleep(150)
  ok('touch: a short rest does not lift it either', (await lifted.count()) === 0)
  await sleep(400)
  ok('touch: after a long press the page is lifted', (await lifted.count()) === 1)
  ok('touch: its row dims where it was', Number(await row(menu, 'Letters').evaluate((el) => getComputedStyle(el).opacity)) < 0.8)
  const lifeBox = await row(menu, 'Life in headings').boundingBox()
  const tx = lifeBox.x + 80, ty = lifeBox.y + lifeBox.height / 2
  for (let i = 1; i <= 8; i++) await touch('touchMove', lx + ((tx - lx) * i) / 8, ly + ((ty - ly) * i) / 8)
  await sleep(100)
  ok('touch: the page it goes into is tinted, not framed', await row(menu, 'Life in headings').evaluate((el) => getComputedStyle(el).outlineStyle === 'none' && getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'))
  await shot(page, 'pages-touch-drag-phone')
  await touch('touchEnd')
  await sleep(1000)
  ok('touch: the page went inside', (await parentOf(letters.id)) === bio.id)
  ok('touch: the lift is gone and the list still stands', (await lifted.count()) === 0 && (await menu.isVisible()))
  ok('touch: the row menu is still there for the same moves', await row(menu, 'Life in headings').getByRole('button', { name: 'More' }).isVisible())
  ok('phone: no errors on the page', !errors.length, errors.join(' | '))
  await ctx.close()
}

// An open page has one title. Editing it in the sidebar and then in the document must not
// introduce two independent replacements when the network comes back.
{
  const { page, ctx } = await open(br, SIZES['desktop-1440'])
  await openBiography(page)
  const panel = page.locator('aside.panel, [data-pages-sheet]')
  await toList(panel)
  const tree = panel.getByRole('tree', { name: 'Pages' })
  await row(tree, 'Life in headings').click()
  const title = panel.locator('[data-page-title]').first()
  await title.waitFor()
  await panel.getByRole('button', { name: 'Expand' }).click()
  await sleep(800)
  await ctx.setOffline(true)
  const current = row(tree, 'Life in headings')
  await current.hover()
  await current.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: /^Rename/ }).click()
  ok('offline rename uses the open document', await title.evaluate(el => document.activeElement === el))
  await title.fill('Life in Tver')
  await sleep(300)
  await title.fill('Life by the river')
  await title.blur()
  await sleep(350)
  await ctx.setOffline(false)
  const readTitle = async () => (await pagesNow()).find(p => p.id === bio.id)?.title
  for (let i = 0; i < 40 && await readTitle() !== 'Life by the river'; i++) await sleep(250)
  await sleep(1400)
  const saved = await readTitle()
  ok('reconnecting keeps just the last title in the archive and editor', saved === 'Life by the river' && await title.inputValue() === saved, String(saved))
  await ctx.close()
}

for (const p of [ports, letters, bio]) await api(`pages/${p.id}`, null, 'DELETE').catch(() => {})
await br.close()
finish()
