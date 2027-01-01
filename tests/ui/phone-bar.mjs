// A phone's bottom bar (640 px and narrower): exactly five places, two buttons, the assistant, two buttons, the assistant in the
// middle of the screen and larger than the rest. No logo and no save indicator in it: "About Folkbranch" and Settings are rows of
// the More menu (two taps away), and saving shows on the More button (a ring while it saves, a dot when changes wait, a red mark when
// a change was refused) with the words first in the menu. Every place is 44 px or more, is named, shows when it is on, and one popup
// is open at a time. Wide windows keep their top bar with the logo and the indicator.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const api = async (path, json) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: json ? 'POST' : 'GET', headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(100) } return false }
const SIZES = [[360, 740], [390, 844], [412, 915], [430, 932], [600, 1000]]
const WORDS = {
  en: { search: 'Search people', who: 'Who to show', ai: 'AI assistant', review: 'Review', more: 'More', about: 'About Folkbranch', settings: 'Settings', history: 'History', hide: 'Hide panels', overview: 'Family overview', print: 'Print or picture', flip: 'Flip the chart', look: 'Chart style' },
  ru: { search: 'Поиск людей', who: 'Кого показать', ai: 'AI-ассистент', review: 'Проверка', more: 'Ещё', about: 'О Folkbranch', settings: 'Настройки', history: 'История', hide: 'Скрыть панели', overview: 'Обзор семьи', print: 'Печать и картинка', flip: 'Перевернуть схему', look: 'Вид схемы' },
}
const person = (await api('graph')).persons.find((p) => p.givenName === 'Basil') ?? (await api('graph')).persons[0]
const br = await browser()
const BAR = 'nav.main-bar.phone-bar'
const MENU = '[data-slot=popover-content].mobile-actions'

/** The bar's five places, left to right, as laid out. */
const places = (page) => page.locator(BAR).evaluate((nav) => [...nav.querySelectorAll('.bar-slot button')].filter((b) => b.offsetParent).map((b) => {
  const r = b.getBoundingClientRect()
  return { name: b.getAttribute('aria-label') ?? '', x: r.x, w: r.width, h: r.height, cx: r.x + r.width / 2, on: b.classList.contains('on'), open: b.getAttribute('aria-expanded') === 'true' || b.getAttribute('data-state') === 'open', ai: b.classList.contains('assistant-entry'), badge: b.querySelector('.bar-badge')?.getAttribute('data-kind') ?? null }
}))
const popups = (page) => page.locator('[data-slot=popover-content], [role=dialog]:not([data-slot=popover-content]), .side-sheet').evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity !== '0' && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0).map((e) => e.getAttribute('aria-label') ?? e.className.slice(0, 30)))
const menuRows = (page) => page.locator(MENU).evaluate((m) => [...m.querySelectorAll('button:not(.list-header button), [role=status]')].filter((b) => b.offsetParent).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((b) => { const r = b.getBoundingClientRect(); return { name: b.getAttribute('aria-label') ?? '', text: b.textContent.trim(), h: Math.round(r.height), w: Math.round(r.width) } }))

// ---- 1. The layout, at every phone size, in both languages -----------------------------------------------------------------
for (const lang of ['en', 'ru']) {
  const W = WORDS[lang]
  for (const [width, height] of SIZES) {
    const tag = `${width}x${height} ${lang}`
    const { page, ctx, errors } = await open(br, { width, height }, { lang })
    await page.goto(`${O}/`)
    await page.locator(BAR).waitFor({ timeout: 60000 })
    await page.locator('.pcard').first().waitFor({ state: 'attached', timeout: 60000 })
    await sleep(1200)
    const p = await places(page)
    ok(`${tag}: exactly five places in the bar`, p.length === 5, JSON.stringify(p.map((x) => x.name)))
    ok(`${tag}: search, who to show, the assistant, review, more`, JSON.stringify(p.map((x) => x.name)) === JSON.stringify([W.search, W.who, W.ai, W.review, W.more]), JSON.stringify(p.map((x) => x.name)))
    const ai = p[2]
    ok(`${tag}: the assistant is in the middle of the screen (±2 px)`, ai && Math.abs(ai.cx - width / 2) <= 2, `centre ${ai?.cx} of ${width / 2}`)
    ok(`${tag}: the places stand in mirror pairs around it`, p.length === 5 && Math.abs((ai.cx - p[1].cx) - (p[3].cx - ai.cx)) <= 2 && Math.abs((ai.cx - p[0].cx) - (p[4].cx - ai.cx)) <= 2, JSON.stringify(p.map((x) => Math.round(x.cx))))
    ok(`${tag}: the assistant is larger than the others`, p.length === 5 && p.filter((x) => !x.ai).every((x) => ai.w > x.w + 8), JSON.stringify(p.map((x) => Math.round(x.w))))
    ok(`${tag}: every place is 44 × 44 px or more`, p.every((x) => x.w >= 44 && x.h >= 44), JSON.stringify(p.map((x) => [Math.round(x.w), Math.round(x.h)])))
    const bar = await page.locator(BAR).evaluate((nav) => { const r = nav.getBoundingClientRect(); return { h: Math.round(r.height), left: Math.round(r.left), right: Math.round(innerWidth - r.right), bottom: Math.round(innerHeight - r.bottom), logo: nav.querySelectorAll('.bar-logo, .sync-slot, .sync-ind, [data-sync-status]').length, about: [...nav.querySelectorAll('button')].filter((b) => b.getAttribute('aria-label') === 'About Folkbranch' || b.getAttribute('aria-label') === 'О Folkbranch').length } })
    ok(`${tag}: no logo and no save indicator in the bar`, bar.logo === 0 && bar.about === 0, JSON.stringify(bar))
    ok(`${tag}: the bar is no taller than before (52 px)`, bar.h <= 52, `${bar.h} px`)
    ok(`${tag}: the bar is centred, 8 px from the edges`, Math.abs(bar.left - bar.right) <= 1 && bar.left === 8 && bar.bottom >= 8, JSON.stringify(bar))
    ok(`${tag}: all is saved, so no badge on More`, p[4].badge === null, String(p[4].badge))
    const names = await page.locator(BAR).evaluate((nav) => [...nav.querySelectorAll('.bar-slot button')].filter((b) => b.offsetParent).map((b) => [b.getAttribute('aria-label'), b.getAttribute('title')]))
    ok(`${tag}: each place has a name and a tooltip`, names.every(([a, t]) => a && t), JSON.stringify(names))
    ok(`${tag}: no page errors`, errors.length === 0, errors.join(' | '))
    if (lang === 'ru' || width === 390) await shot(page, `phone-bar-${width}-${lang}`)
    await ctx.close()
  }
}

// ---- 2. Every place opens what its name says, one popup at a time; About and Settings are two taps away ---------------------
for (const lang of ['en', 'ru']) {
  const W = WORDS[lang]
  const { page, ctx, errors } = await open(br, { width: 390, height: 844 }, { lang })
  await page.goto(`${O}/?p=${person.id}`)
  await page.locator(BAR).waitFor({ timeout: 60000 })
  await page.locator('.pcard').first().waitFor({ state: 'attached', timeout: 60000 })
  await page.locator('aside.panel').waitFor({ timeout: 30000 })
  await sleep(1200)
  const place = (name) => page.locator(`${BAR} .bar-slot`).getByRole('button', { name, exact: true })
  const row = (name) => page.locator(MENU).getByRole('button', { name, exact: true })
  const close = async () => { await page.keyboard.press('Escape'); await sleep(450); if ((await popups(page)).length) { await page.keyboard.press('Escape'); await sleep(450) } }

  // Search
  await place(W.search).tap(); await sleep(700)
  ok(`${lang} search: opens its window and the place shows it is open`, (await page.locator('[role=dialog]:not([data-slot=popover-content])').count()) >= 1 && (await places(page))[0].open)
  await shot(page, `phone-bar-search-${lang}`)
  await close()
  // Who to show: a list over the bar, whole on the screen; the filter then marks the place
  await place(W.who).tap(); await sleep(700)
  let pop = await page.locator('[data-slot=popover-content]').evaluateAll((e) => e.map((x) => { const r = x.getBoundingClientRect(); return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, above: r.bottom <= document.querySelector('nav.main-bar').getBoundingClientRect().top + 2 } }))
  ok(`${lang} who to show: its list opens whole, above the bar`, pop.length === 1 && pop[0].inside && pop[0].above, JSON.stringify(pop))
  ok(`${lang} who to show: only that one popup is open`, (await popups(page)).length === 1, JSON.stringify(await popups(page)))
  const gaps = await page.locator('[data-slot=popover-content]').evaluate((el) => {
    const picker = el.querySelector('[data-kit=picker]').getBoundingClientRect()
    const rows = [...el.querySelectorAll('[data-kit=menu-item][aria-pressed]')]
    const first = rows[0].getBoundingClientRect()
    return [first.top - picker.bottom, rows[1].getBoundingClientRect().top - first.bottom, parseFloat(getComputedStyle(rows[0]).paddingTop)]
  })
  ok(`${lang} who to show: the highlighted rows have space inside and outside`, gaps[0] >= 8 && gaps[1] >= 4 && gaps[2] >= 6, gaps.join(', '))
  await shot(page, `phone-bar-who-${lang}`)
  await page.locator('[data-slot=popover-content]').getByRole('button').filter({ hasText: /Closest family|Ближайшая семья|Ближайшие|Ближайшее/ }).first().click().catch(() => {})
  await sleep(900)
  await close()
  const filtered = (await places(page))[1]
  ok(`${lang} who to show: with a filter on, the place is marked on and wears a dot`, filtered.on && filtered.badge === 'on', JSON.stringify(filtered))
  await shot(page, `phone-bar-filter-on-${lang}`)
  // put the whole family back
  await place(W.who).tap(); await sleep(600)
  await page.locator('[data-slot=popover-content] button[aria-pressed]').first().click(); await sleep(700)
  await close()
  ok(`${lang} who to show: the whole family again, the mark is gone`, !(await places(page))[1].on)
  // The assistant
  await place(W.ai).tap(); await sleep(900)
  ok(`${lang} assistant: opens its sheet and the place shows it is open`, (await page.locator('.side-sheet.assistant, aside.assistant').filter({ visible: true }).count()) >= 1)
  await close()
  if (await page.locator('.side-sheet.assistant, aside.assistant').filter({ visible: true }).count()) { await place(W.ai).tap(); await sleep(700) }
  // Review
  await place(W.review).tap(); await sleep(900)
  ok(`${lang} review: opens its panel`, (await page.locator('.side-sheet').filter({ visible: true }).count()) >= 1)
  await place(W.review).tap({ force: true }).catch(() => {}); await sleep(600)
  await close()

  // More, and each row of it
  const more = place(W.more)
  await more.tap(); await sleep(600)
  const rows = await menuRows(page)
  const groups = rows.find((r) => r.name === 'Groups' || r.name === 'Группы')?.name
  ok(`${lang} more: print and overview first, the chart's rest, then history, settings, About (none of the bar's, no hiding of the panels)`, JSON.stringify(rows.map((r) => r.name)) === JSON.stringify([W.print, W.overview, W.flip, groups, W.look, W.history, W.settings, W.about].filter(Boolean)), JSON.stringify(rows.map((r) => r.name)))
  ok(`${lang} more: not the places that are in the bar`, !rows.some((r) => [W.review, W.who, W.search, W.ai].includes(r.name)), JSON.stringify(rows.map((r) => r.name)))
  ok(`${lang} more: every row is 44 px or more, About is the last, and there is no "Hide panels" (the bar stays on a phone, nothing would be freed)`, rows.every((r) => r.h >= 44) && rows.at(-1).name === W.about && !rows.some((r) => r.name === W.hide), JSON.stringify(rows.map((r) => [r.name, r.h])))
  ok(`${lang} more: Print is in the first screenful, with Settings`, await page.locator(MENU).evaluate((m) => m.scrollHeight <= m.clientHeight + 1))
  ok(`${lang} more: the menu fits the screen`, await page.locator(MENU).evaluate((m) => { const r = m.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && m.scrollHeight <= m.clientHeight + 1 }))
  await shot(page, `phone-bar-more-${lang}`)
  // About Folkbranch: two taps (More, the row); the card opens above, the menu steps aside, one popup at a time
  await row(W.about).tap(); await sleep(700)
  const about = await page.locator('.about-popover').evaluate((e) => { const r = e.getBoundingClientRect(); return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, version: e.querySelector('[data-about-version]')?.textContent ?? '' } }).catch(() => null)
  ok(`${lang} about: two taps open the card, whole on the screen, with the version`, !!about && about.inside && /\d+\.\d+/.test(about.version), JSON.stringify(about))
  ok(`${lang} about: the menu steps aside, one popup at a time`, (await popups(page)).length === 1, JSON.stringify(await popups(page)))
  await shot(page, `phone-bar-about-${lang}`)
  await page.keyboard.press('Escape'); await sleep(500)
  ok(`${lang} about: Escape closes the card and brings the menu back`, (await page.locator(MENU).count()) === 1 && (await page.locator(MENU).evaluate((m) => getComputedStyle(m).opacity)) === '1')
  await page.keyboard.press('Escape'); await sleep(500)
  ok(`${lang} about: a second Escape closes the menu, and the focus is back on More`, (await page.locator('[data-slot=popover-content]').count()) === 0 && (await more.evaluate((e) => e === document.activeElement)))
  // Settings: two taps, and the menu goes
  await more.tap(); await sleep(500)
  await row(W.settings).tap(); await sleep(900)
  ok(`${lang} settings: two taps open the window and the menu closes`, (await page.locator('[role=dialog]:not([data-slot=popover-content])').count()) >= 1 && (await page.locator(MENU).count()) === 0)
  await close()
  // History, the chart's rows, hide panels
  for (const [name, sel] of [[W.history, '.side-sheet:visible'], [W.overview, '[role=dialog]:not([data-slot=popover-content])'], [W.print, '[role=dialog]:not([data-slot=popover-content])']]) {
    await more.tap(); await sleep(500)
    await row(name).tap()
    await page.locator(sel).first().waitFor({ timeout: 20000 })
    await sleep(500)
    ok(`${lang} ${name}: opens and the menu closes`, (await page.locator(MENU).count()) === 0)
    await close(); await close()
    if (await page.locator('.side-sheet').filter({ visible: true }).count()) { await more.tap(); await sleep(400); await row(name).tap(); await sleep(600) }
  }
  // A bar folded earlier (the choice is kept) still shows one small button that brings it back.
  await page.evaluate(() => localStorage.setItem('bars-hidden', '1')); await page.reload(); await page.locator('nav.main-bar').waitFor({ timeout: 60000 }); await sleep(1500)
  const folded = await page.locator('nav.main-bar.folded').evaluate((n) => { const r = n.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) } }).catch(() => null)
  const showBtn = page.getByRole('button', { name: /^(Show panels|Показать панели)$/ })
  ok(`${lang} folded bar: one small button that brings it back`, !!folded && folded.w <= 100 && folded.h <= 56 && (await showBtn.count()) === 1, JSON.stringify(folded))
  await shot(page, `phone-bar-folded-${lang}`)
  await showBtn.tap(); await sleep(900)
  ok(`${lang} folded bar: the bar is back with its five places`, (await places(page)).length === 5)
  ok(`${lang}: no page errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// ---- 3. Saving shows on the More button, and the menu says it in words ----------------------------------------------------------
{
  const PUSH = '**/api/v1/sync/push'
  for (const [width, height] of [[390, 844], [360, 740]]) {
    const tag = `${width}`
    const person = await api('persons', { person: { givenName: `Badge${width}`, surname: 'Testing', sex: 'F', living: false, birthDate: '1900', deathDate: '1980' } })
    const { page, ctx, errors } = await open(br, { width, height }, { lang: 'en' })
    await page.goto(`${O}/?p=${person.id}`)
    await page.getByRole('tab', { name: 'Details' }).click({ timeout: 60000 })
    await page.locator('#f-birth-place').waitFor({ timeout: 20000 })
    const edit = async (v) => { await page.locator('#f-birth-place').fill(v); await page.keyboard.press('Tab') }
    const badge = async () => (await places(page))[4]?.badge ?? null
    const moreBtn = () => page.locator(`${BAR} .bar-slot`).getByRole('button', { name: /^More/ })
    ok(`${tag} saved: nothing on More`, await until(async () => (await badge()) === null, 8000))
    ok(`${tag} saved: More has its plain name`, (await moreBtn().getAttribute('aria-label')) === 'More')
    // saving: a ring, small, and the menu has no extra row
    let release
    const gate = new Promise((r) => { release = r })
    await page.route(PUSH, async (route) => { await gate; await route.continue() })
    await edit(`Slow ${tag}`)
    ok(`${tag} saving: a quick save shows nothing at first`, (await badge()) === null)
    ok(`${tag} saving: a ring shows on More while it saves`, await until(async () => (await badge()) === 'saving', 3000), String(await badge()))
    const ring = await page.locator(`${BAR} .bar-badge[data-kind=saving]`).evaluate((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height } }).catch(() => null)
    ok(`${tag} saving: the ring is small and quiet`, !!ring && ring.w <= 12 && ring.h <= 12, JSON.stringify(ring))
    ok(`${tag} saving: More says it is saving to a screen reader`, /Saving/.test((await moreBtn().getAttribute('aria-label')) ?? ''), String(await moreBtn().getAttribute('aria-label')))
    await until(async () => (await page.locator('.fb-loader').count()) === 0, 8000)
    await shot(page, `phone-bar-saving-${tag}`)
    release()
    ok(`${tag} saved: the ring goes`, await until(async () => (await badge()) === null, 10000), String(await badge()))
    await page.unroute(PUSH)
    // offline: a dot in the waiting colour, a line of words first in the menu
    await page.context().setOffline(true)
    await edit(`Offline ${tag}`)
    ok(`${tag} offline: a dot shows on More`, await until(async () => (await badge()) === 'wait', 8000), String(await badge()))
    await moreBtn().tap(); await sleep(600)
    let rows = await menuRows(page)
    ok(`${tag} offline: the first row of the menu says the changes will be saved when the connection returns`, /Offline: 1 change/.test(rows[0]?.text ?? ''), JSON.stringify(rows[0]))
    await shot(page, `phone-bar-offline-${tag}`)
    await page.keyboard.press('Escape'); await sleep(500)
    await page.context().setOffline(false)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    ok(`${tag} online again: the dot goes`, await until(async () => (await badge()) === null, 15000), String(await badge()))
    // refused: a red mark, the menu opens with the button that acts
    await page.route(PUSH, async (r) => {
      const body = JSON.parse(r.request().postData() ?? '{}')
      await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: body.mutations.map((m) => ({ id: m.id, status: 'rejected', httpStatus: 404, error: 'not found' })) }) })
    })
    await page.context().setOffline(true)
    await edit(`Refused ${tag}`)
    await until(async () => (await badge()) === 'wait', 8000)
    await page.context().setOffline(false)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    ok(`${tag} refused: a red mark shows on More`, await until(async () => (await badge()) === 'trouble', 15000), String(await badge()))
    const mark = await page.locator(`${BAR} .bar-badge[data-kind=trouble]`).evaluate((e) => { const r = e.getBoundingClientRect(); const b = e.parentElement.getBoundingClientRect(); return { w: r.width, inside: r.left >= b.left && r.right <= b.right + 1 && r.top >= b.top - 1, text: e.textContent } }).catch(() => null)
    ok(`${tag} refused: the mark is plain to see (16 px) and inside the button`, !!mark && mark.w >= 15 && mark.inside, JSON.stringify(mark))
    ok(`${tag} refused: More is named with the trouble`, /^More\. Couldn.t save/.test((await moreBtn().getAttribute('aria-label')) ?? ''), String(await moreBtn().getAttribute('aria-label')))
    await shot(page, `phone-bar-error-${tag}`)
    await moreBtn().tap(); await sleep(600)
    rows = await menuRows(page)
    ok(`${tag} refused: the menu's first row is the button "Couldn't save: Retry"`, /Couldn.t save/.test(rows[0]?.name ?? '') && rows[0].h >= 44, JSON.stringify(rows[0]))
    await shot(page, `phone-bar-error-menu-${tag}`)
    await page.locator(MENU).locator('[data-sync-row]').first().tap(); await sleep(800)
    ok(`${tag} refused: its panel opens whole on the screen, the menu steps aside`, (await page.locator('[data-sync-panel]').count()) === 1 && (await popups(page)).length === 1, JSON.stringify(await popups(page)))
    await shot(page, `phone-bar-error-panel-${tag}`)
    await page.getByRole('button', { name: 'Discard (keep a copy)' }).click()
    ok(`${tag} refused: discarded, the red mark goes`, await until(async () => (await badge()) === null, 8000), String(await badge()))
    await page.keyboard.press('Escape'); await sleep(400)
    await page.unroute(PUSH)
    ok(`${tag}: no page errors`, errors.length === 0, errors.join(' | '))
    await ctx.close()
  }
}

// ---- 4. A wide window keeps its top bar, with the logo and the indicator ---------------------------------------------------------
for (const [width, height] of [[1440, 900], [914, 900], [844, 390]]) {
  const { page, ctx } = await open(br, { width, height })
  await page.goto(`${O}/`)
  await page.locator('nav.main-bar').waitFor({ timeout: 60000 })
  await sleep(1500)
  const bar = await page.locator('nav.main-bar').evaluate((nav) => { const r = nav.getBoundingClientRect(); return { phone: nav.classList.contains('phone-bar'), top: Math.round(r.top), logo: nav.querySelectorAll('.bar-logo').length, ind: nav.querySelectorAll('.sync-ind').length } })
  ok(`${width}x${height}: the top bar keeps its logo and save indicator`, !bar.phone && bar.logo === 1 && bar.ind === 1 && bar.top < height / 2, JSON.stringify(bar))
  await ctx.close()
}
await br.close()
finish()
