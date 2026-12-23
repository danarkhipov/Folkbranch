// One legend. The chart and the map have a single Legend panel, opened by the book button on the right rail: two tabs,
// "Lines & symbols" (what the chart's marks mean, the relationship lines) and "Markers" (by category, with counts). The
// old "?" legend in the bottom bar is gone. The panel remembers its tab and whether it is open, closes with Escape, and
// at 1440, 914 and 390 never lies on a bar, the rail, the card or the docked chat.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'
import { api, box, crowd, layout, meet, RAILS, sideScroll } from './geo.mjs'

await fetch(`${O}/api/v1/settings`, { method: 'PATCH', headers: { origin: O, cookie: COOKIE, 'content-type': 'application/json' }, body: JSON.stringify({ assistantEnabled: '1' }) })
const seeded = await crowd()
ok('the chart is crowded with markers and ties', seeded.markers > 40 && seeded.ties >= 5)
const { persons } = await api('graph')
const basil = persons.find((p) => p.givenName === 'Basil') ?? persons[0]

const br = await browser()
const chart = async (page, path = '/') => { await page.goto(O + path); await page.locator('.pcard').first().waitFor({ timeout: 60000 }); await sleep(1200) }
const legend = (page) => page.locator('section.chart-legend')
const toggle = (page) => page.locator('.view-tools .legend-toggle')
const isOpen = async (page) => (await toggle(page).getAttribute('aria-expanded')) === 'true'
const openLegend = async (page) => { if (!(await isOpen(page))) await toggle(page).click(); await sleep(500) }
const selected = (page) => page.locator('section.chart-legend [role=tab][aria-selected=true]').innerText()

// The chart at laptop width.
{
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  await chart(page)
  ok('no "?" legend button in the bottom bar any more', (await page.locator('.view-bar button[aria-label="Legend"]').count()) === 0 && (await page.locator('.view-bar button:has(svg.lucide-circle-help, svg.lucide-circle-question-mark)').count()) === 0)
  ok('the legend button on the rail is the only way in', (await page.locator('.legend-toggle').count()) === 1)
  await openLegend(page)
  ok('exactly one legend panel, and no other popover says "Legend"', (await page.locator('section.legend-panel').count()) === 1 && (await page.locator('[data-radix-popper-content-wrapper]').count()) === 0)
  const region = page.getByRole('region', { name: 'Legend' })
  ok('the panel is a labelled region with a tablist of two tabs', (await region.count()) === 1 && (await region.getByRole('tab').count()) === 2 && (await region.getByRole('tablist').count()) === 1)
  ok('with markers on the chart it starts on "Markers"', (await selected(page)) === 'Markers')
  let text = await legend(page).innerText()
  ok('Markers: categories with counts', /Patriarch/.test(text) && /\d+ markers? · \d+ (people|person)/.test(text), text.slice(0, 100))
  const tabpanel = region.getByRole('tabpanel')
  ok('the tab panel is labelled by its tab', (await tabpanel.getAttribute('aria-labelledby')) === (await region.locator('[role=tab][aria-selected=true]').getAttribute('id')))
  await shot(page, 'legend-one-markers-1440')
  await region.getByRole('tab', { name: 'Lines & symbols' }).click()
  await sleep(300)
  text = await legend(page).innerText()
  const SYMBOLS = ['Man', 'Woman', 'Marriage; children come from the dot', 'Unmarried partners', 'Birth child', 'Divorce', 'Separation', 'Widowed', 'Adopted child', 'Foster child', 'Stepchild', 'Uncertain link', 'Uncertain person']
  ok('Lines & symbols: every symbol the old legend explained', SYMBOLS.every((w) => text.includes(w)), SYMBOLS.filter((w) => !text.includes(w)).join(', '))
  ok('Lines & symbols: and the relationship lines with counts', /relationships/i.test(text) && /Close|Emotional support/i.test(text), text.slice(-200))
  ok('Lines & symbols: and the tips and keys the old popover had', /Click a person to open their card/.test(text) && /From the keyboard/i.test(text))
  ok('Markers are not listed under the other tab', !/Patriarch/.test(text))
  await shot(page, 'legend-one-symbols-1440')
  // Arrow keys move between tabs, as in any tab list.
  await region.getByRole('tab', { name: 'Lines & symbols' }).focus()
  await page.keyboard.press('ArrowLeft')
  await sleep(200)
  ok('arrow keys change the tab, and focus follows', (await selected(page)) === 'Markers' && (await page.evaluate(() => document.activeElement?.getAttribute('role'))) === 'tab')
  // The tab and the open state survive a reload; the old key still carries the open state.
  await region.getByRole('tab', { name: 'Lines & symbols' }).click()
  await chart(page)
  ok('after a reload the legend is still open on the chosen tab', (await isOpen(page)) && (await selected(page)) === 'Lines & symbols')
  const stored = await page.evaluate(() => ({ open: localStorage.getItem('folkbranch.legend.open'), tab: localStorage.getItem('folkbranch.legend.tab') }))
  ok('the existing key keeps the open state, a new one the tab', JSON.parse(stored.open).chart === true && JSON.parse(stored.tab).chart === 'symbols', JSON.stringify(stored))
  // Escape closes it and gives focus back to the button.
  await toggle(page).focus()
  await page.keyboard.press('Escape')
  await sleep(500)
  ok('Escape closes the legend and focus returns to its button', !(await isOpen(page)) && !(await legend(page).isVisible()) && (await page.evaluate(() => document.activeElement?.classList.contains('legend-toggle'))))
  // A saved state of an older build (only "open") still works, and starts on Markers.
  await page.evaluate(() => { localStorage.setItem('folkbranch.legend.open', '{"chart":true,"map":false}'); localStorage.removeItem('folkbranch.legend.tab') })
  await chart(page)
  ok('an older saved open state opens the panel, on Markers', (await isOpen(page)) && (await selected(page)) === 'Markers')
  ok('no errors in the console', errors.length === 0, errors.slice(0, 2).join(' | '))
  await ctx.close()
}

// A chart with no markers starts on the symbols.
{
  const { page, ctx } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  await page.addInitScript(() => localStorage.setItem('folkbranch.chart.layers', '{"markers":false}'))
  await chart(page)
  await openLegend(page)
  ok('without markers on the chart the legend starts on "Lines & symbols"', (await selected(page)) === 'Lines & symbols')
  await ctx.close()
}

// Nothing lies on anything: 1440 with the card and the docked chat, 914 and 390 with the card.
const PANELS = ['section.chart-legend', 'aside.panel', 'aside.assistant', ...RAILS]
for (const [name, size, chat] of [['1440 with the chat', { width: 1440, height: 900 }, true], ['1440', { width: 1440, height: 900 }, false], ['914', { width: 914, height: 992 }, false], ['390', { width: 390, height: 844 }, false]]) {
  const { page, ctx } = await open(br, size, { lang: 'en' })
  await chart(page)
  if (chat) {
    await page.getByRole('button', { name: /^AI/ }).first().click()
    await page.getByRole('textbox').last().waitFor({ timeout: 20000 })
    await sleep(700)
  }
  await openLegend(page)
  let l = await layout(page, PANELS)
  ok(`${name}: the open legend is inside the window and clear of the bars, the rail and the chat`, !l.outside.length && !l.overlaps.length, JSON.stringify(l.outside.concat(l.overlaps)))
  for (const tab of ['Lines & symbols', 'Markers']) {
    await page.getByRole('region', { name: 'Legend' }).getByRole('tab', { name: tab }).click()
    await sleep(300)
    const list = await legend(page).locator('.legend-list').evaluate((el) => ({ scrolls: el.scrollHeight > el.clientHeight + 1, h: el.clientHeight, over: el.scrollWidth > el.clientWidth + 1 }))
    ok(`${name}: ${tab}: the list has room, scrolls inside the panel, never sideways`, list.h > 60 && !list.over, JSON.stringify(list))
    l = await layout(page, PANELS)
    ok(`${name}: ${tab}: still clear`, !l.outside.length && !l.overlaps.length, JSON.stringify(l.outside.concat(l.overlaps)))
  }
  // A card opened beside it.
  if (await isOpen(page)) await toggle(page).click()
  await chart(page, `/?p=${basil.id}`)
  await page.locator('aside.panel').waitFor({ timeout: 10000 })
  await sleep(700)
  if (!(await isOpen(page))) await openLegend(page)
  if (name === '390') ok('390: opening the legend puts the phone\'s card sheet away', (await page.locator('aside.panel').count()) === 0)
  l = await layout(page, PANELS)
  ok(`${name}: with a person's card open, the legend, the card, the bars and the rail are apart`, !l.outside.length && !l.overlaps.length, JSON.stringify(l.outside.concat(l.overlaps)))
  ok(`${name}: no sideways scroll`, (await sideScroll(page)) <= 1)
  const dialog = await page.evaluate(() => { const z = (s) => +getComputedStyle(document.querySelector(s)).zIndex || 0; return { legend: z('section.chart-legend') } })
  ok(`${name}: the legend lies below dialogs (z-index under 50)`, dialog.legend < 50, JSON.stringify(dialog))
  await shot(page, `legend-one-${name.replace(/ /g, '-')}`)
  await ctx.close()
}

// Long words in another language wrap, and nothing is cut.
{
  const { page, ctx } = await open(br, { width: 390, height: 844 }, { lang: 'de' })
  await chart(page)
  await openLegend(page)
  for (const tab of ['symbols', 'markers']) {
    await page.locator(`#legend-tab-chart-${tab}`).click()
    await sleep(300)
    const cut = await page.evaluate(() => [...document.querySelectorAll('section.chart-legend .legend-list *, section.chart-legend .legend-tab')].filter((el) => !el.closest('svg') && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible' && getComputedStyle(el).textOverflow !== 'ellipsis').map((el) => el.className.toString().slice(0, 30)))
    ok(`de, 390: ${tab}: no line of the legend is cut`, !cut.length, cut.join(' | '))
  }
  await shot(page, 'legend-one-de-390')
  await ctx.close()
}

// The map: the same panel, in the same place, with its own content and no tabs to choose.
{
  const { page, ctx } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  await page.goto(O + '/?view=map')
  await page.locator('.map-bar, .view-tools').first().waitFor({ timeout: 60000 })
  await sleep(2500)
  await page.locator('.legend-toggle').click()
  await sleep(500)
  const map = page.locator('section.map-legend')
  ok('the map has the same panel: one legend, on the rail, with its places and lines', (await map.isVisible()) && (await page.locator('section.legend-panel:visible').count()) === 1 && /places|lines and people/i.test(await map.innerText()))
  ok('the map panel has one section, so no tabs', (await map.getByRole('tab').count()) === 0)
  await page.keyboard.press('Escape')
  await sleep(400)
  ok('Escape closes the map legend too', !(await map.isVisible()))
  await ctx.close()
}
void basil; void box; void meet
// Every size, a phone sideways included: the list scrolls to its very last line, which then stands whole inside the panel
// with room under it; the panel stays above the bars and under the top bar.
for (const [label, size] of [['914', { width: 914, height: 992 }], ['390', { width: 390, height: 844 }], ['360x640', { width: 360, height: 640 }], ['320x568', { width: 320, height: 568 }], ['844x390', { width: 844, height: 390 }]]) {
  const { page, ctx } = await open(br, size, { lang: 'en' })
  await chart(page)
  await openLegend(page)
  for (const tab of ['Lines & symbols', 'Markers']) {
    await legend(page).getByRole('tab', { name: tab }).click(); await sleep(250)
    const list = legend(page).locator('.legend-list')
    await list.evaluate((e) => { e.scrollTop = e.scrollHeight }); await sleep(250)
    const m = await page.evaluate(() => {
      const pn = document.querySelector('section.chart-legend'), l = pn.querySelector('.legend-list'), pr = pn.getBoundingClientRect(), lr = l.getBoundingClientRect()
      const last = [...l.querySelectorAll('li, p, h4')].pop().getBoundingClientRect()
      const mb = document.querySelector('.main-bar')?.getBoundingClientRect()
      const hit = mb && mb.top < innerHeight / 2 && mb.right > pr.left && mb.left < pr.right ? mb.bottom : 0
      const rail = document.querySelector('.view-tools').getBoundingClientRect()
      return { railGap: pr.top - rail.bottom, last: last.bottom, list: lr.bottom, panelBottom: pr.bottom, panelTop: pr.top, vh: innerHeight, more: l.hasAttribute('data-more'), hit, padBottom: parseFloat(getComputedStyle(l).paddingBottom) }
    })
    if (size.width <= 640) ok(`${label} ${tab}: the legend leaves a gap below the controls`, m.railGap >= 7, String(m.railGap))
    ok(`${label} ${tab}: the last line ends inside the panel, with room under it, and no fade`, m.last <= m.list - 4 && !m.more && m.padBottom >= 8, `last ${Math.round(m.last)}, list ${Math.round(m.list)}`)
    ok(`${label} ${tab}: the panel is inside the window and under the top bar`, m.panelBottom <= m.vh && m.panelTop >= Math.max(0, m.hit - 1), `top ${Math.round(m.panelTop)}, bar ${Math.round(m.hit)}`)
  }
  await shot(page, `legend-one-small-${label}`)
  await ctx.close()
}

await br.close()
finish()
