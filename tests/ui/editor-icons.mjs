// The owner's rule: the whole app draws its icons from one set, Lucide. The page editor's own popups (BlockNote's formatting
// toolbar, side menu, slash menu, block type select, colour picker, link toolbar, table handles, drag-handle menu) used to draw
// react-icons glyphs. Every svg inside the editor's UI must now be a Lucide icon (lucide-react gives them the class "lucide").
// Opened at 914 and at a phone's 390; the toolbar still fits the screen.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const id = (await api('persons', { person: { givenName: 'Iconed', surname: 'Editorcheck', sex: 'M', living: false, birthDate: '1890' } })).id
const t = (text) => [{ type: 'text', text, styles: {} }]
const cell = (text) => ({ type: 'tableCell', content: t(text), props: {} })
const PIXEL = '/icon.svg'
await api('pages', { personId: id, title: 'Biography', content: [
  { type: 'paragraph', content: t('Born in a village by the river.') },
  { type: 'paragraph', content: t('Second paragraph, with some words in it.') },
  { type: 'table', content: { type: 'tableContent', rows: [{ cells: [cell('Year'), cell('Place')] }, { cells: [cell('1890'), cell('Village')] }] } },
  { type: 'image', props: { url: PIXEL, name: 'dot.png', caption: '', showPreview: true, previewWidth: 200 } },
  { type: 'image', props: { url: '', name: '', caption: '' } },
  { type: 'file', props: { url: '/icon.svg', name: 'letter.pdf', caption: '' } },
  { type: 'audio', props: { url: '', name: '', caption: '' } },
  { type: 'paragraph', content: t('Last paragraph.') },
] })

/** Every svg that belongs to the editor's own UI (the page itself, popups and menus) and is not a Lucide icon. */
const strangers = (page) => page.evaluate(() => [...document.querySelectorAll('svg')]
  .filter((s) => s.closest('[class*="bn-"], [class*="mantine-"]'))
  .filter((s) => !/\blucide\b/.test(s.getAttribute('class') ?? ''))
  .map((s) => `${s.closest('[data-test]')?.getAttribute('data-test') ?? s.parentElement?.className ?? '?'}: ${s.outerHTML.slice(0, 90)}`))

const br = await browser()
// Narrower than this the handle gives way to the bar over the keyboard (phone-card.mjs).
for (const [name, size] of [['914', { width: 914, height: 900 }], ['660', { width: 660, height: 844 }]]) {
  const { page, errors } = await open(br, size)
  const panel = page.locator('aside.panel')
  await page.goto(`${O}/?p=${id}`)
  await panel.getByRole('tab', { name: /^(Biography|Биография)$/ }).click({ timeout: 60000 })
  const tree = panel.getByRole('tree')
  await sleep(1200)
  if (await tree.count() && !(await tree.isVisible())) await panel.getByRole('button', { name: 'All pages', exact: true }).click()
  await panel.locator('.bn-editor').first().waitFor({ timeout: 20000 })
  await sleep(800)
  const para = panel.locator('.bn-editor p', { hasText: 'Second paragraph' })
  /** Closes whatever popup is open without Escape, which would close the whole card. */
  const calm = async () => { await panel.locator('.bn-editor p').first().click({ position: { x: 4, y: 4 } }).catch(() => {}); await sleep(300) }
  const selectText = async () => {
    await para.click()
    await para.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r) })
    await page.keyboard.press('Shift+ArrowRight').catch(() => {})
    await page.locator('.bn-formatting-toolbar').waitFor({ timeout: 8000 })
    await sleep(300)
  }
  const check = async (label) => { const bad = await strangers(page); ok(`${name}: ${label}: every icon is Lucide`, bad.length === 0, bad.slice(0, 4).join(' | ')) }

  // Side menu: the add button and the drag handle, then the handle's menu (with the colours submenu).
  await para.hover()
  await sleep(500)
  const side = page.locator('.bn-side-menu')
  await side.waitFor({ timeout: 8000 })
  ok(`${name}: the side menu shows Lucide icons`, (await side.locator('svg.lucide').count()) === 2, String(await side.locator('svg').count()))
  await check('side menu')
  await shot(page, `editor-icons-side-${name}`)
  await side.locator('[draggable=true]').first().click()
  await page.locator('.bn-drag-handle-menu').waitFor({ timeout: 5000 })
  await page.locator('.bn-drag-handle-menu').getByText(/^(Color|Цвет)$/).hover().catch(() => {})
  await sleep(500)
  await check('drag handle menu with colours')
  await shot(page, `editor-icons-handle-${name}`)
  await calm()

  // Formatting toolbar: select the paragraph's text.
  await para.click()
  await para.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r) })
  await page.keyboard.press('Shift+ArrowRight').catch(() => {})
  await page.locator('.bn-formatting-toolbar').waitFor({ timeout: 8000 })
  await sleep(500)
  const bar = page.locator('.bn-formatting-toolbar')
  // Alignment and strike now live in More. Check both groups, including the buttons that open them.
  const icons = bar.locator('button svg.lucide')
  ok(`${name}: every toolbar button has its icon`, await icons.count() === 7 &&
    await bar.locator('button:not([data-test=colors]):not(:has(svg.lucide))').count() === 0 &&
    await bar.locator('[data-test=colors] .bn-color-icon').innerText() === 'A')
  await bar.locator('[data-editor-more]').click()
  const more = page.locator('.editor-more')
  await more.waitFor()
  ok(`${name}: alignment and strike have icons in More`, await more.locator('.bn-toolbar button svg.lucide').count() === 5)
  await check('formatting overflow')
  await page.keyboard.press('Escape')
  await more.waitFor({ state: 'hidden' })
  await selectText()
  await check('formatting toolbar')
  // Wider than a phone, the strip scrolls sideways inside its own frame; the frame must fit the screen.
  const fit = await bar.evaluate((el, w) => {
    let node = el
    while (node && node !== document.body) {
      const r = node.getBoundingClientRect()
      const scrolls = /(auto|scroll)/.test(getComputedStyle(node).overflowX)
      if (r.width <= w + 1 && r.left >= -1 && r.right <= w + 1 && (node === el || scrolls || node.scrollWidth <= w + 1)) return { ok: true, node: node.className, left: r.left, right: r.right, scroll: el.scrollWidth }
      node = node.parentElement
    }
    const r = el.getBoundingClientRect()
    return { ok: false, left: r.left, right: r.right }
  }, size.width)
  ok(`${name}: the toolbar fits the screen`, fit.ok, JSON.stringify(fit))
  await shot(page, `editor-icons-toolbar-${name}`)
  // Block type select.
  await bar.locator('button', { hasText: /Text|Текст|Texto/ }).first().click().catch(() => {})
  await sleep(500)
  ok(`${name}: the block type list is open`, (await page.locator('[data-block-types] [role=listbox]').count()) > 0)
  await check('block type select')
  await shot(page, `editor-icons-blocktype-${name}`)
  await calm()
  // Colour picker (the toolbar is brought back first: a popup closing can drop the selection).
  await selectText()
  await bar.locator('[data-test=colors]').click({ timeout: 15000 })
  await sleep(500)
  await page.locator('.bn-color-picker-dropdown').waitFor()
  await check('colour picker')
  await shot(page, `editor-icons-colors-${name}`)
  await page.keyboard.press('Escape')
  await calm()
  // Link: the editing form.
  await selectText()
  await bar.locator('[data-test=createLink]').click().catch(() => {})
  await sleep(500)
  await check('link form')
  await page.keyboard.press('Escape')
  await calm()

  // An image selected: the file buttons of the toolbar.
  const img = panel.locator('.bn-editor .bn-visual-media-wrapper, .bn-editor img').first()
  if (await img.count()) {
    await img.click().catch(() => {})
    await sleep(700)
    await check('file toolbar')
    await shot(page, `editor-icons-file-${name}`)
    await calm()
  } else ok(`${name}: the page has a picture`, false)

  await check('the empty picture, file and audio blocks')
  await shot(page, `editor-icons-blocks-${name}`)
  // Slash menu.
  await panel.locator('.bn-editor p', { hasText: 'Last paragraph' }).click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  await page.locator('.bn-suggestion-menu-item').first().waitFor({ timeout: 8000 })
  await sleep(500)
  const items = page.locator('.bn-suggestion-menu-item')
  const nItems = await items.count()
  ok(`${name}: the slash menu lists the default and the app's own items, each with a Lucide icon`, nItems >= 20 && await items.evaluateAll(rows => rows.every(row => row.firstElementChild?.matches('svg.lucide'))), `${nItems} items, ${await page.locator('.bn-suggestion-menu-item svg.lucide').count()} icons`)
  await check('slash menu')
  await shot(page, `editor-icons-slash-${name}`)
  await calm()
  await page.keyboard.press('Backspace')

  // The table: its handles and their menus.
  const cell = panel.locator('.bn-editor td, .bn-editor th').first()
  if (await cell.count()) {
    await cell.hover()
    await sleep(600)
    await check('table handles')
    const handle = page.locator('[data-test=tableHandle]').first()
    if (await handle.count()) { await handle.click({ timeout: 5000 }).catch(() => {}); await sleep(400); await check('table handle menu'); await shot(page, `editor-icons-table-${name}`); await calm() }
    const cellHandle = page.locator('[data-test=tableCellHandle]').first()
    if (await cellHandle.count()) { await cellHandle.click({ timeout: 5000 }).catch(() => {}); await sleep(400); await check('table cell menu'); await calm() }
  } else ok(`${name}: the page has a table`, false)

  ok(`${name}: no errors in the page`, errors.length === 0, errors.join(' | '))
  await page.context().close()
}
await api(`persons/${id}`, null, 'DELETE').catch(() => {})
await br.close()
finish()
