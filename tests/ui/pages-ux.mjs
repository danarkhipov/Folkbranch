// The Biography tab as the owner asked for it. A first page opens clean (no "‹ Pages / Biography" over its title); the "@" popup has
// a search and a face for each person; the pages inside a page stand in one folding row under its title and nothing is drawn
// below the text but a quiet bar with the page before and after; a dragged page keeps the spot where it was taken; the page's own
// menu (the same as the tree's) is never cut short, and "Move to another page" works and can be undone; pages can stand in the text
// (slash "Page" and "Link to page"), a page taken out of the text stays, a page that is gone leaves "Page not found" for the
// writer and nothing for a reader; a paragraph's marks (not checked, source) are in its menu, not in a bar at the foot; the title
// is the biggest thing on the page and is never underlined. Laptop, 914 and a phone; English, Russian, German.
import { readFileSync } from 'node:fs'
import { showPageList, browser, finish, ok, open, O, COOKIE, shot, sleep, SIZES } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const tr = (lang, key) => (lang === 'en' ? key : JSON.parse(readFileSync(new URL(`../../locales/${lang}.json`, import.meta.url), 'utf8'))[key] ?? key)
const person = async (givenName, surname = 'Uxcheck') => (await api('persons', { person: { givenName, surname, sex: 'M', living: false, birthDate: '1890' } })).id
const pagesOf = (id) => api(`persons/${id}/pages`)

// People for the "@" popup (the demo family is there too: the list is long enough to scroll).
const host = await person('Uxhost')
const single = await person('Uxsingle')
const belov = await person('Vladimir', 'Belov')
const belova = await person('Agafya', 'Belova')
await api(`persons/${host}`, { sources: [{ id: 'src1', title: 'Parish book', ref: '', page: '', url: '', reliability: 'copy' }] }, 'PATCH')

await api('pages', { personId: single, title: 'Only page', icon: '📖', markdown: 'Born in a village by the river.' })
// The first page of a person is their one root: every page made without a parent after it goes inside it.
const root = await api('pages', { personId: host, title: 'Biography', icon: '📖', markdown: 'First.' })
const home = await api('pages', { personId: host, title: 'Home', icon: '🏠', markdown: 'Where they lived.' })
const placedKid = await api('pages', { personId: host, title: 'In the text kid' })
const looseKid = await api('pages', { personId: host, title: 'Loose kid' })
await api(`pages/${root.id}`, { markdown: `# Big heading\n\nBorn in 1890. [не проверено](unverified:) [Parish book](source:src1)\n\nSecond paragraph.\n\n[In the text kid](page:${placedKid.id})\n\nLast paragraph.` }, 'PATCH')
await api(`pages/${placedKid.id}/move`, { parentPageId: root.id, position: 1 })
await api(`pages/${looseKid.id}/move`, { parentPageId: root.id, position: 2 })
const long = await api('pages', { personId: host, title: 'Long one', markdown: Array.from({ length: 40 }, (_, i) => `Paragraph ${i + 1}. ${'They lived in two rooms above the bakery. '.repeat(4)}`).join('\n\n') })
const trash = await api('pages', { personId: host, title: 'Trash me', icon: '✉️' })

const br = await browser()
// On a phone the list of pages is a sheet over the card, outside its box.
const panelOf = (page) => page.locator('aside.panel, [data-pages-sheet]')
const openTab = async (page, id, lang = 'en') => {
  await page.goto(`${O}/?p=${id}`)
  await panelOf(page).getByRole('tab', { name: new RegExp(`^${tr(lang, 'Biography')}$`) }).click({ timeout: 60000 })
  await sleep(1200)
}
/** The caret at the end of a paragraph (the End key only scrolls on a Mac). */
const toEnd = (loc) => loc.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r) })
const title = (page) => panelOf(page).locator('[data-page-title]').first().inputValue()
const row = (scope, t) => scope.locator('[role=treeitem]', { hasText: t }).first()
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)
const openPage = async (page, name) => {
  const panel = panelOf(page)
  const tree = panel.getByRole('tree')
  if (!(await tree.isVisible())) { await showPageList(page); await sleep(500) }
  await row(tree, name).click()
  await panel.locator('[data-page-title], .page-read').first().waitFor()
  await panel.locator('.bn-editor').first().waitFor()
  await page.waitForFunction((t) => document.querySelector('aside.panel [data-page-title]')?.value === t || !document.querySelector('aside.panel [data-page-title]'), name, { timeout: 8000 }).catch(() => {})
  await sleep(800)
}

// ---- A first page opens clean; a nested one has its path ------------------------------------------------------------
// A narrow card; a phone has one line for all of this instead (phone-card.mjs).
for (const [name, size] of [['laptop', SIZES['desktop-1440']], ['narrow', { width: 660, height: 900 }]]) {
  const { page, ctx, errors } = await open(br, size)
  const panel = panelOf(page)
  await openTab(page, single)
  ok(`${name} first page: the tab opens on the page`, await panel.locator('[data-page-title]').first().isVisible())
  ok(`${name} first page: no "Pages" back link and no path over the title`, (await panel.getByRole('button', { name: 'Pages', exact: true }).count()) === 0 && (await panel.getByRole('navigation', { name: 'Where this page is' }).getByRole('button').count()) === 0)
  ok(`${name} first page: nothing but a quiet list button over the title`, !(await panel.locator('[data-page-header]').innerText().catch(() => '')).trim())
  await openTab(page, host)
  ok(`${name} several pages: opens on a page too, not on the list`, await panel.locator('[data-page-title]').first().isVisible())
  await shot(page, `pages-ux-first-${name}`)
  await openPage(page, 'In the text kid')
  const crumbs = panel.getByRole('navigation', { name: 'Where this page is' })
  ok(`${name} nested page: the path leads to its parent, a link`, (await crumbs.getByRole('link').allInnerTexts()).some((x) => x.includes('Biography')))
  ok(`${name} nested page: and ends with the page itself, not a link`, (await crumbs.locator('[aria-current=page]').innerText()).includes('In the text kid') && (await crumbs.getByRole('link').allInnerTexts()).every((x) => !x.includes('In the text kid')))
  ok(`${name}: no errors`, !errors.length, errors.join(' | '))
  await ctx.close()
}

// ---- The title: biggest, never underlined ---------------------------------------------------------------------------
{
  const { page, ctx } = await open(br, SIZES['desktop-1440'])
  const panel = panelOf(page)
  await openTab(page, host)
  await openPage(page, 'Biography')
  const t = panel.locator('[data-page-title]').first()
  const size = (loc) => loc.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  const h1 = await size(panel.locator('.bn-block-content[data-content-type=heading] h1').first())
  const big = await size(t)
  ok('title: larger than a heading of the text', big > h1 + 4, `${big} against ${h1}`)
  const look = async () => t.evaluate((el) => { const s = getComputedStyle(el); return { line: s.textDecorationLine, border: s.borderBottomWidth, shadow: s.boxShadow, outline: s.outlineStyle === 'none' ? 'none' : `${s.outlineWidth} ${s.outlineStyle}`, bg: s.backgroundColor } })
  const rest = await look()
  await t.focus()
  const focused = await look()
  ok('title: no underline at rest or while typing', rest.line === 'none' && rest.border === '0px' && focused.line === 'none' && focused.border === '0px', JSON.stringify({ rest, focused }))
  ok('title: the focused title has no frame', focused.shadow === 'none' && focused.outline === 'none' && focused.bg === 'rgba(0, 0, 0, 0)', JSON.stringify(focused))
  await shot(page, 'pages-ux-title-focus')
  await ctx.close()
}

// ---- Under the title, and nothing under the text -------------------------------------------------------------------
for (const [name, size] of [['laptop', SIZES['desktop-1440']], ['914', { width: 914, height: 900 }], ['narrow', { width: 660, height: 900 }]]) {
  const { page, ctx } = await open(br, size)
  const panel = panelOf(page)
  await openTab(page, host)
  await openPage(page, 'Biography')
  const sub = panel.locator('[data-subpages]')
  const geo = await page.evaluate(() => {
    const q = (s) => document.querySelector(`aside.panel ${s}`)?.getBoundingClientRect()
    const area = document.querySelector('aside.panel [data-page-column]').closest('.\\@container\\/pages').getBoundingClientRect()
    return { title: q('[data-page-title]'), sub: q('[data-subpages]'), editor: q('.bn-editor'), bar: q('[data-page-neighbours]'), area }
  })
  ok(`${name}: the pages inside stand under the title and above the text`, geo.sub && geo.sub.top >= geo.title.bottom - 2 && geo.sub.bottom <= geo.editor.top + 2, JSON.stringify({ t: geo.title.bottom, s: geo.sub, e: geo.editor.top }))
  const chips = await sub.locator('[data-subpage]').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
  // Every other page of the person is inside the main page, so the row holds all of them: Home, the one in the text, Loose kid, Long one, Trash me.
  ok(`${name}: they are chips side by side (in rows), not a column`, chips.length === 5 && Math.abs(chips[0] - chips[1]) < 2 && new Set(chips.map((c) => Math.round(c))).size < chips.length, chips.join(','))
  ok(`${name}: the one the text carries is marked, and comes after the ones it does not`, !(await sub.locator('[data-subpage]').first().innerText()).includes('In the text kid') && (await sub.locator('[data-subpage]').last().innerText()).includes('In the text kid') && (await sub.locator('[data-subpage] svg[aria-label]').count()) === 1)
  ok(`${name}: one named button adds a page inside`, (await sub.getByRole('button', { name: 'New subpage', exact: true }).count()) === 1)
  ok(`${name}: no second "add a page inside" and no list of pages in the page body`, (await panel.locator('[data-page-column] [data-add-subpage], [data-page-column] button[aria-label="Add a page inside"]').count()) === 1 && (await panel.getByRole('region', { name: 'Pages inside this one' }).count()) === 1)
  ok(`${name}: the next-page bar is pinned to the foot of the page area`, geo.bar && Math.abs(geo.bar.bottom - geo.area.bottom) <= 1.5 && geo.bar.height <= 46, JSON.stringify({ bar: geo.bar, area: geo.area.bottom }))
  const toggle = sub.getByRole('button', { name: /Pages inside this one/ })
  ok(`${name}: the row is open while a page is not in the text`, (await toggle.getAttribute('aria-expanded')) === 'true')
  await toggle.click()
  await sleep(200)
  ok(`${name}: it folds`, (await sub.locator('[data-subpage]').count()) === 0)
  await openTab(page, host)
  await openPage(page, 'Biography')
  ok(`${name}: and stays folded when the page is opened again`, (await panel.locator('[data-subpages] [data-subpage]').count()) === 0)
  await panel.locator('[data-subpages]').getByRole('button', { name: /Pages inside this one/ }).click()
  await sleep(200)
  ok(`${name}: and opens again`, (await panel.locator('[data-subpages] [data-subpage]').count()) === 5)
  // A short page and a long one: the bar is at the foot either way.
  for (const [what, id] of [['short', 'Home'], ['long', 'Long one']]) {
    await openPage(page, id)
    const b = await page.evaluate(() => ({ bar: document.querySelector('aside.panel [data-page-neighbours]')?.getBoundingClientRect(), area: document.querySelector('aside.panel [data-page-column]').closest('.\\@container\\/pages').getBoundingClientRect() }))
    ok(`${name}: ${what} text: the bar stays at the foot`, b.bar && Math.abs(b.bar.bottom - b.area.bottom) <= 1.5, JSON.stringify(b.bar))
  }
  await openPage(page, 'Biography')
  ok(`${name}: no sideways scroll`, await noSideScroll(page))
  await shot(page, `pages-ux-subpages-${name}`)
  await ctx.close()
}

// ---- The "@" popup -------------------------------------------------------------------------------------------------
for (const [name, size] of [['laptop', SIZES['desktop-1440']], ['phone', SIZES['phone-390']]]) {
  const { page, ctx, errors } = await open(br, size)
  const panel = panelOf(page)
  await openTab(page, host)
  await openPage(page, 'Biography')
  const chipsOf = { agafya: await panel.locator('.mention-chip', { hasText: 'Agafya' }).count(), vlad: await panel.locator('.mention-chip', { hasText: 'Vladimir' }).count() }
  const text = panel.locator('.bn-editor p', { hasText: 'Last paragraph' })
  await text.scrollIntoViewIfNeeded()
  await sleep(300)
  await text.click({ timeout: 8000, force: true }).catch(async (e) => { await shot(page, `pages-ux-click-fail-${name}`); throw e })
  await toEnd(text)
  await page.keyboard.press('Enter')
  await page.keyboard.type('Hi @')
  const menu = page.locator('[data-mention-menu]')
  await menu.waitFor({ timeout: 5000 }).catch(async () => { await shot(page, `pages-ux-mention-fail-${name}`) })
  ok(`${name} @: the popup opens with a search field`, await menu.locator('[data-mention-search]').isVisible())
  const rows = menu.locator('[role=option]')
  ok(`${name} @: each row has a face, a name and years`, (await rows.count()) > 3 && (await rows.first().locator('img').count()) === 1 && (await rows.first().locator('[data-row-name]').innerText()).length > 1)
  const list = menu.locator('[role=listbox]')
  ok(`${name} @: a long list scrolls inside the popup`, await list.evaluate((el) => el.scrollHeight > el.clientHeight && ['auto', 'scroll'].includes(getComputedStyle(el).overflowY)))
  const box = await menu.boundingBox()
  ok(`${name} @: the popup stays inside the window`, box.x >= 0 && box.x + box.width <= size.width + 1 && box.y >= 0 && box.y + box.height <= size.height + 1, JSON.stringify(box))
  await shot(page, `pages-ux-mention-${name}`)
  await page.keyboard.type('belov')
  await sleep(400)
  ok(`${name} @: typing filters, case aside`, (await rows.count()) === 2 && (await menu.locator('[data-mention-search]').innerText()).includes('belov'))
  for (let i = 0; i < 5; i++) await page.keyboard.press('Backspace')
  await page.keyboard.type('VLAD belov')
  await sleep(400)
  ok(`${name} @: the words go in any order, and a part of a word is enough`, (await rows.count()) === 1 && (await rows.first().innerText()).includes('Vladimir'))
  for (let i = 0; i < 10; i++) await page.keyboard.press('Backspace')
  await page.keyboard.type('Белов')
  await sleep(400)
  ok(`${name} @: another alphabet finds the same people`, (await rows.count()) === 2)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await sleep(500)
  ok(`${name} @: the arrows and Enter put the person in the text`, (await panel.locator('.mention-chip', { hasText: 'Agafya' }).count()) === chipsOf.agafya + 1 && (await menu.count()) === 0)
  await page.keyboard.type(' @')
  await menu.waitFor()
  await page.keyboard.press('Escape')
  await sleep(300)
  ok(`${name} @: Escape closes it`, (await menu.count()) === 0)
  await page.keyboard.type('@Vladimir')
  await sleep(400)
  await menu.locator('[role=option]').first().click()
  await sleep(400)
  ok(`${name} @: a click on a row puts the person in too`, (await panel.locator('.mention-chip', { hasText: 'Vladimir' }).count()) === chipsOf.vlad + 1)
  ok(`${name} @: no errors`, !errors.length, errors.join(' | '))
  await ctx.close()
}

// ---- Dragging a page keeps the spot where it was taken -------------------------------------------------------------
{
  const { page, ctx } = await open(br, SIZES['desktop-1440'])
  const panel = panelOf(page)
  await openTab(page, host)
  await panel.getByRole('button', { name: 'Expand' }).click()
  await sleep(900)
  const tree = panel.getByRole('tree', { name: 'Pages' })
  const r = await row(tree, 'Long one').boundingBox()
  const gx = r.x + 70, gy = r.y + r.height / 2
  const ox = 70, oy = r.height / 2
  await page.mouse.move(gx, gy)
  await page.mouse.down()
  let worst = 0
  let first = null
  for (const [dx, dy] of [[0, 8], [10, 30], [80, 60], [200, 120], [260, -40], [40, 10]]) {
    await page.mouse.move(gx + dx, gy + dy, { steps: 3 })
    const g = await page.locator('[data-tree-ghost]').boundingBox()
    if (!g) { worst = 999; continue }
    first ??= g
    worst = Math.max(worst, Math.abs(g.x - (gx + dx - ox)), Math.abs(g.y - (gy + dy - oy)))
  }
  ok('drag: the lifted row follows the pointer by the offset it was taken at', worst <= 1.5, `off by ${worst}px`)
  ok('drag: and starts where the row stood, not at a corner', first && Math.abs(first.x - r.x) < 30 && Math.abs(first.y - r.y) < 40, JSON.stringify({ first, r }))
  ok('drag: with no entrance animation', await page.locator('[data-tree-ghost]').evaluate((el) => getComputedStyle(el).animationName === 'none'))
  await shot(page, 'pages-ux-drag')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await sleep(500)
  ok('drag: Escape lets go without moving the page', (await pagesOf(host)).find((p) => p.id === long.id).parentPageId === root.id)
  await ctx.close()
}

// ---- The page's menu: never cut, and "move to another page" works --------------------------------------------------
for (const [name, size, lang] of [['914 en', { width: 914, height: 900 }, 'en'], ['914 ru', { width: 914, height: 900 }, 'ru'], ['914 de', { width: 914, height: 900 }, 'de'], ['phone en', SIZES['phone-390'], 'en'], ['phone ru', SIZES['phone-390'], 'ru'], ['phone de', SIZES['phone-390'], 'de']]) {
  const { page, ctx, errors } = await open(br, size, { lang })
  const panel = panelOf(page)
  await openTab(page, host, lang)
  if (!(await panel.getByRole('tree').isVisible())) { await showPageList(page); await sleep(500) }
  const tree = panel.getByRole('tree')
  const more = row(tree, 'Long one').getByRole('button', { name: tr(lang, 'More') })
  await row(tree, 'Long one').hover()
  await more.click()
  const menu = page.locator('[data-page-menu-content]')
  await menu.waitFor()
  const cut = await menu.locator('button span').evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1 || getComputedStyle(el).textOverflow === 'ellipsis').map((el) => el.textContent))
  ok(`${name}: no menu line is cut`, cut.length === 0, cut.join(' | '))
  const mb = await menu.boundingBox()
  ok(`${name}: the menu stays inside the window`, mb.x >= 0 && mb.x + mb.width <= size.width + 1 && mb.y >= -1 && mb.y + mb.height <= size.height + 1, JSON.stringify(mb))
  // The last row by position: on a wide screen its name also holds the shortcut ("Delete Del").
  const lastAction = menu.locator('[data-kit="menu-item"]').filter({ hasText: tr(lang, 'Delete') }).last()
  await lastAction.scrollIntoViewIfNeeded()
  const lastBox = await lastAction.boundingBox()
  ok(`${name}: the last menu action can be reached`, lastBox && lastBox.y >= 0 && lastBox.y + lastBox.height <= size.height + 1, JSON.stringify(lastBox))
  await shot(page, `pages-ux-menu-${name.replace(' ', '-')}`)
  await menu.getByRole('button', { name: tr(lang, 'Move to another page…') }).click()
  const find = menu.getByRole('searchbox', { name: tr(lang, 'Find a page') })
  ok(`${name}: moving offers a list with a search`, await find.isVisible())
  const listed = await menu.locator('[data-move-target]').allInnerTexts()
  ok(`${name}: the list leaves out the page itself and what is under it`, !listed.some((x) => x.includes('Long one')))
  ok(`${name}: and none of its lines is cut`, (await menu.locator('[data-move-target] span').evaluateAll((els) => els.every((el) => el.scrollWidth <= el.clientWidth + 1))))
  await find.fill('hom')
  await sleep(200)
  ok(`${name}: the search narrows the list`, (await menu.locator('[data-move-target]').count()) <= 2)
  await menu.locator('[data-move-target]', { hasText: 'Home' }).first().click()
  await sleep(1200)
  const moved = (await pagesOf(host)).find((p) => p.id === long.id)
  ok(`${name}: the move is saved`, moved.parentPageId === home.id, String(moved.parentPageId))
  const [last] = await api('history?limit=1')
  await api(`history/${last.id}/undo`, {})
  await sleep(300)
  ok(`${name}: and it can be undone from the history`, (await pagesOf(host)).find((p) => p.id === long.id).parentPageId === root.id)
  ok(`${name}: no errors`, !errors.length, errors.join(' | '))
  await ctx.close()
}

// ---- The open page's own menu, its icon, pages in the text, marks ---------------------------------------------------
{
  const { page, ctx, errors } = await open(br, SIZES['desktop-1440'])
  const panel = panelOf(page)
  await openTab(page, host)
  await openPage(page, 'Trash me')
  const head = panel.locator('[data-page-head]')
  ok('page menu: the icon stands in the title line', (await head.locator('[data-page-icon] svg[data-icon="mail"]').count()) === 1)
  await head.locator('[data-page-menu]').click()
  const menu = page.locator('[data-page-menu-content]')
  await menu.getByRole('button', { name: 'Rename' }).click()
  await sleep(300)
  ok('page menu: Rename puts the cursor in the title', await panel.locator('[data-page-title]').evaluate((el) => el === document.activeElement))
  await head.locator('[data-page-icon]').click()
  await page.getByRole('radiogroup', { name: 'Icon' }).getByRole('radio', { name: 'medal' }).click()
  await sleep(1000)
  ok('page menu: the icon picker of the title line changes the icon', (await pagesOf(host)).find((p) => p.id === trash.id).icon.includes('medal'))
  await head.locator('[data-page-menu]').click()
  await menu.getByRole('button', { name: 'Change icon' }).click()
  await menu.getByRole('radio', { name: 'award' }).click()
  await sleep(1000)
  ok('page menu: Change icon offers the same choice', (await pagesOf(host)).find((p) => p.id === trash.id).icon.includes('award'))
  await head.locator('[data-page-menu]').click()
  await menu.getByRole('button', { name: 'Move to another page…' }).click()
  ok('page menu: the main page is at the head of the list, and no "Top level" line', (await menu.locator('[data-move-target]').first().innerText()).includes('Biography') && (await menu.getByText('Top level').count()) === 0)
  ok('page menu: it is already inside the main page, so that line cannot be chosen', await menu.locator('[data-move-target]', { hasText: 'Biography' }).first().isDisabled())
  await menu.locator('[data-move-target]', { hasText: 'Home' }).first().click()
  await sleep(1000)
  ok('page menu: Move to another page works from the page too', (await pagesOf(host)).find((p) => p.id === trash.id).parentPageId === home.id)
  await head.locator('[data-page-menu]').click()
  await menu.getByRole('button', { name: /^Delete/ }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await sleep(1000)
  ok('page menu: Delete removes the page', !(await pagesOf(host)).some((p) => p.id === trash.id))

  // Pages in the text.
  await openPage(page, 'Biography')
  ok('in text: an old page keeps its mark and source', (await panel.locator('.mark-chip.unverified').count()) === 1 && (await panel.locator('[data-citation]').count()) === 1)
  ok('in text: the page link shows the live title and icon', (await panel.locator('[data-page-link]').innerText()).includes('In the text kid'))
  ok('in text: no bar of marks at the foot of the page', (await panel.getByText('Mark the paragraph').count()) === 0 && (await panel.locator('[data-page-column] .sticky.bottom-0').count()) === 0)
  const idsBefore = new Set((await pagesOf(host)).map((p) => p.id))
  const kidsBefore = idsBefore.size
  await panel.locator('.bn-editor p', { hasText: 'Last paragraph' }).click({ timeout: 8000 }).catch(async (e) => { await shot(page, 'pages-ux-click-fail-text'); throw e })
  await toEnd(panel.locator('.bn-editor p', { hasText: 'Last paragraph' }))
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  await page.locator('.bn-suggestion-menu-item', { hasText: /^Page$/ }).first().click()
  await sleep(1500)
  const after = await pagesOf(host)
  const made = after.find((p) => p.parentPageId === root.id && !idsBefore.has(p.id))
  ok('in text: "Page" makes a page inside this one', after.length === kidsBefore + 1 && !!made)
  ok('in text: and puts it in the text', made && (await panel.locator(`[data-page-link="${made.id}"]`).count()) === 1)
  ok('in text: it stays on this page', (await title(page)) === 'Biography')
  await page.keyboard.type('x')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/Link to')
  await page.locator('.bn-suggestion-menu-item', { hasText: /Link to page/ }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByPlaceholder('Find a page').fill('Long')
  await dialog.locator('[cmdk-item]', { hasText: 'Long one' }).first().click()
  await sleep(1200)
  ok('in text: "Link to page" puts a link to an existing page', (await panel.locator(`[data-page-link="${long.id}"]`).count()) === 1)
  // Take a link out of the text: the page stays.
  const link = panel.locator(`[data-page-link="${placedKid.id}"]`)
  await link.hover()
  await panel.locator('.bn-side-menu [draggable=true]').first().click()
  await page.locator('.bn-drag-handle-menu').getByText('Delete', { exact: true }).click()
  await sleep(1500)
  ok('in text: taking the block out leaves the page', (await pagesOf(host)).some((p) => p.id === placedKid.id) && (await panel.locator(`[data-page-link="${placedKid.id}"]`).count()) === 0)
  ok('in text: and it is listed under the title as one the text does not carry', (await panel.locator(`[data-subpages] [data-subpage="${placedKid.id}"]`).count()) === 1 && (await panel.locator(`[data-subpages] [data-subpage="${placedKid.id}"] svg[aria-label]`).count()) === 0)

  // Marks in the paragraph's menu.
  const para = panel.locator('.bn-editor p', { hasText: 'Second paragraph' })
  await para.hover()
  await panel.locator('.bn-side-menu [draggable=true]').first().click()
  const bm = page.locator('.bn-drag-handle-menu')
  await bm.getByText('Unverified', { exact: true }).waitFor({ timeout: 5000 }).catch(() => {})
  ok('marks: the paragraph menu has Unverified and Source', (await bm.getByText('Unverified', { exact: true }).count()) === 1 && (await bm.getByText('Source…', { exact: true }).count()) === 1)
  await shot(page, 'pages-ux-block-menu')
  await bm.getByText('Unverified', { exact: true }).click()
  await sleep(2500)
  ok('marks: marking shows the sign in the paragraph', (await panel.locator('.mark-chip.unverified').count()) === 2)
  await para.hover()
  await panel.locator('.bn-side-menu [draggable=true]').first().click()
  await bm.getByText('Unverified', { exact: true }).click()
  await sleep(2500)
  ok('marks: choosing it again takes it off', (await panel.locator('.mark-chip.unverified').count()) === 1)
  await para.hover()
  await panel.locator('.bn-side-menu [draggable=true]').first().click()
  await bm.getByText('Source…', { exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Parish book' }).click()
  await sleep(2500)
  ok('marks: a source is added to the paragraph', (await panel.locator('[data-citation]').count()) === 2)
  await para.hover()
  await panel.locator('.bn-side-menu [draggable=true]').first().click()
  await bm.getByText('Remove source').waitFor({ timeout: 5000 }).catch(() => {})
  ok('marks: with a source, the menu lets you edit and remove it', (await bm.getByText('Source…', { exact: true }).count()) === 1 && (await bm.getByText('Remove source').count()) === 1)
  await bm.getByText('Remove source').click()
  await sleep(2500)
  ok('marks: the source can be taken off', (await panel.locator('[data-citation]').count()) === 1)
  await para.click()
  await page.keyboard.type(' /')
  await page.locator('.bn-suggestion-menu-item').first().waitFor({ timeout: 5000 })
  ok('marks: the slash menu is for new elements: neither "Mark as unverified" nor "Add source…" is in it', (await page.locator('.bn-suggestion-menu-item', { hasText: /Mark as unverified|Add source|Edit source|Remove source/ }).count()) === 0)
  await page.keyboard.type('unver')
  await sleep(300)
  ok('marks: and searching for them there finds nothing', (await page.locator('.bn-suggestion-menu-item', { hasText: /unverified/i }).count()) === 0)
  // Take the typed characters back (Escape could close the whole card once the menu has closed itself on no match).
  for (let i = 0; i < ' /unver'.length; i++) await page.keyboard.press('Backspace')
  await sleep(2500)
  // Both paragraph marks live in the overflow menu.
  await para.dblclick()
  const bar = page.locator('.bn-formatting-toolbar')
  await bar.waitFor({ timeout: 5000 })
  // The bar is wider than the card: a button past its edge cannot be pressed with a mouse (a test's click scrolls the card
  // to it, which a person cannot, and then the bar moves under the pointer).
  const past = await bar.evaluate((el) => { const card = el.closest('aside.panel').getBoundingClientRect(); return [...el.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.left < card.left - 1 || r.right > Math.min(card.right, innerWidth) + 1 }).map((b) => b.getAttribute('aria-label') ?? b.textContent) })
  ok('marks: every button of that bar stands inside the card', past.length === 0, past.join(' | '))
  await shot(page, 'pages-ux-selection-bar')
  await bar.locator('[data-editor-more]').click()
  await page.locator('.editor-more [data-block-action=unverified]').click()
  await sleep(2500)
  ok('marks: the bar toggles it: the sign is in the paragraph', (await panel.locator('.mark-chip.unverified').count()) === 2)
  ok('marks: and the card did not slide sideways', (await panel.evaluate((el) => el.scrollLeft)) === 0)
  await para.dblclick()
  await bar.waitFor({ timeout: 5000 })
  await bar.locator('[data-editor-more]').click()
  const markItem = page.locator('.editor-more [data-block-action=unverified]')
  ok('marks: and the menu shows it checked', await markItem.getAttribute('aria-checked') === 'true')
  await markItem.click()
  await sleep(2500)
  ok('marks: choosing it again takes it off', (await panel.locator('.mark-chip.unverified').count()) === 1)
  await shot(page, 'pages-ux-in-text')

  // A page that is gone.
  await api(`pages/${placedKid.id}`, null, 'DELETE')
  await api(`pages/${made.id}`, null, 'DELETE')
  await openTab(page, host)
  await openPage(page, 'Biography')
  ok('gone: the writer sees "Page not found" in place of the page', (await panel.locator('[data-page-link-missing]').count()) >= 1 && (await panel.getByText('Page not found').count()) >= 1)
  await shot(page, 'pages-ux-missing')
  ok('gone: no errors', !errors.length, errors.join(' | '))
  await ctx.close()
}

// ---- Someone reading -----------------------------------------------------------------------------------------------
{
  const share = await (await fetch(`${O}/api/v1/shares`, { method: 'POST', headers: { origin: O, cookie: COOKIE, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Pages ux' }) })).json()
  const ctx = await br.newContext({ viewport: SIZES['desktop-1440'], locale: 'en-GB' })
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage()
  await page.goto(`${O}/share/${share.token}`)
  await page.evaluate(async (value) => fetch('/api/share', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: value }) }), share.token)
  await openTab(page, host)
  const panel = panelOf(page)
  await openPage(page, 'Biography')
  ok('reader: the title is read, with the icon', (await panel.locator('[data-page-head]').innerText()).includes('Biography') && (await panel.locator('[data-page-title]').count()) === 0)
  ok('reader: no page menu, no icon picker, no + chip', (await panel.locator('[data-page-menu], [data-page-icon]').count()) === 0 && (await panel.locator('[data-add-subpage]').count()) === 0)
  ok('reader: the pages inside are there to open', (await panel.locator('[data-subpages] [data-subpage]').count()) >= 1)
  ok('reader: a page that is gone leaves nothing', (await panel.getByText('Page not found').count()) === 0)
  ok('reader: the marks are seen, with no menu to change them', (await panel.locator('.mark-chip.unverified').count()) === 1 && (await panel.locator('.bn-side-menu').count()) === 0)
  await shot(page, 'pages-ux-reader')
  await ctx.close()
}

for (const id of [host, single, belov, belova]) await api(`persons/${id}`, null, 'DELETE').catch(() => {})
await br.close()
finish()
