// Gaps found by an audit of the browser checks, at the window Daniel really has (914 × 992) and on a phone:
//   · the view stays on the person whose relationship is edited;
//   · one legend button on the right rail of the chart and of the map, the same place, opening and closing the legend, always there;
//   · "Add event" with the chronicle off offers to turn it on (and Cancel leaves it off);
//   · a marker is deleted from the card's Genogram tab, by its trash button and by its own window;
//   · the History panel's small buttons show their tooltip on hover and on focus, and its list is not squeezed;
//   · the loader: the first opening of the map, and the import and restore steps.
// Invented people only. Nothing is restored: the archive's own address is answered by the test.
import { browser, finish, ok, open, openMap, O, revealChartActions, shot, sleep, SIZES } from './lib.mjs'
import { api, box, sideScroll } from './geo.mjs'

const W914 = { width: 914, height: 992 }
const { persons, parentChild } = await api('graph')
const basil = persons.find((p) => p.givenName === 'Basil')
const br = await browser()
const byName = new Map(persons.map((p) => [p.id, p]))

// ── 3. The view stays on the edited person ────────────────────────────────────────────────────────────────────────
// A child with parents: change how the child is linked (biological → adopted → back), and the child's card is still in the
// window, at about the place it was.
{
  // Several children, not one: how far a relayout moves a card depends on who it is (Elijah Whitlock's card moves a long way).
  const hasParents = (id) => parentChild.some((x) => x.childId === id)
  const named = [...new Set(parentChild.map((l) => l.childId))].map((id) => byName.get(id)).filter((p) => p?.givenName && hasParents(p.id))
  const elijah = named.find((p) => p.givenName === 'Elijah')
  const children = [...new Set([...(elijah ? [elijah] : []), ...named.slice(0, Number(process.env.GAPS_KIDS ?? 3))])].slice(0, Number(process.env.GAPS_KIDS ?? 3) + 1)
  ok('edit anchor: several children are tried', children.length >= 3, children.map((c) => c.givenName).join(', '))
  for (const child of children)
  for (const [size0, size] of [['914', W914], ['1440', SIZES['desktop-1440']]]) {
    const name = `${size0} ${child.givenName}`
    const { page, ctx, errors } = await open(br, size)
    await page.goto(`${O}/?p=${child.id}`)
    await page.locator('aside.panel').waitFor({ timeout: 60000 })
    await page.locator('aside.panel header button[aria-label="Close"]').click()
    await sleep(4500) // past the chart's opening refit (4 s): the check is about the edit, not the opening
    const card = () => box(page, `.pcard[data-person="${child.id}"] .card-main`)
    const before = await card()
    ok(`${name}: the person is in the window before the edit`, !!before && before.l >= 0 && before.r <= size.width && before.t >= 0 && before.b <= size.height, JSON.stringify(before))
    const edge = page.locator(`path[data-edge-child="${child.id}"][role=button]`).first()
    await edge.focus()
    await page.keyboard.press('Enter')
    const bar = page.locator('.linkbar')
    const kind = bar.getByRole('combobox', { name: 'Relationship' })
    await kind.waitFor({ timeout: 10000 })
    const was = (await kind.innerText()).trim()
    await kind.click()
    await page.getByRole('option', { name: /^adopted/i }).first().click()
    await kind.getByText(/adopted/i).waitFor({ timeout: 10000 })
    await sleep(1200)
    const during = await card()
    const drift = (a, b) => (a && b ? Math.round(Math.hypot(a.l - b.l, a.t - b.t)) : Infinity)
    ok(`${name}: after changing the link the person is still in the window`, !!during && during.l >= 0 && during.r <= size.width && during.t >= 0 && during.b <= size.height, JSON.stringify(during))
    ok(`${name}: and at about the same place on the screen`, drift(before, during) <= 60, `moved ${drift(before, during)} px`)
    await shot(page, `gaps-edit-stays-${name}`)
    await kind.click()
    await page.getByRole('option', { name: new RegExp(`^${was}`, 'i') }).first().click()
    await sleep(1200)
    const back = await card()
    ok(`${name}: and again after changing it back`, !!back && drift(before, back) <= 60, `moved ${drift(before, back)} px`)
    ok(`${name}: no script errors`, errors.length === 0, errors.join(' | '))
    await ctx.close()
  }
}

// ── 4. One legend button, on the right rail of the chart and of the map ───────────────────────────────────────────────
{
  const btnBox = (page) => page.locator('.view-tools .legend-toggle').boundingBox()
  const railIndex = (page) => page.evaluate(() => [...document.querySelector('.view-tools').children].findIndex((el) => el.classList.contains('legend-toggle')))
  const shown = (page, sel) => page.locator(sel).isVisible()
  for (const [name, size] of [['914', W914], ['1440', SIZES['desktop-1440']], ['390', SIZES['phone-390']]]) {
    const { page, ctx, errors } = await open(br, size)
    await page.goto(O + '/')
    await page.locator('.pcard').first().waitFor({ timeout: 60000 })
    await sleep(1200)
    const onChart = await btnBox(page), chartIdx = await railIndex(page)
    ok(`${name}: the chart has the legend button on the rail, with the layers`, !!onChart && chartIdx === 1)
    ok(`${name}: the old folded header at the bottom left is gone`, (await page.locator('.legend-head[aria-expanded]').count()) === 0)
    await openMap(page)
    const onMap = await btnBox(page)
    ok(`${name}: the map has it too, at the same place`, !!onMap && (await railIndex(page)) === chartIdx && Math.abs(onChart.x - onMap.x) <= 1 && Math.abs(onChart.y - onMap.y) <= 1 && Math.abs(onChart.width - onMap.width) <= 1, JSON.stringify([onChart, onMap]))
    ok(`${name}: the map's legend starts closed`, !(await shown(page, 'section.map-legend')) && (await page.locator('.legend-toggle').getAttribute('aria-expanded')) === 'false')
    await page.locator('.legend-toggle').click()
    await sleep(500)
    const lg = await page.locator('section.map-legend').boundingBox(), rail = await page.locator('.view-tools').boundingBox()
    ok(`${name}: pressed, the map's legend opens and does not cover the rail`, (await shown(page, 'section.map-legend')) && (await page.locator('.legend-toggle').getAttribute('aria-expanded')) === 'true' && (lg.x + lg.width <= rail.x + 1 || lg.y + lg.height <= rail.y || lg.y >= rail.y + rail.height), JSON.stringify([lg, rail]))
    await shot(page, `gaps-map-legend-${name}`)
    await page.locator('.legend-toggle').click()
    await sleep(400)
    ok(`${name}: pressed again, it closes`, !(await shown(page, 'section.map-legend')))
    // Opened, it stays open after a reload (this device's choice).
    await page.locator('.legend-toggle').click()
    await sleep(400)
    await openMap(page)
    ok(`${name}: opened, it is open after a reload`, (await page.locator('.legend-toggle').getAttribute('aria-expanded')) === 'true')
    // The button is always there: the layers no longer carry a switch for it, on the map or on the chart, and a stored
    // "legend: false" from an older build changes nothing.
    await page.getByRole('button', { name: 'Map layers' }).click(); await sleep(400)
    ok(`${name}: Map layers has no switch for the legend button`, (await page.getByRole('switch', { name: 'Show the legend button' }).count()) === 0 && (await page.getByRole('switch').count()) >= 3)
    await page.keyboard.press('Escape')
    await page.getByRole('radio', { name: 'Tree' }).click()
    await page.locator('.pcard').first().waitFor({ timeout: 60000 })
    await sleep(600)
    await page.getByRole('button', { name: 'Chart layers' }).click(); await sleep(300)
    ok(`${name}: Chart layers has none either, and the button stays`, (await page.getByRole('switch', { name: 'Show the legend button' }).count()) === 0 && (await page.locator('.legend-toggle').count()) === 1)
    await page.keyboard.press('Escape')
    await page.evaluate(() => { localStorage.setItem('folkbranch.chart.layers', '{"legend":false}'); localStorage.setItem('folkbranch.map.layers', '{"legend":false}') })
    await page.reload(); await page.locator('.pcard').first().waitFor({ timeout: 60000 }); await sleep(800)
    ok(`${name}: an old stored "legend: false" is ignored`, (await page.locator('.legend-toggle').count()) === 1)
    ok(`${name}: no script errors`, errors.length === 0, errors.join(' | '))
    await ctx.close()
  }
}

// ── 5. "Add event" with the chronicle off ─────────────────────────────────────────────────────────────────────────
{
  const on = async () => (await api('chronicle/switches')).chronicle
  const { page, ctx, errors } = await open(br, SIZES['desktop-1440'])
  ok('add event: the chronicle starts off in this archive', (await on()) === false, JSON.stringify(await api('chronicle/switches')))
  await openMap(page)
  const add = page.locator('.map-chronicle-add')
  ok('add event: the owner has the button, named', (await add.getAttribute('aria-label')) === 'Add event')
  await add.click()
  const ask = page.getByRole('alertdialog')
  await ask.waitFor({ timeout: 5000 })
  ok('add event: it offers to turn the chronicle on', /Turn on the chronicle to add an event\?/.test(await ask.innerText()) && (await ask.getByRole('button', { name: 'Turn on and add' }).isVisible()))
  await shot(page, 'gaps-add-event-offer')
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await ask.waitFor({ state: 'detached', timeout: 5000 })
  ok('add event: Cancel leaves the chronicle off and opens no editor', (await on()) === false && (await page.getByRole('dialog').count()) === 0)
  await add.click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Turn on and add' }).click()
  await page.getByRole('dialog').filter({ hasNot: page.getByText('Turn on the chronicle') }).first().waitFor({ timeout: 15000 })
  ok('add event: accepted, the chronicle is on', (await on()) === true)
  ok('add event: and the editor for the new event is open', (await page.getByRole('dialog').count()) >= 1 && !/Turn on the chronicle to add/.test(await page.getByRole('dialog').first().innerText()))
  await shot(page, 'gaps-add-event-editor')
  await api('chronicle', { chronicle: false }, 'PUT')
  ok('add event: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// ── 6. Deleting a marker on the card's Genogram tab ───────────────────────────────────────────────────────────────
{
  await api(`persons/${basil.id}`, { markers: [...basil.markers, ...['peacemaker', 'caregiver', 'kinkeeper'].map((kind, i) => ({ id: `gap-${i}`, kind }))] }, 'PATCH')
  const marks = async () => (await api('graph')).persons.find((p) => p.id === basil.id).markers.length
  // The outbox sends a change a moment after the click, so wait on the server itself (an async predicate given to waitForFunction is a
  // Promise, which is always truthy: it never waited).
  const marksBecome = async (n) => { for (let i = 0; i < 50 && (await marks()) !== n; i++) await sleep(200) }
  const { page, ctx, errors } = await open(br, W914)
  await page.goto(`${O}/?p=${basil.id}`)
  const panel = page.locator('aside.panel')
  await panel.getByRole('tab', { name: 'Genogram' }).click({ timeout: 60000 })
  const row = panel.getByRole('button', { name: /^Remove: / })
  await row.first().waitFor({ timeout: 15000 })
  const start = await marks()
  ok('marker delete: the card lists the markers, each with a trash button', start >= 2 && (await row.count()) === start, `${start} markers, ${await row.count()} buttons`)
  const label = (await row.first().getAttribute('aria-label')).replace(/^Remove: /, '')
  await row.first().click()
  await marksBecome(start - 1)
  // The card catches up with the archive a moment after it.
  await page.waitForFunction((n) => document.querySelectorAll('aside.panel button[aria-label^="Remove: "]').length === n, start - 1, { timeout: 5000 }).catch(() => {})
  ok('marker delete: the trash button removes that marker, from the card and the archive', (await marks()) === start - 1 && (await row.count()) === start - 1, label)
  // Its own window: open a marker, Remove the marker.
  await panel.locator('.geno-strip').click().catch(() => {})
  await panel.getByRole('tab', { name: 'Genogram' }).click()
  const first = panel.locator('.geno-chip').first()
  await first.waitFor({ timeout: 10000 })
  await first.click()
  const detail = page.locator('[data-slot=popover-content]')
  await detail.getByRole('button', { name: 'Remove the marker' }).click()
  await marksBecome(start - 2)
  await detail.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  ok('marker delete: «Remove the marker» in the marker\'s own window removes it and closes the window', (await marks()) === start - 2 && (await detail.count()) === 0, `${await marks()} of ${start}, windows ${await detail.count()}`)
  await shot(page, 'gaps-marker-delete')
  await page.getByRole('button', { name: 'Undo' }).last().click().catch(() => {})
  ok('marker delete: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// ── 7. History: the small buttons tell what they do; the list is not squeezed ────────────────────────────────────
for (const [name, size] of [['914', W914], ['390', SIZES['phone-390']]]) {
  const { page, ctx, errors } = await open(br, size)
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(800)
  await revealChartActions(page)
  await page.getByRole('button', { name: /^History/ }).click()
  const sheet = page.locator('aside[aria-label="History"]')
  await sheet.waitFor()
  const rowSel = '[class~="group/row"]'
  await sheet.locator(rowSel).first().waitFor({ timeout: 15000 })
  await sleep(500)
  const g = await sheet.evaluate((el, rowSel) => {
    const list = el.querySelector('.overflow-auto'), lr = list.getBoundingClientRect()
    const rows = [...el.querySelectorAll(rowSel)]
    const text = rows.map((r) => r.querySelector(':scope > .flex-1')?.getBoundingClientRect().width ?? 0)
    const sr = el.getBoundingClientRect()
    return { list: Math.round(lr.width), sheet: Math.round(sr.width), rows: rows.length, narrowest: Math.round(Math.min(...text)), past: rows.filter((r) => r.getBoundingClientRect().right > lr.right + 1).length, side: list.scrollWidth - list.clientWidth, inside: sr.left >= 0 && sr.right <= innerWidth && sr.top >= 0 && sr.bottom <= innerHeight, listH: Math.round(lr.height) }
  }, rowSel)
  ok(`${name}: the sheet is inside the window and its list has room`, g.inside && g.list >= (size.width < 500 ? 330 : 380) && g.rows >= 5 && g.listH >= 300, JSON.stringify(g))
  ok(`${name}: the entries' text is not squeezed by the buttons beside it (at least 60% of the list)`, g.narrowest >= g.list * 0.6, JSON.stringify(g))
  ok(`${name}: nothing runs past the list, no sideways scroll`, g.past === 0 && g.side <= 1 && (await sideScroll(page)) <= 1, JSON.stringify(g))
  await shot(page, `gaps-history-${name}`)
  const undo = sheet.locator(rowSel).getByRole('button', { name: 'Roll back this change', exact: true }).first()
  const more = sheet.locator(rowSel).getByRole('button', { name: 'More', exact: true }).first()
  await undo.waitFor({ timeout: 5000 })
  if (name === '914') {
    const hint = page.locator('#hint-box')
    ok('914: the action has a name, a title and a line of explanation', (await undo.innerText()).includes('Undo') && !!(await undo.getAttribute('title')) && /Puts things back/.test(await undo.getAttribute('data-hint')))
    await undo.hover()
    await hint.waitFor({ state: 'visible', timeout: 5000 })
    const said = await hint.innerText()
    ok('914: hovering it shows the tooltip: its name and what it does', /Roll back this change/.test(said) && /Puts things back as they were/.test(said), said)
    // The tooltip fades in: measure it once it is opaque.
    let hb = null
    for (let i = 0; i < 20 && !hb; i++) { hb = await box(page, '#hint-box'); if (!hb) await sleep(100) }
    ok('914: the tooltip is inside the window', hb.l >= 0 && hb.r <= 914 && hb.t >= 0 && hb.b <= 992, JSON.stringify(hb))
    await shot(page, 'gaps-history-tooltip-hover')
    await page.mouse.move(600, 500)
    await hint.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {})
    ok('914: it goes with the pointer', !(await hint.isVisible().catch(() => false)))
    await sleep(350)
    // From the keyboard: Tab from the search field to the first small button.
    await sheet.getByRole('searchbox').or(sheet.getByPlaceholder('Search the history')).first().focus()
    let reached = false
    for (let i = 0; i < 12 && !reached; i++) {
      await page.keyboard.press('Tab')
      reached = await undo.evaluate((el) => el === document.activeElement)
    }
    ok('914: Tab reaches the small button', reached)
    await hint.filter({ hasText: 'Roll back this change' }).waitFor({ state: 'visible', timeout: 5000 })
    ok('914: on focus the same tooltip shows', /Roll back this change/.test(await hint.innerText().catch(() => '')) && (await hint.isVisible().catch(() => false)))
    await shot(page, 'gaps-history-tooltip-focus')
    await page.keyboard.press('Tab')
    await hint.filter({ hasText: 'Roll back this change' }).waitFor({ state: 'hidden', timeout: 5000 })
    ok('914: moving on takes it away or changes it', !/Roll back this change/.test(await hint.innerText().catch(() => '')) || !(await hint.isVisible().catch(() => false)))
    const close = sheet.getByRole('button', { name: 'Close' })
    await close.hover()
    await hint.waitFor({ state: 'visible', timeout: 5000 })
    ok('914: the sheet\'s Close button tells its name too', /Close/.test(await hint.innerText()))
  } else {
    ok('390: on a touch screen the actions are words, not small icons', (await undo.innerText()).includes('Undo') && (await undo.boundingBox()).height >= 44)
  }
  await more.click()
  const rollback = page.getByRole('menuitem', { name: 'Roll back to here', exact: true })
  await rollback.waitFor({ timeout: 5000 })
  const anchor = await more.boundingBox(), action = await rollback.boundingBox()
  ok(`${name}: the archive action stays by its own trigger`, Math.min(Math.abs(anchor.y - action.y - action.height), Math.abs(action.y - anchor.y - anchor.height)) < 18, JSON.stringify({ anchor, action }))
  await page.keyboard.press('Escape')
  await rollback.waitFor({ state: 'detached' })
  ok(`${name}: no script errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// ── 8. The loader in the browser ─────────────────────────────────────────────────────────────────────────────────
// The first opening of the map (slowed, so the mark has time to show), and the import and restore steps.
const waitFor = async (page, fn, ms = 8000) => { try { await page.waitForFunction(fn, undefined, { timeout: ms }); return true } catch { return false } }
const loaderState = (page) => page.getByRole('dialog').locator('.fb-loader-inline:visible').evaluate((el) => {
  const svg = el.querySelector('.fb-loader')
  const turning = !!svg && svg.getAnimations().some((a) => a.animationName === 'fb-turn' && a.playState === 'running')
  // The rotating bounding box changes with every frame. Measure layout size separately.
  const r = svg.getBoundingClientRect()
  const inside = r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
  return { role: el.getAttribute('role'), busy: el.getAttribute('aria-busy'), label: el.getAttribute('aria-label') || el.innerText.trim(), opacity: +getComputedStyle(svg).opacity, turning, w: svg.offsetWidth, h: svg.offsetHeight, inside, text: el.innerText.trim() }
})

{
  // First opening of the map in a browser that has never opened the app: its mark, slowly loaded, shows and ends.
  const { page, ctx, errors } = await open(br, W914)
  await ctx.addInitScript(() => {
    const fb = (window.__map = { seen: 0, shown: 0, role: null })
    const look = () => {
      const s = document.querySelector('.fb-loader-screen')
      if (s) {
        fb.seen++
        const svg = s.querySelector('.fb-loader'), op = +getComputedStyle(svg).opacity
        if (op > 0.5) fb.shown++
        fb.role ??= s.getAttribute('role'); fb.label ??= s.getAttribute('aria-label')
        if (s.classList.contains('leaving')) fb.turning ??= svg.getAnimations().some((a) => a.animationName === 'fb-turn' && a.playState === 'running')
      } else if (fb.seen) fb.goneAt ??= performance.now()
      if (document.querySelector('.map-face')) fb.facesAt ??= performance.now()
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  // Slow the archive a little, as a big family does: every call waits 700 ms.
  await page.route('**/api/v1/**', async (route) => { await sleep(700); await route.continue() })
  await page.goto(`${O}/?view=map`, { waitUntil: 'commit' })
  await sleep(500)
  const mid = await page.evaluate(() => ({ role: window.__map?.role, label: window.__map?.label, seen: window.__map?.seen }))
  await shot(page, 'gaps-loader-map-first')
  await page.locator('.map-face').first().waitFor({ state: 'attached', timeout: 60000 })
  await sleep(2500)
  const m = await page.evaluate(() => window.__map)
  ok('map loader: the first opening shows the mark, named «Loading», as a status', m.seen > 5 && m.role === 'status' && /Loading/.test(m.label ?? ''), JSON.stringify({ ...m, mid }))
  ok('map loader: the mark was really visible', m.shown > 3, JSON.stringify(m))
  ok('map loader: it went while it still turned, never standing still', m.turning !== false, String(m.turning))
  ok('map loader: then it is gone and the map is there', (await page.locator('.fb-loader-screen').count()) === 0 && (await page.locator('.map-face').count()) > 0)
  ok('map loader: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

const openSettingsOn = async (page, button) => {
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(600)
  await page.getByRole('button', { name: /^Settings/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor()
  const nav = dialog.locator('.settings-item')
  // The window's own file may still be on its way: its frame stands first.
  await nav.first().waitFor()
  const n = await nav.count()
  for (let i = 0; i < n; i++) {
    if (await dialog.getByRole('button', { name: button }).count()) return dialog
    await nav.nth(i).click()
    await sleep(300)
  }
  return (await dialog.getByRole('button', { name: button }).count()) ? dialog : null
}

{
  // The import step: the file is being read, the server is checking it, slowly.
  const { page, ctx, errors } = await open(br, W914)
  await page.route('**/api/v1/gedcom/preview', async (route) => { await sleep(2500); await route.continue() })
  const dialog = await openSettingsOn(page, 'Choose a file')
  ok('import loader: the import is reachable from Settings', !!dialog)
  if (dialog) {
    await dialog.getByRole('button', { name: 'Choose a file' }).click()
    const gedcom = '0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME Loader /Probe/\n1 SEX M\n0 TRLR\n'
    await page.locator('[role=dialog] input[type=file]:not([webkitdirectory]):not([accept])').first().setInputFiles({ name: 'probe.ged', mimeType: 'text/plain', buffer: Buffer.from(gedcom) })
    const reading = page.getByRole('dialog').getByRole('status', { name: 'Reading the file…' })
    await reading.waitFor({ timeout: 5000 })
    await sleep(700)
    const st = await loaderState(page)
    ok('import loader: «Reading the file…» names a turning mark', !!st && st.role === 'status' && st.busy === 'true' && st.opacity > 0.9 && st.turning && /Reading the file/.test(st.label), JSON.stringify(st))
    ok('import loader: the 34 px inline mark stays inside the window', st?.w === 34 && st.h === 34 && st.inside, JSON.stringify(st))
    await shot(page, 'gaps-loader-import')
    await page.getByRole('dialog').getByRole('status', { name: 'Reading the file…' }).waitFor({ state: 'detached', timeout: 20000 })
    ok('import loader: when the file is read the mark is gone', (await page.locator('[role=dialog] .fb-loader-inline').count()) === 0)
  }
  ok('import loader: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

{
  // The restore step: the copy is sent, checked, and the server restarts. The archive's own address is answered here.
  const { page, ctx, errors } = await open(br, W914)
  let sent = 0
  await page.route('**/api/archive', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    sent++
    await sleep(1500)
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ login: null }) })
  })
  // The restart takes a while to answer: the step stays on the screen long enough to look at.
  await page.route('**/api/health', async (route) => { await sleep(2500); await route.continue() })
  const dialog = await openSettingsOn(page, 'Choose a copy file')
  ok('restore loader: the restore form is reachable from Settings', !!dialog)
  if (dialog) {
    await dialog.locator('input[type=file][accept*=zip]').setInputFiles({ name: 'copy.zip', mimeType: 'application/zip', buffer: Buffer.from('PK\u0003\u0004 not a real copy') })
    await dialog.getByRole('button', { name: 'Restore from this file' }).click()
    ok('restore loader: the restart step appears', await waitFor(page, () => [...document.querySelectorAll('[role=dialog] .fb-loader-inline')].some((e) => /server is restarting/.test(e.getAttribute('aria-label'))), 15000))
    await sleep(700)
    const wait = await loaderState(page)
    ok('restore loader: the restart step has the mark too, with its words', !!wait && /The copy is fine\. The server is restarting/.test(wait.label) && wait.turning && wait.opacity > 0.9, JSON.stringify(wait))
    await shot(page, 'gaps-loader-restore-wait')
    ok('restore loader: the copy was sent once, to the test\'s own answer', sent === 1)
    ok('restore loader: nothing sideways in the dialog', (await sideScroll(page)) <= 1)
    await page.getByRole('dialog').getByText('The archive is restored.').waitFor({ timeout: 20000 })
    ok('restore loader: then the mark is gone and the archive says it is restored', (await page.locator('[role=dialog] .fb-loader-inline').count()) === 0)
  }
  ok('restore loader: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
