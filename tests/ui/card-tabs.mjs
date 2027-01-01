// The seven tabs share one line. Narrow cards scroll to bring the selected tab into view.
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
    await strip.getByRole('tab').first().waitFor({ timeout: 60000 })
    await sleep(900)
    const s = await strip.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const tabs = [...el.querySelectorAll('[role=tab]')].map((t) => { const b = t.getBoundingClientRect(); return { name: t.textContent, l: b.left, r: b.right, t: b.top, b: b.bottom, cut: t.scrollWidth > t.clientWidth + 1 } })
      const overlap = tabs.some((a, i) => tabs.some((c, j) => j > i && a.l < c.r - 1 && c.l < a.r - 1 && a.t < c.b - 1 && c.t < a.b - 1))
      return { tabs, box: { l: box.left, r: box.right, t: box.top, b: box.bottom }, scrolls: el.scrollWidth > el.clientWidth + 1, rows: new Set(tabs.map((t) => Math.round(t.t))).size, overlap }
    })
    const tag = `${lang} ${label}`
    ok(`${tag}: all seven tabs are there`, s.tabs.length === 7, s.tabs.map((t) => t.name).join(', '))
    ok(`${tag}: only text tabs, no duplicate section picker`, await page.locator('aside.panel .panel-tabstrip :is([role=tab] svg, [aria-haspopup=menu])').count() === 0)
    ok(`${tag}: labels fit without wrapping`, s.tabs.every((t) => !t.cut))
    ok(`${tag}: tabs share one row`, !s.overlap && s.rows === 1)
    if (size.width <= 390) ok(`${tag}: narrow tab strip scrolls`, s.scrolls)
    await shot(page, `card-tabs-${lang}-${label.replace(' ', '-')}`)
    // The last tab is reachable by keyboard and by a press, and stays in view.
    await strip.getByRole('tab').last().click(); await sleep(300)
    const last = await strip.getByRole('tab').last().boundingBox()
    ok(`${tag}: the last tab opens and stays inside the window`, last.x >= 0 && last.x + last.width <= size.width + 0.5 && (await strip.getByRole('tab').last().getAttribute('data-state')) === 'active')

    if (lang === 'en' || size.width === 320) {
      await strip.locator('[id$="-trigger-family"]').click(); await sleep(700)
      if (lang === 'ru' && size.width === 320) {
        // The controls fit their row even when a word like «родной» has split in half.
        const words = await page.locator('[data-relative-row] [data-kit=select]').evaluateAll(fields => fields.flatMap(field => {
          const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT)
          const spans = []
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            for (const word of node.data.matchAll(/\p{L}+/gu)) {
              const range = document.createRange()
              range.setStart(node, word.index)
              range.setEnd(node, word.index + word[0].length)
              spans.push({ word: word[0], lines: range.getClientRects().length })
            }
          }
          return spans
        }))
        ok(`${tag}: relationship and certainty wrap between words`, words.length >= 2 && words.every(w => w.lines === 1), JSON.stringify(words.filter(w => w.lines !== 1)))
      }
      if (size.width === 320) {
        const inside = await page.locator('[data-relative-row] [data-action=unlink]').evaluateAll(buttons => buttons.map(button => {
          const row = button.closest('[data-relative-row]').getBoundingClientRect()
          const rect = button.getBoundingClientRect()
          return rect.top >= row.top && rect.bottom <= row.bottom && rect.left >= row.left && rect.right <= row.right
        }))
        ok(`${tag}: unlink stays in its own relative's row`, inside.length > 0 && inside.every(Boolean), JSON.stringify(inside))
      }
      const choices = await page.locator('aside.panel [data-kit=segmented]').evaluateAll((groups) => groups.map((group) => {
        const buttons = [...group.querySelectorAll('[role=radio]')]
        const bounds = group.getBoundingClientRect()
        const active = group.querySelector('[aria-checked=true]').getBoundingClientRect()
        const last = buttons.at(-1)
        const single = buttons.every((button) => button.offsetTop === last.offsetTop && getComputedStyle(button).whiteSpace === 'nowrap')
        const x = group.scrollLeft
        group.scrollLeft = group.scrollWidth
        const reachable = last.getBoundingClientRect().right <= bounds.right + 1
        group.scrollLeft = x
        return single && reachable && active.left >= bounds.left - 1 && active.right <= bounds.right + 1
      }))
      ok(`${tag}: both marriage controls stay on one line with the selected option visible and the last reachable`, choices.length >= 2 && choices.every(Boolean), JSON.stringify(choices))
    }
    if (lang === 'en') {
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
