// The window Daniel really has: 914 × 992. The chart with many markers and ties, its legend folded and open, a card with
// every tab, the history, a person's pages, the map with its legend and "Add event", and settings. At that width nothing
// scrolls sideways, nothing lies beyond the window, and the legend, the marker tip, the card and the bars never lie on
// each other (bounding boxes, not pixels). The marker tip stands above the legend.
import { openSettledChart as chart, showPageList, browser, finish, ok, open, shot, sleep, openMap } from './lib.mjs'
import { api, box, clippedIn, crowd, layout, meet, RAILS, sideScroll } from './geo.mjs'

const SIZE = { width: 914, height: 992 }
const seeded = await crowd()
const { persons } = await api('graph')
const basil = persons.find((p) => p.givenName === 'Basil')
const LONG = 'Aleksei in the ports of the Black Sea in the summer of 1912, before the war'
await api('pages', { personId: basil.id, title: 'Life in headings', markdown: '## Childhood\n\nA house by the river.\n\n## The war\n\nLetters from the front.\n\n### After\n\nHome again.' })
const long = await api('pages', { personId: basil.id, title: LONG })

const br = await browser()
const legend = (page) => page.locator('section.chart-legend')
const legendBtn = (page) => page.locator('.view-tools .legend-toggle')
const expanded = async (page) => (await legendBtn(page).getAttribute('aria-expanded')) === 'true'
const toggle = async (page) => { await legendBtn(page).click(); await sleep(500) }
const tip = (page) => page.locator('.geno-list')

// The chart: crowded with markers and ties, the legend closed and then open.
{
  const { page, ctx, errors } = await open(br, SIZE)
  ok('the chart is crowded: markers and ties were added', seeded.markers > 40 && seeded.ties >= 8, JSON.stringify({ markers: seeded.markers, ties: seeded.ties }))
  await chart(page)
  ok('chart: many badges and ties are drawn', (await page.locator('.pcard .geno-mark').count()) > 20 && (await page.locator('[data-tie-line]').count()) >= 5, `${await page.locator('.pcard .geno-mark').count()} badges, ${await page.locator('[data-tie-line]').count()} ties`)
  ok('chart: no sideways scroll', (await sideScroll(page)) <= 1)
  ok('chart: the legend waits closed, its button on the rail', !(await expanded(page)) && !(await legend(page).isVisible()))
  let l = await layout(page, RAILS)
  ok('chart: the rail is inside the window and clear of the bars', !l.outside.length && !l.overlaps.length, JSON.stringify(l.outside.concat(l.overlaps)))
  await shot(page, 'w914-chart-folded')
  await toggle(page)
  ok('chart: a tap on the button opens the legend, beside the rail', (await expanded(page)) && (await legend(page).isVisible()))
  const rail = await box(page, '.view-tools'), lgBox = await box(page, 'section.chart-legend')
  ok('chart: the panel stands to the left of the rail', lgBox.r <= rail.l + 1, JSON.stringify([lgBox, rail]))
  l = await layout(page, ['section.chart-legend', ...RAILS])
  ok('chart: open legend is inside the window and clear of the bars', !l.outside.length && !l.overlaps.length, JSON.stringify(l.outside.concat(l.overlaps)))
  const list = await legend(page).locator('.legend-list').evaluate((el) => ({ h: el.clientHeight, text: el.innerText.length }))
  ok('chart: the open legend lists the markers', list.h > 60 && list.text > 40, JSON.stringify(list))
  await shot(page, 'w914-chart-legend-open')

  // The open legend stays open on a reload (this device's choice), and a card opening closes it at this width.
  await chart(page)
  ok('chart: the open legend is still open after a reload', await expanded(page))
  await chart(page, `/?p=${basil.id}`)
  await page.locator('aside.panel').waitFor()
  await sleep(600)
  ok('card open: the legend closes at this width, where there is no room for both', !(await expanded(page)))
  const person = await box(page, `.pcard[data-person="${basil.id}"]`)
  l = await layout(page, ['section.chart-legend', 'aside.panel', ...RAILS])
  ok('card open: legend, card and bars are inside the window and apart', !l.outside.length && !l.overlaps.length, JSON.stringify(l.outside.concat(l.overlaps)))
  ok('card open: folded, the legend does not cover the person the card is about', !!person && !meet(person, l.boxes['section.chart-legend']), JSON.stringify([person, l.boxes['section.chart-legend']]))
  await toggle(page)
  ok('card open: the button still opens it on request', await expanded(page))
  l = await layout(page, ['section.chart-legend', 'aside.panel', ...RAILS])
  ok('card open: even opened, the legend does not lie on the card or the bars', !l.outside.length && !l.overlaps.length, JSON.stringify(l.outside.concat(l.overlaps)))
  await shot(page, 'w914-card-legend-peek')
  await page.locator('aside.panel header button[aria-label="Close"]').click()
  await sleep(500)
  ok('card closed: the legend stays as the last tap left it, open', await expanded(page))
  ok('chart: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// The marker tip: inside the window, clear of the bars and the card, and above the legend.
{
  const { page, ctx, errors } = await open(br, SIZE)
  await chart(page)
  const marks = await page.locator('.pcard .geno-mark').evaluateAll((els) => els.map((el, i) => { const r = el.getBoundingClientRect(); return { i, person: el.closest('.pcard').dataset.person, x: r.left + r.width / 2, y: r.top + r.height / 2, top: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el } }).filter((m) => m.top && m.x > 4 && m.x < innerWidth - 4 && m.y > 4 && m.y < innerHeight - 4))
  ok('tip: badges are reachable on the chart', marks.length > 8, String(marks.length))
  // Eight badges spread over the chart: nearest the corners and the middle, where the bars and the legend are.
  const pick = [...marks].sort((a, b) => (a.x + a.y * 3) - (b.x + b.y * 3))
  const some = Array.from({ length: Math.min(8, pick.length) }, (_, i) => pick[Math.round(i * (pick.length - 1) / 7)])
  const bad = []
  for (const m of some) {
    await page.mouse.move(m.x, m.y)
    // A visible Playwright locator may still be on the first, transparent frame.
    await page.waitForFunction(person => {
      const list = document.querySelector('.geno-list:not(.is-closing)')
      return list?.dataset.person === person && Number(getComputedStyle(list).opacity) === 1
    }, m.person, { timeout: 5000 })
    const l = await layout(page, ['.geno-list', ...RAILS])
    if (l.boxes['.geno-list'] && (l.outside.length || l.overlaps.length)) bad.push(`${Math.round(m.x)},${Math.round(m.y)}: ${l.outside.concat(l.overlaps).join('; ')}`)
    if (!l.boxes['.geno-list']) bad.push(`${Math.round(m.x)},${Math.round(m.y)}: no tip`)
    await page.mouse.move(3, 3)
    await tip(page).waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
  }
  ok('tip: on eight badges it stays in the window and off the bars', !bad.length, bad.join(' | '))

  // With the legend open, a tip over it is on top. An open tip takes the pointer, so elementFromPoint can name it.
  if (!(await expanded(page))) await toggle(page)
  const lg0 = await box(page, 'section.chart-legend')
  const free = marks.filter((m) => !(m.x > lg0.l - 30 && m.x < lg0.r + 30 && m.y > lg0.t - 30 && m.y < lg0.b + 30))
  const target = free[Math.floor(free.length / 2)]
  await page.mouse.click(target.x, target.y)
  await tip(page).waitFor({ timeout: 5000 })
  // The first ResizeObserver delivery positions the pinned list clear of the real legend.
  await tip(page).evaluate(async el => { await Promise.all(el.getAnimations().map(a => a.finished)) })
  ok('tip: the pinned list clears the legend', !meet(await box(page, '.geno-list'), lg0))
  // Bring the legend onto the tip: the same place, the same sizes, as when a badge is close to it.
  await page.evaluate(() => {
    const t = document.querySelector('.geno-list').getBoundingClientRect()
    const g = document.querySelector('section.chart-legend')
    g.style.transition = 'none'; g.style.bottom = 'auto'; g.style.right = 'auto'; g.style.left = `${Math.max(0, t.left - 20)}px`; g.style.top = `${Math.max(0, t.top - 20)}px`
  })
  await sleep(200)
  const lg = await box(page, 'section.chart-legend')
  const tb = await box(page, '.geno-list')
  ok('tip: it now lies over the legend', meet(tb, lg), JSON.stringify([tb, lg]))
  const hit = await page.evaluate(() => {
    const t = document.querySelector('.geno-list').getBoundingClientRect(), g = document.querySelector('section.chart-legend').getBoundingClientRect()
    const x = (Math.max(t.left, g.left) + Math.min(t.right, g.right)) / 2, y = (Math.max(t.top, g.top) + Math.min(t.bottom, g.bottom)) / 2
    const at = document.elementFromPoint(x, y)
    const z = (el) => +getComputedStyle(el).zIndex || 0
    return { onTip: !!at?.closest('.geno-list'), onLegend: !!at?.closest('section.chart-legend'), zTip: z(document.querySelector('.geno-list')), zLegend: z(document.querySelector('section.chart-legend')) }
  })
  ok('tip: at the middle of the overlap, the tip is what is hit, not the legend', hit.onTip && !hit.onLegend, JSON.stringify(hit))
  ok('tip: its stacking order is above the legend', hit.zTip > hit.zLegend, JSON.stringify(hit))
  await shot(page, 'w914-tip-above-legend')
  // And a list opened by the mouse: the order is the same. The legend goes back first: moved, it lay over the badge.
  await page.keyboard.press('Escape')
  await page.evaluate(() => { const g = document.querySelector('section.chart-legend'); g.style.left = g.style.top = g.style.bottom = g.style.right = g.style.transition = '' })
  await page.mouse.move(3, 3)
  await tip(page).waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
  await page.mouse.move(target.x, target.y)
  await tip(page).waitFor({ timeout: 5000 })
  const z2 = await page.evaluate(() => ({ tip: +getComputedStyle(document.querySelector('.geno-list') ?? document.body).zIndex || 0, legend: +getComputedStyle(document.querySelector('section.chart-legend')).zIndex || 0 }))
  ok('tip: a list opened by the mouse is above the legend too', z2.tip > z2.legend, JSON.stringify(z2))
  ok('tip: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// A card with every tab, the Genogram tab among them.
{
  const { page, ctx, errors } = await open(br, SIZE)
  await chart(page, `/?p=${basil.id}`)
  const panel = page.locator('aside.panel')
  await panel.waitFor()
  const names = await panel.locator('[role=tab]').allInnerTexts()
  ok('card: all six tabs are there, Genogram among them', names.length >= 6 && names.some((n) => /Genogram/.test(n)), names.join(' | '))
  for (const name of names) {
    await panel.getByRole('tab', { name, exact: true }).click()
    await sleep(500)
    const l = await layout(page, ['aside.panel', ...RAILS])
    const inner = await panel.evaluate((el) => {
      const p = el.querySelector('[role=tabpanel][data-state=active]')
      return { panelScroll: el.scrollWidth - el.clientWidth, tabScroll: p ? p.scrollWidth - p.clientWidth : 0 }
    })
    const clipped = await clippedIn(page, 'aside.panel [role=tabpanel][data-state=active]')
    ok(`card «${name}»: inside the window, apart from the bars, nothing scrolls sideways`, !l.outside.length && !l.overlaps.length && inner.panelScroll <= 1 && inner.tabScroll <= 1 && (await sideScroll(page)) <= 1, JSON.stringify({ ...inner, out: l.outside, over: l.overlaps }))
    ok(`card «${name}»: no line cut off at its edge`, !clipped.length, clipped.join(' | '))
    await shot(page, `w914-card-${name.replace(/\W+/g, '-').toLowerCase()}`)
  }
  ok('card: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// The history: its sheet inside the window, its list wide enough to read, nothing clipped.
{
  const { page, ctx, errors } = await open(br, SIZE)
  await chart(page)
  await page.getByRole('button', { name: /^History/ }).click()
  const sheet = page.locator('aside[aria-label="History"]')
  await sheet.waitFor()
  await page.locator('aside[aria-label="History"] [class~="group/row"]').first().waitFor({ timeout: 15000 })
  await sleep(600)
  const l = await layout(page, ['aside[aria-label="History"]', 'section.chart-legend', ...RAILS])
  ok('history: the sheet is inside the window, clear of the legend and the bars', !l.outside.length && !l.overlaps.length, JSON.stringify(l.outside.concat(l.overlaps)))
  const geo = await sheet.evaluate((el) => {
    const list = el.querySelector('.overflow-auto'), rows = [...el.querySelectorAll('[class~="group/row"]')]
    const lr = list.getBoundingClientRect()
    return { sheet: el.getBoundingClientRect().width, list: lr.width, rows: rows.length, past: rows.filter((r) => r.getBoundingClientRect().right > lr.right + 1).length, side: list.scrollWidth - list.clientWidth, h: lr.height, shown: Math.min(rows.length, rows.filter((r) => r.getBoundingClientRect().height > 20).length) }
  })
  ok('history: the list has room: wide enough, tall, with entries', geo.list >= 300 && geo.h >= 400 && geo.rows >= 5, JSON.stringify(geo))
  ok('history: no entry runs past the list and the list does not scroll sideways', geo.past === 0 && geo.side <= 1, JSON.stringify(geo))
  const clipped = await clippedIn(page, 'aside[aria-label="History"]')
  ok('history: no line is cut off', !clipped.length, clipped.join(' | '))
  const small = await sheet.locator('button').evaluateAll((bs) => bs.filter((b) => b.getClientRects().length).map((b) => ({ name: b.getAttribute('aria-label') || b.innerText.trim(), title: b.getAttribute('title') || b.dataset.hint || '' })).filter((b) => !b.name || (!b.title && !b.name)))
  ok('history: every small button is named and carries its tooltip', !small.length, JSON.stringify(small))
  await shot(page, 'w914-history')
  ok('history: no sideways scroll', (await sideScroll(page)) <= 1)
  ok('history: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// A person's pages: a long title on two lines, and the contents.
{
  const { page, ctx, errors } = await open(br, SIZE)
  await chart(page, `/?p=${basil.id}`)
  const panel = page.locator('aside.panel')
  await panel.getByRole('tab', { name: 'Biography' }).click()
  await page.getByRole('button', { name: 'All pages', exact: true }).or(page.getByRole('tree', { name: 'Pages' })).or(page.locator('aside.panel [data-page-title]')).first().waitFor({ timeout: 20000 })
  await sleep(600)
  ok('pages: no sideways scroll', (await sideScroll(page)) <= 1)
  // Open the list of pages, find the long title: two lines in its row, not cut by the card.
  if (!(await page.locator('[role=treeitem]').count())) await showPageList(page)
  const row = page.locator('[role=treeitem]', { hasText: LONG.slice(0, 20) }).first()
  await row.waitFor({ timeout: 10000 })
  const r = await row.evaluate((el) => {
    const label = [...el.querySelectorAll('*')].find((c) => c.children.length === 0 && c.textContent.includes('Aleksei')) ?? el
    const s = getComputedStyle(label), lh = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.4
    const pr = document.querySelector('aside.panel').getBoundingClientRect(), rr = label.getBoundingClientRect()
    return { fullTitle: label.title === label.textContent, lines: Math.round(rr.height / lh), h: rr.height, lh, inCard: rr.right <= pr.right + 1 && rr.left >= pr.left - 1, wrap: s.whiteSpace }
  })
  ok('pages: a long title uses two lines with a full tooltip, and the row stays in the card', r.lines === 2 && r.fullTitle && r.inCard, JSON.stringify(r))
  await row.click()
  await sleep(700)
  const title = page.locator('aside.panel [data-page-title]').first()
  const t = await title.evaluate((el) => ({ inCard: el.getBoundingClientRect().right <= document.querySelector('aside.panel').getBoundingClientRect().right + 1, h: el.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.3, tag: el.tagName, cut: el.scrollHeight > el.clientHeight + 6 }))
  ok('pages: the open page\'s title shows whole, inside the card', t.inCard && !t.cut, JSON.stringify(t))
  await shot(page, 'w914-pages-long-title')
  // The contents of a page with headings.
  if (!(await page.locator('[role=treeitem]').count())) await showPageList(page)
  await page.locator('[role=treeitem]', { hasText: 'Life in headings' }).first().click()
  await sleep(700)
  const contents = panel.getByRole('button', { name: 'Contents' })
  const toc = page.locator('nav[aria-label="Contents"]:visible')
  if (await contents.count() && await contents.isVisible()) { await contents.click(); await sleep(400) }
  ok('pages: the contents list the three headings', (await toc.last().getByRole('button').count()) === 3)
  const tb = await box(page, 'nav[aria-label="Contents"]')
  const pb = await box(page, 'aside.panel')
  ok('pages: the contents lie inside the card and the window', !!tb && tb.l >= pb.l - 1 && tb.r <= pb.r + 1 && tb.b <= 992 + 1, JSON.stringify([tb, pb]))
  await shot(page, 'w914-pages-contents')
  await api(`pages/${long.id}`, undefined, 'DELETE').catch(() => {})
  ok('pages: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// The map: its legend and the Add event button, apart from each other and from the bars.
{
  const { page, ctx, errors } = await open(br, SIZE)
  await openMap(page)
  ok('map: no sideways scroll', (await sideScroll(page)) <= 1)
  ok('map: the legend button is on the rail, and so is "Add event"', !!(await box(page, '.view-tools .legend-toggle')) && !!(await box(page, '.map-chronicle-add')))
  let l = await layout(page, ['.map-chronicle-add', ...RAILS], ['.map-chronicle-add × .map-bar'])
  ok('map: Add event is inside the window and apart', !l.outside.length && !l.overlaps.length, JSON.stringify(l.outside.concat(l.overlaps)))
  await shot(page, 'w914-map-folded')
  await toggle(page)
  l = await layout(page, ['section.map-legend', '.map-chronicle-add', ...RAILS], ['.map-chronicle-add × .map-bar'])
  ok('map: open legend and Add event are inside the window and apart', !l.outside.length && !l.overlaps.length, JSON.stringify(l.outside.concat(l.overlaps)))
  const clipped = await clippedIn(page, 'section.map-legend')
  ok('map: no line of the legend is cut off', !clipped.length, clipped.join(' | '))
  await shot(page, 'w914-map-legend-open')
  ok('map: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// Settings.
{
  const { page, ctx, errors } = await open(br, SIZE)
  await chart(page)
  await page.getByRole('button', { name: /^Settings/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor()
  await sleep(700)
  const d = await box(page, '[role=dialog]')
  ok('settings: the dialog is inside the window', d.l >= 0 && d.r <= 914 && d.t >= 0 && d.b <= 992, JSON.stringify(d))
  ok('settings: no sideways scroll, in the page or the dialog', (await sideScroll(page)) <= 1 && (await page.evaluate(() => { const el = document.querySelector('[role=dialog] [data-settings-scroll]'); return !el || el.scrollWidth <= el.clientWidth + 1 })))
  const nav = dialog.locator('nav .settings-item')
  const n = await nav.count()
  const bad = []
  for (let i = 0; i < n; i++) {
    await nav.nth(i).click()
    await sleep(250)
    const side = await page.evaluate(() => { const el = document.querySelector('[role=dialog] [data-settings-scroll]'); return (el ? el.scrollWidth - el.clientWidth : 0) + (document.documentElement.scrollWidth - innerWidth) })
    if (side > 1) bad.push(`${(await nav.nth(i).innerText().catch(() => '')).trim() || i}: ${side}`)
  }
  ok('settings: every section fits without a sideways scroll', n >= 5 && !bad.length, `${n} sections; ${bad.join(' | ')}`)
  await shot(page, 'w914-settings')
  ok('settings: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
