// Under a finger every select is one box (44 px, 16 px words, nothing cut off) whose list stays in the window and is as wide as the
// box; every line of tabs shows whole words, keeps the chosen one in sight and has no arrows; in the five longest languages, and
// with large system text.
import { readFileSync } from 'node:fs'
import { browser, finish, ok, O, COOKIE, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'

const graph = await fetch(`${O}/api/v1/graph`, { headers: { cookie: COOKIE, origin: O } }).then((r) => r.json())
const person = graph.persons.find((p) => p.givenName === 'Basil') ?? graph.persons[0]
const br = await browser()
const words = (lang) => (lang === 'en' ? {} : JSON.parse(readFileSync(new URL(`../../locales/${lang}.json`, import.meta.url), 'utf8')))
async function app(size, lang, text = 1) {
  const ctx = await br.newContext({ viewport: size, isMobile: true, hasTouch: true, deviceScaleFactor: 1, locale: lang })
  await ctx.addCookies([...cookiesFor(O, COOKIE), { name: 'folkbranch-lang', value: lang, url: O }])
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage()
  const go = async (query) => { await page.goto(`${O}/${query}`); await page.locator('.pcard').first().waitFor({ timeout: 60000 }); if (text !== 1) await page.addStyleTag({ content: `:root { --text-xs: ${14 * text}px; --text-sm: ${15 * text}px; --text-base: ${16 * text}px } .panel-tabs.panel-tabs > * { font-size: ${14 * text}px !important }` }); await sleep(1500) }
  return { page, ctx, go }
}

/** Words that run past an edge that cuts them, sideways or up and down. */
const cut = (el) => {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), out = [], box = el.getBoundingClientRect()
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.nodeValue.trim()) continue
    // Too long for three lines, it ends in an ellipsis: that is said, not cut.
    const clamp = n.parentElement.closest('.truncate')
    if (clamp && clamp.scrollHeight > clamp.clientHeight + 1 && getComputedStyle(clamp).webkitLineClamp !== 'none') continue
    const r = document.createRange(); r.selectNodeContents(n)
    for (const b of r.getClientRects()) if (b.left < box.left - 1 || b.right > box.right + 1 || b.top < box.top - 1 || b.bottom > box.bottom + 1) { out.push(n.nodeValue.trim()); break }
  }
  return out
}
async function selectsOf(page, tag) {
  const all = page.locator('[data-kit=select]:visible, [data-kit=picker]:visible')
  const n = await all.count()
  for (let i = 0; i < Math.min(n, 5); i++) {
    const el = all.nth(i)
    await el.scrollIntoViewIfNeeded(); await sleep(150)
    const name = `${tag}: ${await el.evaluate((e) => e.getAttribute('aria-label') || e.textContent)}`
    const m = await el.evaluate((e) => { const b = e.getBoundingClientRect(), a = e.querySelector(':scope > svg, :scope > :last-child > svg').getBoundingClientRect(), w = e.firstElementChild.getBoundingClientRect(); return { h: b.height, w: b.width, font: parseFloat(getComputedStyle(e).fontSize), gap: a.left - w.right, end: b.right - a.right, border: parseFloat(getComputedStyle(e).borderTopWidth) } })
    const lost = await el.evaluate(cut)
    ok(`${name}: one box, 44 px tall, 16 px words, the chevron clear of them`, m.h >= 43.5 && m.font >= 16 && m.gap >= 4 && m.end >= 6 && m.border >= 1 && lost.length === 0, JSON.stringify({ ...m, lost }))
    await el.tap(); await sleep(400)
    const list = page.locator('[role=listbox]:visible').last()
    if (!(await list.count())) { ok(`${name}: its list opens`, false); continue }
    const o = await list.evaluate((e) => {
      const box = e.closest('[data-slot=popover-content]') ?? e, r = box.getBoundingClientRect(), items = [...e.querySelectorAll('[role=option]')]
      const view = [e, ...e.querySelectorAll('*')].find((x) => x.scrollHeight > x.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(x).overflowY))
      return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + .5 && r.bottom <= innerHeight + .5, w: r.width, n: items.length, small: items.filter((i) => i.getBoundingClientRect().height < 43.5).length, font: Math.min(...items.map((i) => parseFloat(getComputedStyle(i).fontSize))), wide: items.filter((i) => i.scrollWidth > i.clientWidth + 1).length, says: !view || getComputedStyle(view).maskImage !== 'none' || view.matches('.person-list') }
    })
    ok(`${name}: the list is in the window, as wide as the box, its lines whole and 44 px tall, and it says when there is more`, o.inside && o.w >= m.w - 2.5 && o.n > 0 && !o.small && !o.wide && o.font >= 16 && o.says, JSON.stringify(o))
    await page.keyboard.press('Escape'); await sleep(250)
  }
  return n
}
for (const [label, size] of [['tablet', { width: 820, height: 1180 }], ['phone', { width: 390, height: 844 }]])
  for (const lang of ['en', 'de']) {
    const { page, ctx, go } = await app(size, lang), w = words(lang), L = (k, en) => w[k] ?? en ?? k
    await go(`?p=${person.id}`)
    for (const tab of ['Details_info', 'Family']) { await page.locator('aside.panel [role=tab]', { hasText: L(tab, tab === 'Family' ? 'Family' : 'Details') }).first().tap(); await sleep(900); ok(`${label} ${lang}: ${tab} has selects`, (await selectsOf(page, `${label} ${lang} ${tab}`)) > 0) }
    await go('')
    const settings = page.locator(`button[aria-label^="${L('Settings')}"]:visible`).first()
    if (!(await settings.count())) { await page.locator('nav.main-bar .more-trigger').tap(); await sleep(400) }
    await page.locator(`button[aria-label^="${L('Settings')}"]:visible`).first().tap(); await sleep(900)
    for (const section of ['My account', 'Users and access', 'AI']) {
      const back = page.locator('[data-settings-back]:visible'); if (await back.count()) { await back.tap(); await sleep(250) }
      await page.locator('.settings-window nav button').filter({ hasText: new RegExp(`^${L(section)}$`) }).first().tap(); await sleep(1000)
      // The selects of this page are in its forms, which wait behind their buttons.
      if (section === 'Users and access') { await page.getByRole('button', { name: L('Invite someone') }).tap(); await sleep(400) }
      ok(`${label} ${lang}: ${section} has selects`, (await selectsOf(page, `${label} ${lang} ${section}`)) > 0)
    }
    await shot(page, `selects-${label}-${lang}`)
    await ctx.close()
  }

for (const lang of ['de', 'fr', 'pl', 'pt-BR', 'uk'])
  for (const [label, size, text] of [['tablet', { width: 820, height: 1180 }, 1], ['tablet, text 130 %', { width: 820, height: 1180 }, 1.3], ['phone', { width: 390, height: 844 }, 1]]) {
    const { page, ctx, go } = await app(size, lang, text)
    await go(`?p=${person.id}`)
    const row = page.locator('aside.panel .panel-tabs')
    const bad = []
    const y = (await row.boundingBox()).y
    for (let i = 0, n = await row.locator('[role=tab]').count(); i < n; i++) {
      const tab = row.locator('[role=tab]').nth(i)
      await tab.tap(); await sleep(750)
      const m = await row.evaluate((e, i) => { const r = e.getBoundingClientRect(), one = e.children[i], o = one.getBoundingClientRect(); const full = e.scrollWidth <= e.clientWidth + 1, mid = Math.abs(o.left + o.width / 2 - r.left - r.width / 2), ends = e.scrollLeft < 2 || e.scrollLeft + e.clientWidth > e.scrollWidth - 2; return { name: one.textContent, on: one.dataset.state === 'active', whole: o.left >= r.left - 1 && o.right <= r.right + 1, middle: full || ends || mid < 30, h: o.height, arrows: [...e.parentElement.querySelectorAll('.tab-arrow')].filter((a) => a.checkVisibility()).length } }, i)
      const lost = await tab.evaluate(cut)
      const moved = Math.abs((await row.boundingBox()).y - y)
      if (!m.on || !m.whole || !m.middle || m.h < (label === 'phone' ? 39.5 : 43.5) || m.arrows || lost.length || (label !== 'phone' && moved > 1)) bad.push(JSON.stringify({ ...m, lost, moved }))
    }
    ok(`${lang} ${label}: every tab is a whole word, stands in sight when chosen, and the line does not move`, bad.length === 0, bad.slice(0, 3).join(' | '))
    if (label !== 'tablet') await shot(page, `tabs-${lang}-${label.slice(0, 6)}${text}`)
    await ctx.close()
  }
await br.close()
finish()
