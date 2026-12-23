// A button that opens a menu, panel or dialog is shown as pressed while it is open: Layers (a menu), History (a side
// panel) and Settings (a dialog). Each trigger says so to a screen reader (aria-expanded / data-state) and looks
// different from its resting self, and the resting look comes back when it closes.
import { browser, finish, ok, open, O, COOKIE, shot, sleep, pressBar, showPageList } from './lib.mjs'

/** The button's look once its transitions are over (a colour read mid-fade is neither rest nor open), and, when `want` is given, once it says it is open or closed (a menu or dialog opens a moment after the click, longer on a busy machine). */
const state = async (button, want) => {
  const read = () => button.evaluate((el) => {
    const s = getComputedStyle(el)
    return { expanded: el.getAttribute('aria-expanded'), data: el.getAttribute('data-state'), background: s.backgroundColor, shadow: s.boxShadow, color: s.color }
  })
  if (want !== undefined) {
    for (let i = 0; i < 60 && isOpen(await read()) !== want; i++) await sleep(50)
  }
  // Every transition on the button and what it sits in, finished; then a frame, so the style is the final one.
  await button.evaluate(async (el) => {
    for (let i = 0; i < 20; i++) {
      const running = [el, ...el.querySelectorAll('*')].flatMap((e) => e.getAnimations()).filter((a) => a.playState === 'running')
      if (!running.length) break
      await Promise.all(running.map((a) => a.finished.catch(() => {})))
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  })
  return read()
}
const isOpen = (s) => s.expanded === 'true' || s.data === 'open'
const differs = (a, b) => a.background !== b.background || a.shadow !== b.shadow || a.color !== b.color

/** Opens one opener, checks it says so and looks different while open, closes it, checks it is back at rest. */
async function probe(page, name, btn, close = () => page.keyboard.press('Escape')) {
  // Away from the button, so a hover does not stand in for the open look.
  await page.mouse.move(2, 2)
  const rest = await state(btn)
  ok(`${name}: closed, it is not marked open`, !isOpen(rest), JSON.stringify(rest))
  if (page.viewportSize().width <= 640) await btn.tap()
  else await btn.click()
  await sleep(350)
  await page.mouse.move(2, 2)
  const on = await state(btn, true)
  ok(`${name}: open, it says so`, isOpen(on), JSON.stringify(on))
  ok(`${name}: open, it looks different from rest`, differs(on, rest), `${rest.background} ${rest.shadow} ${rest.color} → ${on.background} ${on.shadow} ${on.color}`)
  await close(btn)
  await sleep(350)
  await page.mouse.move(2, 2)
  const after = await state(btn, false)
  ok(`${name}: closed again, it is back to rest`, !isOpen(after) && after.background === rest.background && after.color === rest.color, JSON.stringify(after))
}
/** Every visible opener on the view, one after the other. */
async function sweep(page, view, root = 'body', { optional = false } = {}) {
  const sel = root + ' button:is([aria-haspopup]:not([aria-haspopup=false]), [role=combobox])'
  const n = Math.min(await page.locator(sel).count(), 30)
  // Folded on a phone, the page's own view has no opener of the kind the sweep looks for (its menus live in the list and the header).
  if (!optional) ok(`${view}: sweep finds openers`, n > 0)
  for (let i = 0; i < n; i++) {
    const b = await page.locator(sel).nth(i).elementHandle({ timeout: 2000 }).catch(() => null)
    if (!b || !(await b.isVisible())) continue
    // Under a panel or a bar, a button cannot be pressed on this view; it is checked where it can.
    if (!(await b.evaluate((el) => { const r = el.getBoundingClientRect(); const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!at && (el === at || el.contains(at)) }))) continue
    const name = await b.evaluate((el) => (el.getAttribute('aria-label') || el.textContent || el.className).trim().slice(0, 40))
    await probe(page, `${view} sweep ${i} ${name}`, b, async (el) => { await page.keyboard.press('Escape'); if (isOpen(await state(el))) await el.click().catch(() => {}) })
    await page.keyboard.press('Escape')
  }
}

const br = await browser()
const { page, ctx, errors } = await open(br, { width: 1440, height: 900 })
await page.goto(O + '/')
await page.locator('.pcard').first().waitFor({ timeout: 60000 })
await sleep(1200)

const cases = [
  { name: 'Chart layers', button: page.getByRole('button', { name: 'Chart layers' }), close: () => page.keyboard.press('Escape') },
  { name: 'History', button: page.getByRole('button', { name: /^History/ }), close: (b) => b.click() },
  { name: 'Settings', button: page.getByRole('button', { name: /^Settings/ }), close: () => page.keyboard.press('Escape') },
]
for (const { name, button, close } of cases) {
  // Held by the element itself: a dialog hides the rest of the page from role queries while it is open.
  const btn = await button.first().elementHandle()
  // Away from the button, so a hover does not stand in for the open look.
  await page.mouse.move(700, 450)
  const rest = await state(btn)
  ok(`${name}: closed, it is not marked open`, !isOpen(rest), JSON.stringify(rest))
  await btn.click()
  await sleep(600)
  await page.mouse.move(700, 450)
  const on = await state(btn, true)
  ok(`${name}: open, it says so (aria-expanded or data-state)`, isOpen(on), JSON.stringify(on))
  ok(`${name}: open, it looks different from rest`, differs(on, rest), `${rest.background} ${rest.shadow} → ${on.background} ${on.shadow}`)
  await shot(page, `open-state-${name.toLowerCase().replace(/\W+/g, '-')}`)
  await close(btn)
  await sleep(350)
  await page.mouse.move(700, 450)
  const after = await state(btn, false)
  ok(`${name}: closed again, it is back to rest`, !isOpen(after) && !differs(after, rest), JSON.stringify(after))
}
ok('no script error', errors.length === 0, errors.join(' | '))
await ctx.close()

// The rest of the openers, at a tablet's and a phone's width: every popover, select and dialog button on the main views.
const SIZES2 = [{ width: 914, height: 900 }, { width: 390, height: 844 }]
const graph = await (await fetch(`${O}/api/v1/graph`, { headers: { cookie: COOKIE, origin: O } })).json()
const pid = graph.persons.find((p) => p.givenName === 'Basil').id
// A phone only offers the page list when there is more than one page.
const added = await fetch(`${O}/api/v1/pages`, { method: 'POST', headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: JSON.stringify({ personId: pid, title: 'Letters' }) })
if (!added.ok) throw new Error(`Creating a second page failed: ${added.status}`)
const first = (page, sel) => page.locator(sel).first().elementHandle({ timeout: 8000 })
for (const size of SIZES2) {
  const L = `${size.width}`
  const { page, ctx, errors } = await open(br, size)
  page.setDefaultTimeout(10000)
  const card = async (tab) => {
    await page.goto(`${O}/?p=${pid}`)
    await page.getByRole('tab', { name: tab }).click({ timeout: 60000 })
    await sleep(900)
  }
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(1200)
  await sweep(page, `${L} chart`)

  await card(/Details/)
  await page.locator('[data-test=edit-basics]').click()
  await probe(page, `${L} details: a select`, await first(page, 'aside.panel button[role=combobox]'))
  await probe(page, `${L} details: + Add`, await first(page, 'aside.panel button.add-btn[aria-haspopup]'))
  await probe(page, `${L} details: Source`, await first(page, 'aside.panel button[aria-haspopup]:has(svg.lucide-file-plus-2)'))
  await sweep(page, `${L} details`, 'aside.panel')

  await card('Biography')
  await probe(page, `${L} card: More`, await first(page, 'aside.panel button[aria-label=More]'))
  const exp = page.locator('aside.panel button[aria-label=Expand]')
  if (await exp.count()) await exp.click()
  await sleep(600)
  // On a phone, the page line opens the list in a sheet.
  const folded = !(await page.locator('[role=treeitem]').count())
  await probe(page, `${L} pages: page icon`, await first(page, 'aside.panel button[aria-label="Page icon"]'))
  if (folded) { await showPageList(page); await sleep(600) }
  await page.locator('[role=treeitem]').first().hover()
  await probe(page, `${L} pages: row More`, await first(page, '[role=treeitem] button[aria-label=More]'))
  // Folded, the list replaced the page: open the first page again, so the sweep below meets the page's own openers.
  if (folded) { await page.keyboard.press('Escape'); await sleep(400); if (await page.locator('[role=treeitem]').count()) { await page.locator('[role=treeitem]').first().click(); await sleep(800) } }
  // The paragraph's source is not a picker button here any more: it moved into the selection bar (a plain action that opens its own dialog, no pressed state).
  await sweep(page, `${L} pages`, 'aside.panel', { optional: folded })

  await card('Family')
  await probe(page, `${L} family: relationship select`, await first(page, 'aside.panel button[role=combobox]'))
  await sweep(page, `${L} family`, 'aside.panel')

  await card('Stories')
  await probe(page, `${L} stories: Add a story`, await first(page, 'aside.panel button[aria-haspopup=dialog]:has-text("Add a story")'))
  await probe(page, `${L} stories: Ask by a link`, await first(page, 'aside.panel button[aria-haspopup=dialog]:has-text("Ask to tell")'))
  await sweep(page, `${L} stories`, 'aside.panel')

  await card('Genogram')
  await probe(page, `${L} genogram: marker chip`, await first(page, 'aside.panel .geno-chip'))
  await probe(page, `${L} genogram: Add markers`, await first(page, 'aside.panel button[aria-label="Add markers"]'))
  await probe(page, `${L} genogram: Add relationship`, await first(page, 'aside.panel button[aria-label="Add relationship"]'))
  await sweep(page, `${L} genogram`, 'aside.panel')

  // With the chronicle off, Add event first asks to turn it on; the check is of the editor it opens.
  await fetch(`${O}/api/v1/chronicle`, { method: 'PUT', headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: JSON.stringify({ chronicle: true }) })
  await page.goto(`${O}/?view=map`)
  await page.locator('.map-face').first().waitFor({ state: 'attached', timeout: 60000 }).catch(() => {})
  await sleep(1500)
  const gaps = page.locator('.map-gaps > button').first()
  if (await gaps.count()) await probe(page, `${L} map: places not found`, await gaps.elementHandle(), (b) => b.click())
  const add = page.locator('.map-chronicle-add').first()
  if (await add.count()) await probe(page, `${L} map: Add event`, await add.elementHandle())
  await sweep(page, `${L} map`)

  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await pressBar(page, /^Settings/)
  await sleep(900)
  await page.locator('button.settings-item[title="My account"]').first().click({ timeout: 3000 }).catch(() => {})
  await sleep(600)
  await probe(page, `${L} settings: a select`, await first(page, '[role=dialog] button[role=combobox]'))
  await sweep(page, `${L} settings`, '[role=dialog]')
  ok(`${L}: no script error`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
