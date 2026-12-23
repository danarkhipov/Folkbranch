// The Biography tab's two layouts. Narrow (a folded card, a phone): one pane at a time, the list of pages and the page with a
// way back and the path to it. Wide (an expanded card): the tree on the left and the page beside it, the open page marked in
// the tree. Either way the text keeps to its reading column, nothing scrolls sideways, the keyboard walks the tree, pages
// can be dragged, the place is remembered, and someone reading sees the same layout without the means to change anything.
// A person with no pages, one page, and twelve pages on three levels with long, unbroken, right-to-left and emoji titles.
import { showPageList, browser, finish, ok, open, O, COOKIE, shot, sleep, SIZES } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const person = async (givenName) => (await api('persons', { person: { givenName, surname: 'Layoutcheck', sex: 'M', living: false, birthDate: '1890' } })).id
const none = await person('Nopages')
const one = await person('Onepage')
const many = await person('Manypages')
await api('pages', { personId: one, title: 'Biography', icon: '📖', markdown: 'Born in a village by the river.' })
const chapter = (i) => `## Chapter ${i}\n\n${'They lived in two rooms above the bakery, and the smell of bread woke them every morning. '.repeat(5)}\n\n- the house on the hill\n- the school with one teacher\n`
const LIFE = 'Life in headings — the whole story'
const life = await api('pages', { personId: many, title: LIFE, icon: '📜', markdown: Array.from({ length: 10 }, (_, i) => chapter(i + 1)).join('\n') })
const PORTS = 'Aleksei in the ports of the Black Sea in the summer of 1912, before the great war came to town'
const ports = await api('pages', { personId: many, title: PORTS, parentPageId: life.id })
const LONGWORD = 'Donaudampfschifffahrtsgesellschaftskapitänswitwenrentenversicherungsbescheid'
const word = await api('pages', { personId: many, title: LONGWORD, parentPageId: life.id, icon: '⚓' })
const ARABIC = 'سيرة العائلة في المدينة القديمة'
await api('pages', { personId: many, title: ARABIC, parentPageId: ports.id })
await api('pages', { personId: many, title: 'AVeryLongTitleWithoutAnySpacesAtAllThatGoesOnAndOnForNinetyCharactersOrSoUntilItEnds', parentPageId: ports.id, icon: '🎖️' })
await api('pages', { personId: many, title: '', parentPageId: word.id })
const letters = await api('pages', { personId: many, title: 'Letters from the front', icon: '✉️', markdown: 'Dear mother,\n\nWe are well.' })
await api('pages', { personId: many, title: 'Letter of 3 May 1943', parentPageId: letters.id })
await api('pages', { personId: many, title: 'Letter of 9 June 1943', parentPageId: letters.id })
const home = await api('pages', { personId: many, title: 'Home', icon: '🏠' })
await api('pages', { personId: many, title: 'Photos and documents', icon: '📷' })
await api('pages', { personId: many, title: 'Grandfather’s workshop 🛠️ and the tools he left' })
const pagesOf = (id) => api(`persons/${id}/pages`)
ok('setup: twelve pages on three levels', (await pagesOf(many)).length === 12)

// --page-width: the text with the margin its handles stand in.
const READING = 52 * 16
const br = await browser()
// On a phone the list of pages is a sheet over the card, outside its box.
const panelOf = (page) => page.locator('aside.panel, [data-pages-sheet]')
const row = (scope, title) => scope.locator('[role=treeitem]', { hasText: title }).first()
const openTab = async (page, id) => {
  await page.goto(`${O}/?p=${id}`)
  await panelOf(page).getByRole('tab', { name: /^(Biography|Биография|Biografie)$/ }).click({ timeout: 60000 })
  await sleep(900)
}
const noSideScroll = (page) => page.evaluate(() => {
  // Inside the tab: the row of tabs above it, and a phone's line of pages, scroll sideways on purpose.
  const tab = document.querySelector('aside.panel [role=tabpanel]')
  return document.documentElement.scrollWidth <= innerWidth + 1 && [tab, ...(tab?.querySelectorAll('*') ?? [])].every((el) => {
    const s = getComputedStyle(el)
    return !(s.overflowX === 'auto' || s.overflowX === 'scroll') || el.scrollWidth <= el.clientWidth + 1 || el.closest('.bn-editor table, pre, .page-line')
  })
})
/** The widest the text of the page gets, and the width of its column. */
const column = (page) => panelOf(page).locator('[data-page-column]').evaluate((el) => ({ column: el.getBoundingClientRect().width, text: el.querySelector('.bn-editor')?.getBoundingClientRect().width ?? 0 }))
const title = (page) => panelOf(page).locator('[data-page-title]').first().inputValue()

// Laptop, a folded card: one pane at a time.
{
  const { page, ctx, errors } = await open(br, SIZES['desktop-1440'])
  const panel = panelOf(page)
  await openTab(page, none)
  // The tab's code loads when it is first opened.
  ok('no pages: a clear way to write the first one', await panel.getByRole('button', { name: 'Write the first page' }).waitFor({ timeout: 20000 }).then(() => true, () => false))
  await shot(page, 'pages-layout-empty')

  await openTab(page, one)
  ok('one page: the tab opens on the page itself', await panel.locator('[data-page-title]').first().isVisible())
  ok('one page without headings: no empty contents button', await panel.locator('[data-page-contents]').count() === 0)

  await openTab(page, many)
  const tree = panel.getByRole('tree', { name: 'Pages' })
  ok('many pages: the tab opens on a page, the list is one step back', (await panel.locator('[data-page-title]').first().isVisible()) && !(await tree.isVisible()))
  await showPageList(page)
  await sleep(600)
  ok('many pages: the list and a page are never on screen together', (await tree.isVisible()) && (await panel.locator('[data-page-title]').count()) === 0)
  ok('many pages: the count stands by the heading', /12/.test(await panel.getByRole('heading', { name: /^Pages/ }).innerText()))
  const heights = await tree.locator('[role=treeitem]').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))
  ok('list: a row is 36 px, and a long title takes a second line at most', heights.filter((h) => Math.abs(h - 36) <= 1).length >= 6 && heights.every((h) => h >= 35 && h <= 48), heights.join(','))
  const listBox = await tree.boundingBox()
  const panelBox = await panel.boundingBox()
  ok('list: the tree uses the width of the card', listBox.width >= panelBox.width - 40, `${listBox.width} of ${panelBox.width}`)
  ok('list: the right-to-left title starts where the others do', await (async () => {
    const a = await row(tree, ARABIC).locator('span[dir=auto]').boundingBox()
    const b = await row(tree, 'AVeryLongTitle').locator('span[dir=auto]').boundingBox()
    return Math.abs(a.x - b.x) <= 2
  })())
  ok('list: each row says when the page last changed', (await tree.locator('[role=treeitem] time').count()) === 12)
  await shot(page, 'pages-layout-list-narrow')

  // The keyboard: down the tree, Enter opens, back returns to the same row.
  await row(tree, LIFE).focus()
  await page.keyboard.press('ArrowDown')
  ok('keyboard: ↓ goes to the next row', await row(tree, PORTS).evaluate((el) => el === document.activeElement))
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await sleep(1200)
  ok('keyboard: Enter opens the page in place of the list', (await title(page)) === ARABIC && (await tree.count()) === 0)
  const crumbs = panel.getByRole('navigation', { name: 'Where this page is' })
  ok('page: the path shows where the page stands', (await crumbs.getByRole('link').allInnerTexts()).concat(await (async () => { if (!(await crumbs.locator('[data-crumb-fold]').count())) return []; await crumbs.locator('[data-crumb-fold]').click(); const t = await page.locator('[data-crumb-menu]').allInnerTexts(); await page.keyboard.press('Escape'); return t })()).some((t) => t.includes('Aleksei')))
  ok('page: the path ends with the page itself, which is not a link', (await crumbs.locator('[aria-current=page]').innerText()).includes(ARABIC) && (await crumbs.getByRole('link').allInnerTexts()).every((t) => !t.includes(ARABIC)))
  if (await crumbs.locator(`[data-crumb="${ports.id}"]`).count()) await crumbs.locator(`[data-crumb="${ports.id}"]`).click()
  else { await crumbs.locator('[data-crumb-fold]').click(); await page.locator(`[data-crumb-menu="${ports.id}"]`).click() }
  await sleep(1000)
  ok('path: a step of the path opens that page', (await title(page)) === PORTS)
  ok('page: the pages inside it are listed under its title', await panel.getByRole('region', { name: 'Pages inside this one' }).getByRole('button', { name: ARABIC }).isVisible())
  ok('page: and the next page is offered in the bar at the foot', await panel.getByRole('navigation', { name: 'Pages nearby' }).getByRole('button', { name: /Next page/ }).isVisible())
  await showPageList(page)
  await sleep(600)
  ok('back: the list returns', await tree.isVisible())
  ok('back: the page just left is where the keyboard is', await row(tree, PORTS).evaluate((el) => el === document.activeElement))
  ok('back: and it is the marked row', (await row(tree, PORTS).getAttribute('aria-selected')) === 'true')

  // Finding a page.
  await panel.getByRole('searchbox', { name: 'Find a page' }).fill('letter')
  await sleep(300)
  ok('find: only the pages with it in their title stay', (await tree.locator('[role=treeitem]').count()) === 3)
  await panel.getByRole('searchbox', { name: 'Find a page' }).fill('')
  await panel.getByRole('button', { name: 'Recently changed' }).click()
  await sleep(300)
  ok('recently changed: the list turns flat, the latest first', (await tree.locator('[role=treeitem]').first().innerText()).includes('Grandfather'))
  await panel.getByRole('button', { name: 'Recently changed' }).click()

  // The place is remembered.
  await row(tree, 'Letters from the front').click()
  await sleep(800)
  await openTab(page, many)
  ok('remembered: the card opens on the page it was left on', (await title(page)) === 'Letters from the front')
  ok('narrow: no horizontal scroll', await noSideScroll(page))
  const narrow = await column(page)
  ok('narrow: the text keeps inside its column', narrow.text <= narrow.column + 1 && narrow.column <= READING + 1, JSON.stringify(narrow))
  await shot(page, 'pages-layout-page-narrow')

  // Expanded: two panes.
  await panel.getByRole('button', { name: 'Expand' }).click()
  await sleep(900)
  ok('wide: the tree and the page stand side by side', (await tree.isVisible()) && (await panel.locator('[data-page-title]').first().isVisible()))
  ok('wide: no way back is needed', (await panel.getByRole('button', { name: 'All pages', exact: true }).count()) === 0)
  ok('wide: the open page is marked in the tree', (await row(tree, 'Letters from the front').getAttribute('aria-selected')) === 'true' && (await tree.locator('[aria-selected=true]').count()) === 1)
  await row(tree, LIFE).click()
  await sleep(1500)
  ok('wide: a click in the tree opens the page beside it', (await title(page)) === LIFE && (await row(tree, LIFE).getAttribute('aria-selected')) === 'true')
  const wide = await column(page)
  const paneW = await panel.locator('[data-page-column]').evaluate((el) => el.parentElement.getBoundingClientRect().width)
  ok('wide: the page keeps to a reading column, not the width of the card', wide.column <= READING + 1 && wide.text <= READING + 1 && paneW > READING + 100, `${JSON.stringify(wide)} in ${paneW}`)
  await panel.locator('[data-page-column]').evaluate((el) => el.closest('.overflow-auto').scrollBy(0, 2000))
  await sleep(300)
  ok('wide: a long page still keeps to its column further down', (await column(page)).text <= READING + 1)
  ok('wide: no horizontal scroll', await noSideScroll(page))
  await shot(page, 'pages-layout-wide')

  // Drag "Home" above "Letters from the front".
  const from = await row(tree, 'Home').boundingBox()
  const to = await row(tree, 'Letters from the front').boundingBox()
  await page.mouse.move(from.x + 120, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + 120, to.y + 4, { steps: 10 })
  await sleep(100)
  await page.mouse.up()
  await sleep(900)
  const top = (await pagesOf(many)).filter((p) => p.parentPageId === letters.parentPageId).sort((a, b) => a.position - b.position).map((p) => p.id)
  // Every page of the person stands inside its first page, so "the same level" is the pages next to Letters.
  ok('drag: a page dragged above another lands there', top.indexOf(home.id) === top.indexOf(letters.id) - 1, top.join(','))

  // The tree can be put away: the page gets the whole width and the way back.
  await panel.getByRole('button', { name: 'Hide the page list' }).click()
  await sleep(500)
  ok('rail hidden: one pane, with one way to bring the tree back', (await tree.count()) === 0 && (await panel.getByRole('button', { name: 'All pages', exact: true }).count()) === 0 && (await panel.getByRole('button', { name: 'Show the page list' }).isVisible()))
  ok('rail hidden: the text still keeps to its column', (await column(page)).column <= READING + 1)
  await panel.getByRole('button', { name: 'Show the page list' }).click()
  await sleep(400)
  ok('desktop: no errors on the page', !errors.length, errors.join(' | '))
  await ctx.close()
}

// A window of 914: folded is narrow, expanded has two panes. In Russian and German too.
for (const lang of ['en', 'ru', 'de']) {
  const { page, ctx, errors } = await open(br, { width: 914, height: 900 }, { lang })
  const panel = panelOf(page)
  await openTab(page, many)
  ok(`914 ${lang}: folded, one pane`, (await panel.getByRole('tree').count()) + (await panel.locator('[data-page-title]').count()) === 1)
  ok(`914 ${lang}: no horizontal scroll`, await noSideScroll(page))
  await panel.getByRole('button', { name: { en: 'Expand', ru: 'Развернуть', de: 'Aufklappen' }[lang], exact: true }).first().click()
  await sleep(900)
  const two = (await panel.getByRole('tree').count()) === 1 && (await panel.locator('[data-page-title]').count()) === 1
  ok(`914 ${lang}: expanded, two panes`, two)
  ok(`914 ${lang}: expanded, the column keeps its width`, two && (await column(page)).column <= READING + 1)
  ok(`914 ${lang}: expanded, no horizontal scroll`, await noSideScroll(page))
  await shot(page, `pages-layout-914-${lang}`)
  ok(`914 ${lang}: no errors`, !errors.length, errors.join(' | '))
  await ctx.close()
}

// Phone: rows a finger can hit, one pane, back and forth.
{
  const { page, ctx, errors } = await open(br, SIZES['phone-390'])
  const panel = panelOf(page)
  await openTab(page, many)
  const tree = panel.getByRole('tree', { name: 'Pages' })
  if (!(await tree.isVisible())) { await panel.getByRole('button', { name: 'All pages', exact: true }).tap(); await sleep(600) }
  const h = await row(tree, LIFE).evaluate((el) => el.getBoundingClientRect().height)
  ok('phone: rows are at least 44 px for a finger', h >= 43.5 && h <= 52, `${h}`)
  ok('phone: no horizontal scroll on the list', await noSideScroll(page))
  await row(tree, LONGWORD).locator('span[dir=auto]').tap()
  await sleep(1200)
  ok('phone: a tap opens the page', (await title(page)) === LONGWORD)
  ok('phone: no horizontal scroll on the page', await noSideScroll(page))
  await shot(page, 'pages-layout-phone-page')
  await panel.getByRole('button', { name: 'All pages', exact: true }).tap()
  await sleep(600)
  ok('phone: back to the list', await tree.isVisible())
  await shot(page, 'pages-layout-phone-list')
  ok('phone: no errors', !errors.length, errors.join(' | '))
  await ctx.close()
}

// Someone reading: the same layout, nothing to change.
{
  const r = await fetch(`${O}/api/v1/shares`, { method: 'POST', headers: { origin: O, cookie: COOKIE, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Pages layout' }) })
  const { token } = await r.json()
  const ctx = await br.newContext({ viewport: SIZES['desktop-1440'], locale: 'en-GB' })
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage()
  await page.goto(`${O}/share/${token}`)
  await page.evaluate(async (value) => fetch('/api/share', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: value }) }), token)
  await openTab(page, many)
  const panel = panelOf(page)
  const tree = panel.getByRole('tree', { name: 'Pages' })
  if (!(await tree.isVisible())) { await showPageList(page); await sleep(600) }
  ok('reader: the list of pages, as for the owner', await tree.isVisible())
  ok('reader: no way to add a page', (await panel.getByRole('button', { name: 'New page', exact: true }).count()) === 0)
  ok('reader: no row menus', (await tree.getByRole('button', { name: 'More' }).count()) === 0)
  await row(tree, LIFE).click()
  await sleep(1500)
  ok('reader: the page opens to read', (await panel.locator('[data-page-column]').count()) === 1 && (await panel.locator('[data-page-title]').count()) === 0)
  ok('reader: nothing to add at its end', (await panel.getByRole('button', { name: 'Add a page inside' }).count()) === 0)
  ok('reader: the column keeps its width', (await column(page)).column <= READING + 1)
  await shot(page, 'pages-layout-reader')
  await ctx.close()
}

for (const id of [none, one, many]) await api(`persons/${id}`, null, 'DELETE').catch(() => {})
await br.close()
finish()
