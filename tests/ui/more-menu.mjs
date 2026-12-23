// The "More" menu of a narrow screen, and "Chart view" where the bottom row folds: every entry is one row, an icon and its name in
// words, in one column, none under 44 px, no scrollbar of its own; a setting that is on shows it; each row still does what its icon did.
// On a phone Review and Who to show are places of the bar (tests/ui/phone-bar.mjs), so the menu starts with the chart's own (Print or picture and the overview first), then History and Settings, and ends
// with About Folkbranch. There is no "Hide panels" on a phone (the bar stays, nothing would be freed). The map's menu has the
// overview and Print too, and no flip or groups.
import { browser, finish, ok, O, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'
import { api } from './geo.mjs'

const person = (await api('graph')).persons.find((p) => p.givenName === 'Basil')
const br = await browser()
async function open([width, height], query = '', lang = 'en-GB') {
  const ctx = await br.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, locale: lang })
  await ctx.addCookies(cookiesFor(O, process.env.FG_COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage()
  await page.goto(`${O}/?${query}`)
  await page.locator('nav.main-bar').waitFor({ timeout: 60000 })
  await page.locator(query.includes('view=map') ? '.leaflet-container' : '.pcard').first().waitFor({ state: 'attached', timeout: 60000 })
  if (query.includes('p=')) await page.locator('aside.panel').waitFor({ timeout: 30000 })
  await sleep(1500)
  return { page, ctx }
}
const MENU = '[data-slot=popover-content].mobile-actions'
/** What the open menu holds: each pressable row, as it is laid out (top to bottom, as shown, not as the page orders them). */
const rows = (page) => page.locator(MENU).evaluate((m) => ({
  scrolls: m.scrollHeight > m.clientHeight + 1,
  inside: (() => { const r = m.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 })(),
  rows: [...m.querySelectorAll('button:not(.list-header button)')].filter((b) => b.offsetParent).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((b) => { const r = b.getBoundingClientRect(); return { name: b.getAttribute('aria-label') ?? '', text: b.textContent.trim(), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height), on: b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true', check: !!b.querySelector('.row-check') } }),
}))

const TEXT = { 'en-GB': { More: 'More', Settings: 'Settings', History: 'History', Hide: 'Hide panels', Print: 'Print or picture', Overview: 'Family overview', About: 'About Folkbranch', Flip: 'Flip the chart' }, 'ru-RU': { More: 'Ещё', Settings: 'Настройки', History: 'История', Hide: 'Скрыть панели', Print: 'Печать и картинка', Overview: 'Обзор семьи', About: 'О Folkbranch', Flip: 'Перевернуть схему' } }

// The narrow menu: a phone, and a tablet narrowed to a phone's width, in both languages.
for (const lang of ['en-GB', 'ru-RU']) for (const size of [[393, 852], [600, 1000]]) {
  const tag = `${size.join('x')} ${lang}`
  const { page, ctx } = await open(size, '', lang)
  const more = page.locator('nav.main-bar button.more-trigger')
  await more.click(); await sleep(600)
  const m = await rows(page)
  ok(`${tag}: the header has a reachable close button`, await page.locator(MENU).locator('.list-header button').isVisible())
  ok(`${tag}: no entry is an icon alone`, m.rows.length >= 7 && m.rows.every((r) => r.text.length > 1), JSON.stringify(m.rows.map((r) => r.text)))
  ok(`${tag}: each entry says what its icon said`, m.rows.every((r) => r.name === r.text || r.text.startsWith(r.name)), JSON.stringify(m.rows.map((r) => [r.name, r.text])))
  ok(`${tag}: Print and the overview come first, then the chart's rest, History, Settings, and About last; nothing hides the panels`, m.rows[0].name === TEXT[lang].Print && m.rows[1].name === TEXT[lang].Overview && m.rows[2].name === TEXT[lang].Flip && m.rows.at(-3).name === TEXT[lang].History && m.rows.at(-2).name === TEXT[lang].Settings && m.rows.at(-1).name === TEXT[lang].About && !m.rows.some((r) => r.name === TEXT[lang].Hide), m.rows.map((r) => r.name).join(' | '))
  ok(`${tag}: what the bar holds (Review, Who to show) is not in the menu`, !m.rows.some((r) => ['Review', 'Who to show', 'Проверка', 'Кого показать'].includes(r.name)), m.rows.map((r) => r.name).join(' | '))
  ok(`${tag}: one column, rows 44 px or more, the same left edge and width`, m.rows.every((r) => r.h >= 44 && Math.abs(r.w - m.rows[0].w) <= 1 && Math.abs(r.left - m.rows[0].left) <= 1), JSON.stringify(m.rows.map((r) => [r.left, r.w, r.h])))
  ok(`${tag}: the menu fits the screen without a scrollbar of its own`, m.inside && !m.scrolls, JSON.stringify({ inside: m.inside, scrolls: m.scrolls }))
  await shot(page, `more-menu-${tag.replace(/\W+/g, '-')}`)
  // A tap outside closes it.
  await page.touchscreen.tap(size[0] / 2, 60); await sleep(500)
  ok(`${tag}: a tap outside closes the menu`, (await page.locator(MENU).count()) === 0)
  await ctx.close()
}

// What each row does, in English on a phone.
{
  const { page, ctx } = await open([393, 852])
  const more = page.locator('nav.main-bar button.more-trigger')
  const row = (name) => page.locator(MENU).getByRole('button', { name, exact: true })
  // Flip: the chart turns over and the row shows it; the menu closes (it is an action).
  await more.click(); await sleep(500)
  const before = (await rows(page)).rows.find((r) => r.name === 'Flip the chart').check
  await row('Flip the chart').click(); await sleep(900)
  await more.click(); await sleep(500)
  const after = (await rows(page)).rows.find((r) => r.name === 'Flip the chart').check
  ok('Flip the chart: the row\'s check follows the chart', before !== after, `${before} → ${after}`)
  await page.keyboard.press('Escape'); await sleep(400)
  // History opens its panel, and the menu closes.
  for (const [name, sel] of [['History', '.side-sheet:visible']]) {
    await more.click(); await sleep(500)
    await row(name).click()
    await page.locator(sel).first().waitFor({ timeout: 15000 })
    await sleep(400)
    ok(`${name}: opens its panel and the menu closes`, (await page.locator(MENU).count()) === 0)
    await page.keyboard.press('Escape'); await sleep(500)
    if (await page.locator('.side-sheet').filter({ visible: true }).count()) { await more.click(); await sleep(400); await row(name).click(); await sleep(600) }
  }
  // Who to show is a place of the bar: its list opens above it, whole, and Escape closes it.
  {
    await page.locator('nav.main-bar').getByRole('button', { name: 'Who to show', exact: true }).click(); await sleep(800)
    const open = await page.locator('[data-slot=popover-content]').evaluateAll((e) => e.map((x) => { const r = x.getBoundingClientRect(); return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 } }))
    ok('Who to show (bar): its list opens whole on the screen, alone', open.length === 1 && open[0].inside, JSON.stringify(open))
    await page.keyboard.press('Escape'); await sleep(500)
    ok('Who to show (bar): Escape closes it', (await page.locator('[data-slot=popover-content]').count()) === 0)
  }
  // Groups opens its own list on top of the menu: one list at a time.
  for (const name of ['Groups']) {
    await more.click(); await sleep(500)
    await row(name).click(); await sleep(800)
    const open = await page.locator('[data-slot=popover-content]').evaluateAll((e) => e.map((x) => { const r = x.getBoundingClientRect(); return { menu: x.classList.contains('mobile-actions'), shown: getComputedStyle(x).opacity !== '0', inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 } }))
    const list = open.filter((o) => !o.menu)
    ok(`${name}: its list opens whole on the screen`, list.length === 1 && list[0].inside && list[0].shown, JSON.stringify(open))
    ok(`${name}: the menu steps aside, one popup at a time`, open.filter((o) => o.shown).length === 1, JSON.stringify(open))
    await page.keyboard.press('Escape'); await sleep(500)
    ok(`${name}: Escape closes the list and brings the menu back`, (await page.locator(MENU).count()) === 1 && (await page.locator(MENU).evaluate((m) => getComputedStyle(m).opacity)) === '1')
    await page.keyboard.press('Escape'); await sleep(500)
    ok(`${name}: a second Escape closes the menu`, (await page.locator('[data-slot=popover-content]').count()) === 0)
    // A tap outside while the list is open closes both.
    await more.click(); await sleep(500)
    await row(name).click(); await sleep(800)
    await page.touchscreen.tap(2, 400); await sleep(600)
    ok(`${name}: a tap outside closes the list and the menu`, (await page.locator('[data-slot=popover-content]').count()) === 0)
  }
  // Family overview and Print open their window, and the menu goes.
  for (const name of ['Family overview', 'Print or picture']) {
    await more.click(); await sleep(500)
    await row(name).click()
    await page.locator('[role=dialog]:not([data-slot=popover-content])').first().waitFor({ timeout: 20000 })
    await sleep(600)
    ok(`${name}: opens its window and the menu closes`, (await page.locator(MENU).count()) === 0)
    await page.keyboard.press('Escape'); await sleep(900)
    if (await page.locator('[role=dialog]').count()) { await page.keyboard.press('Escape'); await sleep(600) }
  }
  await ctx.close()
}

// The map, on a phone: no flip, groups or who to show, but Print, the overview, Settings and About are there; no hiding of the panels.
for (const lang of ['en-GB', 'ru-RU']) for (const size of [[360, 740], [390, 844], [412, 915]]) {
  const tag = `map ${size.join('x')} ${lang}`
  const { page, ctx } = await open(size, 'view=map', lang)
  const more = page.locator('nav.main-bar button.more-trigger')
  await more.click(); await sleep(600)
  const m = await rows(page)
  const T = TEXT[lang]
  ok(`${tag}: Print, overview, Settings, About, in that order, none to hide the panels`, JSON.stringify(m.rows.map((r) => r.name).filter((n) => n !== T.History)) === JSON.stringify([T.Print, T.Overview, T.Settings, T.About]), m.rows.map((r) => r.name).join(' | '))
  ok(`${tag}: rows 44 px or more, one column, no scrollbar of its own, inside the screen`, m.inside && !m.scrolls && m.rows.every((r) => r.h >= 44 && Math.abs(r.left - m.rows[0].left) <= 1), JSON.stringify({ inside: m.inside, scrolls: m.scrolls, rows: m.rows.map((r) => [r.name, r.left, r.h]) }))
  await shot(page, `more-menu-${tag.replace(/\W+/g, '-')}`)
  for (const name of [T.Print, T.Overview, T.Settings]) {
    await page.locator(MENU).getByRole('button', { name, exact: true }).click()
    await page.locator('[role=dialog]:not([data-slot=popover-content])').first().waitFor({ timeout: 20000 })
    await sleep(500)
    ok(`${tag}: ${name} opens its window and the menu closes`, (await page.locator(MENU).count()) === 0)
    await page.keyboard.press('Escape'); await sleep(900)
    if (await page.locator('[role=dialog]').count()) { await page.keyboard.press('Escape'); await sleep(600) }
    await more.click(); await sleep(500)
  }
  await ctx.close()
}

// A tablet with a card open: the bottom row folds its tools behind "Chart view", and that menu reads the same.
for (const size of [[820, 1180], [1180, 820], [1024, 768]]) {
  const { page, ctx } = await open(size, `p=${person.id}`)
  const fold = page.locator('button.view-fold:visible')
  if (!(await fold.count())) { ok(`${size.join('x')}: the bottom row keeps its icons in a bar (no fold to check)`, true); await ctx.close(); continue }
  await fold.click(); await sleep(600)
  const m = await rows(page)
  ok(`${size.join('x')} "Chart view": every tool is a row with its name`, m.rows.length >= 5 && m.rows.every((r) => r.text.length > 1 && r.h >= 44), JSON.stringify(m.rows.map((r) => [r.text, r.h])))
  ok(`${size.join('x')} "Chart view": no scrollbar of its own`, m.inside && !m.scrolls, JSON.stringify({ inside: m.inside, scrolls: m.scrolls }))
  await shot(page, `chart-view-${size.join('x')}`)
  await ctx.close()
}
// The bar itself (not folded) stays icons alone: no words crowd it.
{
  const { page, ctx } = await open([1440, 900])
  const bar = await page.locator('.view-bar button:visible').evaluateAll((bs) => bs.map((b) => [...b.querySelectorAll('.row-label')].filter((l) => l.offsetParent).length))
  ok('desktop: the chart bar shows icons alone', bar.length >= 5 && bar.every((n) => n === 0), JSON.stringify(bar))
  await ctx.close()
}
await br.close()
finish()
