// The card's six tabs are all in view, in every language and at every size: they share the row and, when the card is too
// narrow, break onto a second row; none is cut off at the card's edge and the row never scrolls sideways. And the Family tab:
// every relative is one row of the same height, a long name wrapping inside it to a second line (full name in the title)
// without growing it unevenly, nothing over anything else.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const r = await fetch(`${O}/api/v1/graph`, { headers: { cookie: COOKIE, origin: O } })
const { persons } = await r.json()
const person = persons.find((p) => p.givenName === 'Basil') ?? persons[0]
const br = await browser()

for (const lang of ['en', 'ru', 'de'])
  for (const [label, size] of [['1440', { width: 1440, height: 900 }], ['914', { width: 914, height: 992 }], ['phone 390', { width: 390, height: 844 }], ['phone 320', { width: 320, height: 568 }]]) {
    const { page, ctx, errors } = await open(br, size, { lang })
    await page.goto(`${O}/?p=${person.id}`)
    const strip = page.locator('aside.panel .panel-tabs')
    await strip.waitFor({ timeout: 60000 })
    await sleep(900)
    const s = await strip.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const tabs = [...el.querySelectorAll('[role=tab]')].map((t) => { const b = t.getBoundingClientRect(); return { name: t.textContent, l: b.left, r: b.right, t: b.top, b: b.bottom, cut: t.scrollWidth > t.clientWidth + 1 } })
      const overlap = tabs.some((a, i) => tabs.some((c, j) => j > i && a.l < c.r - 1 && c.l < a.r - 1 && a.t < c.b - 1 && c.t < a.b - 1))
      return { tabs, box: { l: box.left, r: box.right, t: box.top, b: box.bottom }, scrolls: el.scrollWidth > el.clientWidth + 1, rows: new Set(tabs.map((t) => Math.round(t.t))).size, overlap }
    })
    const tag = `${lang} ${label}`
    ok(`${tag}: all six tabs are there`, s.tabs.length === 6, s.tabs.map((t) => t.name).join(', '))
    ok(`${tag}: every tab lies whole inside the row, none cut at the card's edge`, s.tabs.every((t) => t.l >= s.box.l - 0.5 && t.r <= s.box.r + 0.5 && t.t >= s.box.t - 0.5 && t.b <= s.box.b + 0.5 && !t.cut), JSON.stringify(s.tabs.map((t) => [t.name, Math.round(t.l), Math.round(t.r)])))
    ok(`${tag}: the row does not scroll sideways and has no fade`, !s.scrolls && !(await strip.evaluate((el) => el.hasAttribute('data-more-end') || getComputedStyle(el).maskImage !== 'none')))
    ok(`${tag}: tabs do not overlap, at most two rows`, !s.overlap && s.rows <= 2, `${s.rows} row(s)`)
    await shot(page, `card-tabs-${lang}-${label.replace(' ', '-')}`)
    // The last tab is reachable by keyboard and by a press, and stays in view.
    await strip.getByRole('tab').last().click(); await sleep(300)
    const last = await strip.getByRole('tab').last().boundingBox()
    ok(`${tag}: the last tab opens and stays inside the window`, last.x >= 0 && last.x + last.width <= size.width + 0.5 && (await strip.getByRole('tab').last().getAttribute('data-state')) === 'active')

    if (lang === 'en') {
      await strip.getByRole('tab', { name: 'Family', exact: true }).click(); await sleep(700)
      const rows = await page.locator('aside.panel [data-relative-row]').evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); const nm = e.querySelector('[data-row-name]'); return { h: Math.round(b.height), l: b.left, r: b.right, t: b.top, b: b.bottom, title: e.title, cutName: nm.scrollWidth > nm.clientWidth + 1, over: e.scrollWidth > e.clientWidth + 1 } }))
      const panel = await page.locator('aside.panel').boundingBox()
      ok(`${tag}: the Family tab shows relatives as rows with a full-name title`, rows.length >= 3 && rows.every((x) => x.title.length > 0), `${rows.length} rows`)
      const kids = rows.filter((x) => x.title.startsWith('Elijah') || x.title.startsWith('Vera') || x.title.startsWith('Nicholas') || x.title.startsWith('Sophia') || x.title.startsWith('Leo'))
      const hs = kids.map((x) => x.h)
      ok(`${tag}: the child rows are one height (a long name does not make its row taller than its neighbours')`, kids.length >= 4 && Math.max(...hs) - Math.min(...hs) <= 2, hs.join(','))
      ok(`${tag}: rows stay inside the card and do not overlap`, rows.every((x, i) => x.l >= panel.x - 1 && x.r <= panel.x + panel.width + 1 && !x.over && rows.every((y, j) => j <= i || x.b <= y.t + 1 || y.b <= x.t + 1)))
      await shot(page, `card-tabs-family-${label.replace(' ', '-')}`)
    }
    ok(`${tag}: no script errors`, errors.length === 0, errors.join('; '))
    await ctx.close()
  }
await br.close()
finish()
