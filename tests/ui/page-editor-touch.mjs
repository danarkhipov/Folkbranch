// The page editor on an iPad, in Safari's engine (Playwright WebKit, touch, iPad sizes upright and on its side):
//   - the "+" of the page list offers "New page" and "New subpage", and the subpage is made inside the open page;
//   - a block's menu (its drag handle) turns a paragraph into a heading, and its order is Notion's: turn into, colour, duplicate, …, delete last;
//   - a word selected and made bold from the bar over the selection;
//   - with the on-screen keyboard up (emulated: visualViewport made shorter, the way iPadOS does it), the bar of buttons stands in one
//     row right over the keyboard, a button of it keeps the selection, and the caret of the line being typed stays above the bar.
// The keyboard itself cannot be shown by a test: a grey box is drawn where it would be, for the screenshots only. Real touches and the
// real keyboard of an iPad are for a person to check.
import { webkit } from 'playwright-core'
import { showPageList, finish, ok, O, COOKIE, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const t = (text) => [{ type: 'text', text, styles: {} }]
const LINES = Array.from({ length: 28 }, (_, i) => ({ type: 'paragraph', content: t(`Line ${i + 1}: Natalia was born in Magadan and worked as a cook at the fish base for many years.`) }))
const KEYBOARD = { '820x1180': 420, '1180x820': 400 }

const br = await webkit.launch({ headless: true })
for (const [width, height] of [[820, 1180], [1180, 820]]) {
  const size = `${width}x${height}`
  const id = (await api('persons', { person: { givenName: 'Touch', surname: `Editor${width}`, sex: 'F', living: false, birthDate: '1950' } })).id
  const main = await api('pages', { personId: id, title: 'Biography' })
  await api(`pages/${main.id}`, { content: [{ type: 'paragraph', content: t('First paragraph to turn into a heading') }, { type: 'paragraph', content: t('Make this word bold please') }, ...LINES] }, 'PATCH')
  const kid = await api('pages', { personId: id, title: 'Childhood', parentPageId: main.id })

  const ctx = await br.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(O, COOKIE))
  await ctx.addInitScript(() => {
    try { localStorage.setItem('folkbranch-tour', '1') } catch {}
    // An iPad has five touch points; Playwright's WebKit reports none, and BlockNote asks for them before it moves its bar over the keyboard.
    Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5, configurable: true })
    // The on-screen keyboard, the way iPadOS shows it to a page: the layout stays, visualViewport gets shorter.
    let cover = 0
    const fake = new EventTarget()
    Object.defineProperties(fake, {
      width: { get: () => window.innerWidth }, height: { get: () => window.innerHeight - cover },
      offsetTop: { get: () => 0 }, offsetLeft: { get: () => 0 }, pageTop: { get: () => window.scrollY }, pageLeft: { get: () => window.scrollX }, scale: { get: () => 1 },
    })
    Object.defineProperty(window, 'visualViewport', { get: () => fake, configurable: true })
    window.__keyboard = (h) => {
      cover = h
      fake.dispatchEvent(new Event('resize'))
      let box = document.getElementById('__kb')
      if (!h) { box?.remove(); return }
      if (!box) { box = document.createElement('div'); box.id = '__kb'; document.documentElement.appendChild(box) }
      box.style.cssText = `position:fixed;left:0;right:0;bottom:0;height:${h}px;background:#3a3a3c;z-index:2147483647;pointer-events:none;opacity:.92`
    }
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)))
  const panel = page.locator('aside.panel')
  const openBiography = async () => {
    await page.goto(`${O}/?p=${id}`)
    await panel.getByRole('tab', { name: /^(Biography|Биография)$/ }).click({ timeout: 60000 })
    await panel.locator('.bn-editor').first().waitFor({ timeout: 30000 })
    await sleep(1200)
  }
  const showList = async () => {
    const plus = panel.locator('[data-new-page], button[aria-label="New page"]').first()
    if (!(await plus.isVisible().catch(() => false))) await showPageList(page)
    await plus.waitFor({ timeout: 5000 })
    return plus
  }

  // ---- 1. "+": New page / New subpage, with the subpage open.
  await openBiography()
  await showList()
  await panel.locator(`[data-tree-row="${kid.id}"]`).click()
  await sleep(1200)
  const plus = await showList()
  await shot(page, `pe-touch-${size}-1-list`)
  await plus.click()
  const menu = page.locator('[data-new-page-menu]')
  await menu.waitFor({ timeout: 5000 }).catch(() => {})
  const items = await menu.getByRole('menuitem').allInnerTexts().catch(() => [])
  ok(`${size}: "+" opens a menu with "New page" and "New subpage"`, items.length === 2 && /New page/.test(items[0]) && /New subpage/.test(items[1]) && /Childhood/.test(items[1]), JSON.stringify(items))
  await shot(page, `pe-touch-${size}-2-plus-menu`)
  const before = (await api(`persons/${id}/pages`)).length
  await menu.getByRole('menuitem', { name: /New subpage/ }).click()
  await sleep(1500)
  const after = await api(`persons/${id}/pages`)
  const made = after.find((p) => p.id !== main.id && p.id !== kid.id)
  ok(`${size}: "New subpage" makes a page inside the open page`, after.length === before + 1 && made?.parentPageId === kid.id, `${before} → ${after.length}, parent ${made?.parentPageId}`)
  ok(`${size}: and the cursor is in its title`, await page.evaluate(() => document.activeElement?.hasAttribute('data-page-title')))
  await shot(page, `pe-touch-${size}-3-new-subpage`)

  // ---- 2. The block's menu: turn a paragraph into a heading.
  await openBiography()
  await showList()
  await panel.locator(`[data-tree-row="${main.id}"]`).click()
  await sleep(1200)
  if (await panel.locator('[data-pages-overview] [role=tree]').isVisible().catch(() => false) && !(await panel.locator('.bn-editor').isVisible())) await panel.locator(`[data-tree-row="${main.id}"]`).click()
  const first = panel.locator('.bn-editor .bn-block-outer').first()
  await first.locator('.bn-inline-content').click()
  await first.hover()
  await sleep(400)
  const handle = page.locator('.bn-side-menu [draggable="true"], .bn-side-menu button[data-test=dragHandle]').first()
  const hb = await handle.boundingBox().catch(() => null)
  const tb = await first.locator('.bn-inline-content').boundingBox()
  ok(`${size}: the drag handle stands in the margin, not over the text`, !!hb && !!tb && hb.x + hb.width <= tb.x + 1, JSON.stringify({ handleRight: hb && hb.x + hb.width, textLeft: tb?.x }))
  // A tap on the handle (WebKit with touch: Playwright's click is a tap).
  if (hb) await page.mouse.click(hb.x + hb.width / 2, hb.y + hb.height / 2)
  await sleep(300)
  if (!(await page.locator('.bn-drag-handle-menu').isVisible().catch(() => false))) await handle.tap().catch(() => {})
  const bm = page.locator('.bn-drag-handle-menu')
  await bm.waitFor({ timeout: 5000 }).catch(() => {})
  const order = await bm.evaluate((el) => [...el.querySelectorAll('[data-block-action], .bn-menu-item')].map((e) => e.getAttribute('data-block-action') ?? e.querySelector('[data-block-action]')?.getAttribute('data-block-action') ?? e.textContent?.trim())).catch(() => [])
  const want = ['turn-into', 'Color', 'duplicate', 'unverified', 'source', 'delete']
  const seen = order.filter((x, i) => order.indexOf(x) === i)
  ok(`${size}: block menu reads: turn into, colour, duplicate, unverified, source, delete`, want.every((w) => seen.includes(w)) && seen.indexOf('turn-into') === 0 && seen.at(-1) === 'delete', JSON.stringify(seen))
  await shot(page, `pe-touch-${size}-4-block-menu`)
  await bm.locator('[data-block-action=turn-into]').first().hover()
  await bm.locator('[data-block-action=turn-into]').first().click().catch(() => {})
  const sub = page.locator('.bn-turn-into')
  await sub.waitFor({ timeout: 5000 }).catch(() => {})
  ok(`${size}: "Turn into" lists text, three headings, lists, to-do, toggle, quote, code`, (await sub.locator('[data-turn-into-kind]').count()) === 10)
  await shot(page, `pe-touch-${size}-5-turn-into`)
  await sub.locator('[data-turn-into-kind=heading]').click()
  await sleep(500)
  ok(`${size}: the paragraph is a heading now`, (await panel.locator('.bn-editor .bn-block-outer').first().locator('[data-content-type=heading]:not([data-level="2"]):not([data-level="3"])').count()) === 1)

  // ---- 3. Select a word, make it bold from the bar over the selection.
  await page.keyboard.press('Escape').catch(() => {})
  const second = panel.locator('.bn-editor .bn-block-outer').nth(1).locator('.bn-inline-content')
  await second.dblclick()
  await sleep(500)
  const bar = page.locator('.bn-formatting-toolbar')
  await bar.waitFor({ timeout: 5000 }).catch(() => {})
  ok(`${size}: the bar over a selection is short: no alignment, no nesting, no undo`, (await bar.locator('[data-test^=alignText], [data-test=nestBlock], [data-test=unnestBlock], [data-action=undo]').count()) === 0 && (await bar.locator('[data-test=bold]').count()) === 1 && (await bar.locator('[data-editor-more]').count()) === 1)
  const barBox = await bar.boundingBox().catch(() => null)
  ok(`${size}: and stays inside the window`, !!barBox && barBox.x >= 0 && barBox.x + barBox.width <= width + 1, JSON.stringify(barBox))
  await shot(page, `pe-touch-${size}-6-bubble`)
  await bar.locator('[data-test=bold]').click()
  await sleep(300)
  ok(`${size}: the selected word is bold`, (await second.locator('strong').count()) === 1)

  // ---- 4. The keyboard comes up while typing at a line low on the page.
  const low = panel.locator('.bn-editor .bn-block-outer').nth(22).locator('.bn-inline-content')
  await low.scrollIntoViewIfNeeded()
  const lowBox = await low.boundingBox()
  // The line is put near the bottom of the window, where the keyboard will cover it.
  await page.evaluate((y) => { const el = document.querySelector('aside.panel [data-page-column]')?.closest('.overflow-auto'); if (el) el.scrollTop += y }, Math.round(lowBox.y - (height - 160)))
  await sleep(300)
  await low.click({ position: { x: 40, y: 8 } })
  await page.keyboard.press('End')
  await page.evaluate((h) => window.__keyboard(h), KEYBOARD[size])
  await sleep(900)
  const geo = await page.evaluate(() => {
    const s = window.getSelection()
    const r = s && s.rangeCount ? s.getRangeAt(0).getClientRects()[0] ?? s.getRangeAt(0).getBoundingClientRect() : null
    const bar = document.querySelector('.bn-mobile-formatting-toolbar .bn-toolbar')?.getBoundingClientRect()
    return { caret: r && { top: r.top, bottom: r.bottom }, bar: bar && { top: bar.top, bottom: bar.bottom, height: bar.height, width: bar.width }, vv: window.visualViewport.height }
  })
  ok(`${size}: keyboard up: the bar stands right over the keyboard`, !!geo.bar && Math.abs(geo.bar.bottom - geo.vv) <= 2, JSON.stringify(geo.bar) + ` keyboard top ${geo.vv}`)
  ok(`${size}: in one row across the window`, !!geo.bar && geo.bar.height <= 60 && geo.bar.width >= width - 2, JSON.stringify(geo.bar))
  ok(`${size}: the caret stays above the bar`, !!geo.caret && !!geo.bar && geo.caret.bottom <= geo.bar.top && geo.caret.top >= 0, JSON.stringify(geo.caret))
  await shot(page, `pe-touch-${size}-7-keyboard-caret`)
  await page.keyboard.type(' More words typed with the keyboard up.')
  await sleep(400)
  const caret2 = await page.evaluate(() => { const r = window.getSelection().getRangeAt(0).getClientRects()[0]; const bar = document.querySelector('.bn-mobile-formatting-toolbar .bn-toolbar')?.getBoundingClientRect(); return { caret: r?.bottom, bar: bar?.top } })
  ok(`${size}: and after typing a line more`, caret2.caret !== undefined && caret2.bar !== undefined && caret2.caret <= caret2.bar, JSON.stringify(caret2))
  // A word selected with the keyboard up, made italic from the bar over the keyboard: the selection is kept.
  await page.keyboard.down('Shift')
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft')
  await page.keyboard.up('Shift')
  const mobileBar = page.locator('.bn-mobile-formatting-toolbar')
  await mobileBar.locator('[data-test=italic]').click()
  await sleep(300)
  ok(`${size}: a button of the bar keeps the selection`, (await low.locator('em').count()) === 1 && await page.evaluate(() => String(window.getSelection()).length === 6), await page.evaluate(() => JSON.stringify(String(window.getSelection()))))
  await shot(page, `pe-touch-${size}-8-keyboard-italic`)
  await mobileBar.locator('[data-editor-more]').click()
  await page.locator('.editor-more [data-action=undo]').waitFor({ state: 'visible', timeout: 5000 })
  ok(`${size}: history is in More, hide keyboard stays in the bar`, (await page.locator('.editor-more [data-action=undo], .editor-more [data-action=redo]').count()) === 2 && (await mobileBar.locator('[data-action=hide-keyboard]').count()) === 1)
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.__keyboard(0))

  // ---- 5. The expanded card: a new page in one tap, with the keyboard, and the list of pages beside it.
  await openBiography()
  await panel.getByRole('button', { name: 'Expand', exact: true }).tap()
  const tree = panel.getByRole('tree', { name: 'Pages' })
  await tree.waitFor({ timeout: 5000 })
  await tree.locator(`[data-tree-row="${main.id}"]`).tap()
  await sleep(1000)
  const count = async () => (await api(`persons/${id}/pages`)).length
  const n0 = await count()
  // iPadOS opens the keyboard only for a field focused within the tap: something must hold the focus before the server answers.
  let let_go = () => {}
  const held = new Promise((r) => { let_go = r })
  await page.route('**/api/v1/pages', async (r) => { if (r.request().method() === 'POST') await held; await r.continue() })
  await panel.getByRole('button', { name: 'New page', exact: true }).tap()
  ok(`${size}: a field holds the keyboard from the tap until the page is made`, await page.evaluate(() => document.activeElement?.hasAttribute('data-keyboard-hold')))
  await page.evaluate((h) => window.__keyboard(h), KEYBOARD[size])
  let_go()
  await sleep(1500)
  await page.unroute('**/api/v1/pages')
  ok(`${size}: one tap on "+" makes one page, the cursor is in its title, the held field is gone`, (await count()) === n0 + 1 && await page.evaluate(() => document.activeElement?.hasAttribute('data-page-title') && !document.querySelector('[data-keyboard-hold]')))
  const t1 = await panel.locator('[data-page-title]').boundingBox()
  ok(`${size}: the title stands above the keyboard`, t1.y >= 0 && t1.y + t1.height <= height - KEYBOARD[size], JSON.stringify(t1))
  const roomy = height - KEYBOARD[size] >= 480
  ok(`${size}: with little room left the card's header makes way for the text`, await panel.locator('.person-card-header').waitFor({ state: roomy ? 'visible' : 'hidden', timeout: 4000 }).then(() => true, () => false))
  const LONG = 'A long name of a page about the work at the fish base'
  await page.keyboard.type(LONG)
  await sleep(200)
  const now = tree.locator('[aria-selected=true]')
  ok(`${size}: the list shows the title as it is typed`, (await now.innerText()).includes(LONG))
  ok(`${size}: on more than one line rather than cut after a word`, await now.locator('span[dir=auto]').evaluate((el) => el.getBoundingClientRect().height > 30))
  await page.keyboard.press('Enter')
  await page.keyboard.type('Text after Enter')
  await sleep(700)
  ok(`${size}: Enter in the title goes on to the text`, (await panel.locator('.bn-editor').innerText()).includes('Text after Enter'))
  ok(`${size}: the bar over the keyboard is there though the page opened with the keyboard up`, await page.locator('.bn-mobile-formatting-toolbar [data-test=bold]').isVisible())
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  await sleep(700)
  const room = await page.evaluate(() => { const m = document.querySelector('.bn-suggestion-menu')?.getBoundingClientRect(); const c = getSelection().getRangeAt(0).getClientRects()[0]; const b = document.querySelector('.bn-mobile-formatting-toolbar .bn-toolbar').getBoundingClientRect(); return { top: m?.top, bottom: m?.bottom, line: [c?.top, c?.bottom], bar: b.top } })
  ok(`${size}: the "/" menu stands between the line and the edge, covering neither the line nor going under the bar`, room.top >= 0 && room.bottom <= room.bar + 1 && (room.bottom <= room.line[0] + 2 || room.top >= room.line[1] - 2), JSON.stringify(room))
  await shot(page, `pe-touch-${size}-9-slash`)
  await page.keyboard.press('Escape')
  await page.evaluate(() => { document.activeElement.blur(); window.__keyboard(0) })
  await sleep(500)
  ok(`${size}: the header is back with the keyboard down`, await panel.locator('.person-card-header').isVisible())
  // Two pages asked for, neither typed in: both stay in the list that is in sight.
  await tree.locator(`[data-tree-row="${main.id}"]`).tap()
  await sleep(800)
  const n1 = await count()
  await panel.getByRole('button', { name: 'New page', exact: true }).tap()
  await sleep(1200)
  await tree.locator(`[data-tree-row="${main.id}"]`).tap()
  await sleep(1200)
  ok(`${size}: a new page stays in the list in sight when another is opened`, (await count()) === n1 + 1 && (await tree.locator('[role=treeitem]').count()) === n1 + 1)
  // The edge of the list: in sight, wide enough for a finger, and what it was dragged to is kept.
  const edge = panel.getByRole('separator', { name: 'Page list width' })
  const eb = await edge.boundingBox()
  ok(`${size}: the edge of the list is in sight and fits a finger`, eb.width >= 24 && await edge.evaluate((el) => Number(getComputedStyle(el, '::after').opacity) > 0.3))
  const wide = async () => (await panel.locator('[data-pages-overview]').boundingBox()).width
  const w0 = await wide()
  await page.mouse.move(eb.x + eb.width / 2, eb.y + 60); await page.mouse.down(); await page.mouse.move(eb.x + eb.width / 2 + 50, eb.y + 60, { steps: 5 }); await page.mouse.up()
  const w1 = await wide()
  await openBiography()
  await panel.getByRole('button', { name: 'Expand', exact: true }).tap()
  await sleep(800)
  ok(`${size}: dragged wider, and as wide when the card is opened again`, w1 === w0 + 50 && (await wide()) === w1, `${w0} → ${w1} → ${await wide()}`)
  await shot(page, `pe-touch-${size}-10-list-wide`)
  ok(`${size}: no errors on the page`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
