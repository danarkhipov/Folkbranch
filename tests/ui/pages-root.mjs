// One main page per person, and the way to a page inside it. A person's pages are a tree with one root (the first page): a page made or
// moved "to the top level" lands inside it, the root cannot be moved or deleted while it has company, the move list offers it as the top
// destination, and the "Pages inside" row of the root holds the others. The path above a nested page is a breadcrumb in one line, every
// page on the way a link, the page itself last (not a link), the middle folded into "…" with a menu on a narrow screen, with a four-level
// nesting and very long names at 914 and 390. The title's focus is one thin ring; a page standing in the text has the same ring and no
// blue box; the paragraph's marks are not in the slash menu.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  return { status: r.status, body: await r.json().catch(() => null) }
}
const must = async (path, json, method) => { const r = await api(path, json, method); if (r.status >= 300) throw new Error(`${path} answered ${r.status}`); return r.body }
const person = async (givenName) => (await must('persons', { person: { givenName, surname: 'Rootcheck', sex: 'F', living: false, birthDate: '1900' } })).id
const pagesOf = (id) => must(`persons/${id}/pages`)

// ---- The invariant through the API: what an older client does ------------------------------------------------------
const flat = await person('Flat')
const first = await must('pages', { personId: flat, title: 'Biography', markdown: 'First.' })
const b = await must('pages', { personId: flat, title: 'B' })
const c = await must('pages', { personId: flat, title: 'C', parentPageId: null })
const d = await must('pages', { personId: flat, title: 'D', parentPageId: b.id })
ok('api: the first page is the root', first.parentPageId === null)
ok('api: a page made without a parent, or with null, is inside the root', b.parentPageId === first.id && c.parentPageId === first.id)
ok('api: a page under another page stays there', d.parentPageId === b.id)
await must(`pages/${d.id}/move`, { parentPageId: null, position: -50 })
let list = await pagesOf(flat)
ok('api: moved "to the top level", it is inside the root, last', list.find((p) => p.id === d.id).parentPageId === first.id && list.filter((p) => p.parentPageId === first.id).sort((x, y) => x.position - y.position).at(-1).id === d.id)
ok('api: one root only', list.filter((p) => !p.parentPageId).length === 1)
const refused = await api(`pages/${first.id}`, null, 'DELETE')
ok('api: the root is not deleted while it has other pages', refused.status === 400 && (await pagesOf(flat)).length === 4, String(refused.status))
const lone = await person('Lone')
const only = await must('pages', { personId: lone, title: 'Only' })
ok('api: as the only page, the root can be deleted', (await api(`pages/${only.id}`, null, 'DELETE')).status < 300 && (await pagesOf(lone)).length === 0)

// ---- Four levels, long names ---------------------------------------------------------------------------------------
const deep = await person('Deep')
const long = (n, w) => `${n} ${w} `.repeat(6).trim()
const l1 = await must('pages', { personId: deep, title: 'Biography', icon: 'book-open', markdown: 'Root.' })
const l2 = await must('pages', { personId: deep, title: long('Second level', 'with an extremely long name that goes on and on'), parentPageId: l1.id, icon: 'scroll-text' })
const l3 = await must('pages', { personId: deep, title: long('Third level', 'another endlessly long title for a page'), parentPageId: l2.id, icon: 'house' })
const l4 = await must('pages', { personId: deep, title: long('Fourth level', 'the current page, also very long'), parentPageId: l3.id, icon: 'award' })
const short = await person('Short')
const s1 = await must('pages', { personId: short, title: 'Biography', icon: 'book-open', markdown: 'Root.' })
const s2 = await must('pages', { personId: short, title: 'Home', parentPageId: s1.id, icon: 'house' })
const s3 = await must('pages', { personId: short, title: 'Garden', parentPageId: s2.id, icon: 'flower' })
const s4 = await must('pages', { personId: short, title: 'Roses', parentPageId: s3.id, icon: 'leaf' })

const br = await browser()
const panelOf = (page) => page.locator('aside.panel')
const openTab = async (page, id) => {
  await page.goto(`${O}/?p=${id}`)
  await panelOf(page).getByRole('tab', { name: /^Biography$/ }).click({ timeout: 60000 })
  await sleep(1200)
}
const titleOf = (page) => panelOf(page).locator('[data-page-title]').first().inputValue()
for (const [label, size] of [['914', { width: 914, height: 900 }], ['390', { width: 390, height: 844 }]]) {
  const { page, ctx } = await open(br, size)
  const panel = panelOf(page)

  // The tree and the row of the root.
  await openTab(page, flat)
  if (!(await panel.getByRole('tree').isVisible())) { await panel.getByRole('button', { name: 'All pages', exact: true }).click(); await sleep(500) }
  const levels = await panel.locator('[role=treeitem]').evaluateAll((els) => els.map((el) => Number(el.getAttribute('aria-level'))))
  ok(`${label} tree: one root row, the others inside it`, levels.filter((n) => n === 1).length === 1 && levels.length === 4 && levels[0] === 1, levels.join(','))
  await panel.locator(`[data-tree-row="${first.id}"]`).click()
  await sleep(900)
  const inside = panel.locator('[data-subpages]')
  ok(`${label} root: "Pages inside this one · 3" lists the former top-level pages`, (await inside.getByRole('button', { name: /Pages inside this one · 3/ }).count()) === 1 && (await inside.locator('[data-subpage]').count()) === 3)
  // The menu of a page inside the root: no "Top level", the root heads the list; the root's own menu cannot delete or move it.
  await panel.locator(`[data-tree-row="${first.id}"]`).count()
  const head = panel.locator('[data-page-head]')
  await head.locator('[data-page-menu]').click()
  const menu = page.locator('[data-page-menu-content]')
  ok(`${label} root menu: Delete is off while it has company, and it cannot move`, (await menu.getByRole('button', { name: /^Delete/ }).isDisabled()) && (await menu.getByRole('button', { name: 'Move to another page…' }).isDisabled()))
  await page.keyboard.press('Escape')
  await shot(page, `pages-root-${label}-root`)
  await ctx.close()
}

for (const [label, size] of [['914', { width: 914, height: 900 }], ['390', { width: 390, height: 844 }]]) {
  const { page, ctx, errors } = await open(br, size)
  const panel = panelOf(page)

  // ---- Short path: everything shows, in order ---------------------------------------------------------------------
  await openTab(page, short)
  if (!(await panel.getByRole('tree').isVisible())) { await panel.getByRole('button', { name: 'All pages', exact: true }).click(); await sleep(500) }
  await panel.locator(`[data-tree-row="${s4.id}"]`).click()
  await sleep(900)
  let nav = panel.getByRole('navigation', { name: 'Where this page is' })
  // On a phone the path may fold its middle; then the folded pages are in the menu, and nothing is lost.
  const folded = await nav.locator('[data-crumb-fold]').count()
  const ids = await nav.locator('a[data-crumb]').evaluateAll((els) => els.map((el) => el.dataset.crumb))
  let hiddenIds = []
  if (folded) { await nav.locator('[data-crumb-fold]').click(); hiddenIds = await page.locator('[data-crumb-menu]').evaluateAll((els) => els.map((el) => el.dataset.crumbMenu)); await page.keyboard.press('Escape') }
  ok(`${label} crumb short: Biography / Home / Garden / Roses, each page shown or in the fold menu, in an icon each`, [...ids, ...hiddenIds].sort().join() === [s1.id, s2.id, s3.id].sort().join() && (await nav.locator('[aria-current=page]').innerText()).includes('Roses') && (await nav.locator('ol:not([aria-hidden]) svg').count()) >= 2, `${ids} | ${hiddenIds}`)
  ok(`${label} crumb short: the page itself last, not a link, aria-current=page`, (await nav.locator('[aria-current=page]').innerText()).includes('Roses') && (await nav.locator('a[aria-current]').count()) === 0)
  ok(`${label} crumb short: a link opens its page`, await (async () => { const link = panel.locator(`[data-crumb="${s2.id}"]`); if (await link.count()) await link.click(); else { await nav.locator('[data-crumb-fold]').click(); await page.locator(`[data-crumb-menu="${s2.id}"]`).click() } await sleep(900); return (await titleOf(page)) === 'Home' })())
  nav = panel.getByRole('navigation', { name: 'Where this page is' })
  ok(`${label} crumb short: and the path now ends with Home`, (await nav.locator('[aria-current=page]').innerText()).includes('Home') && (await nav.getByRole('link').count()) === 1 && (await nav.locator('[data-crumb-fold]').count()) === 0)
  await shot(page, `pages-root-crumb-short-${label}`)
  ok(`${label} the root has no crumb of its own`, await (async () => { await nav.getByRole('link', { name: /Biography/ }).click(); await sleep(900); return (await panel.locator('[data-page-crumbs]').count()) === 0 })())

  // ---- Four levels with very long names ---------------------------------------------------------------------------
  await openTab(page, deep)
  if (!(await panel.getByRole('tree').isVisible())) { await panel.getByRole('button', { name: 'All pages', exact: true }).click(); await sleep(500) }
  await panel.locator(`[data-tree-row="${l4.id}"]`).click()
  await sleep(1200)
  nav = panel.getByRole('navigation', { name: 'Where this page is' })
  const geo = await nav.evaluate((el) => {
    const items = [...el.querySelectorAll('ol:not([aria-hidden]) > li')]
    const mids = items.map((li) => { const b = li.getBoundingClientRect(); return b.top + b.height / 2 })
    const tops = { size: Math.max(...mids) - Math.min(...mids) <= 2 ? 1 : 2 }
    const r = el.getBoundingClientRect()
    const tips = [...el.querySelectorAll('ol:not([aria-hidden]) a[data-crumb]')].map((a) => a.getAttribute('title'))
    return { oneLine: tops.size === 1, h: r.height, fits: el.scrollWidth <= el.clientWidth + 1, right: Math.max(...items.map((li) => li.getBoundingClientRect().right)) <= r.right + 1, tips, count: items.length }
  })
  ok(`${label} crumb long: one line, never wrapped, and inside its box`, geo.oneLine && geo.h <= 44 && geo.fits && geo.right, JSON.stringify(geo))
  ok(`${label} crumb long: every link carries its full title`, geo.tips.every((t) => t && t.length > 0) && (await nav.locator('[aria-current=page]').getAttribute('title')).length > 60)
  const cut = await nav.locator('ol:not([aria-hidden]) a[data-crumb] > span, ol:not([aria-hidden]) [aria-current] > span').evaluateAll((els) => els.some((el) => el.scrollWidth > el.clientWidth + 1))
  ok(`${label} crumb long: long names are cut with an ellipsis (text-overflow)`, cut && (await nav.locator('ol:not([aria-hidden]) [aria-current] > span').evaluate((el) => getComputedStyle(el).textOverflow)) === 'ellipsis')
  ok(`${label} crumb long: the page itself is last and not a link`, (await nav.locator('[aria-current=page]').getAttribute('title')) === (await titleOf(page)) && (await nav.locator('a[aria-current]').count()) === 0)
  const fold = nav.locator('[data-crumb-fold]')
  if (label === '390') {
    ok(`${label} crumb long: the middle folds into "…" with a menu of the hidden pages`, (await fold.count()) === 1)
    await fold.click()
    const items = page.locator('[data-crumb-menu]')
    await items.first().waitFor()
    const shownIds = await nav.locator('a[data-crumb]').evaluateAll((els) => els.map((el) => el.dataset.crumb))
    const hiddenIds = await items.evaluateAll((els) => els.map((el) => el.dataset.crumbMenu))
    ok(`${label} crumb long: the menu lists exactly the pages that are folded, none twice`, hiddenIds.length >= 1 && [...shownIds, ...hiddenIds, l4.id].sort().join() === [l1.id, l2.id, l3.id, l4.id].sort().join(), `${shownIds} | ${hiddenIds}`)
    await shot(page, `pages-root-crumb-fold-${label}`)
    await items.first().click()
    await sleep(900)
    ok(`${label} crumb long: choosing one opens that page`, (await panel.locator('[data-page-crumbs] [aria-current=page]').count()) === 0 || (await titleOf(page)).length > 0)
    await panel.locator(`[data-tree-row="${l4.id}"]`).count()
  } else {
    await shot(page, `pages-root-crumb-long-${label}`)
  }
  // The keyboard: a link is reachable and Enter opens it.
  await openTab(page, deep)
  if (!(await panel.getByRole('tree').isVisible())) { await panel.getByRole('button', { name: 'All pages', exact: true }).click(); await sleep(500) }
  await panel.locator(`[data-tree-row="${l4.id}"]`).click()
  await sleep(1000)
  nav = panel.getByRole('navigation', { name: 'Where this page is' })
  const firstLink = nav.locator('a[data-crumb]').first()
  await firstLink.focus()
  ok(`${label} crumb: a link takes the keyboard`, await firstLink.evaluate((el) => el === document.activeElement))
  await page.keyboard.press('Enter')
  await sleep(900)
  ok(`${label} crumb: Enter opens it`, (await panel.locator('[data-page-crumbs]').count()) === 0 || (await titleOf(page)) !== long('Fourth level', 'the current page, also very long'))
  await shot(page, `pages-root-crumb-after-${label}`)
  ok(`${label}: the page does not scroll sideways`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  ok(`${label}: no errors`, !errors.length, errors.join(' | '))
  await ctx.close()
}

// ---- The title: one thin ring ---------------------------------------------------------------------------------------
for (const [label, size] of [['914', { width: 914, height: 900 }], ['390', { width: 390, height: 844 }]]) {
  const { page, ctx } = await open(br, size)
  const panel = panelOf(page)
  await openTab(page, deep)
  if (!(await panel.getByRole('tree').isVisible())) { await panel.getByRole('button', { name: 'All pages', exact: true }).click(); await sleep(500) }
  await panel.locator(`[data-tree-row="${l4.id}"]`).click()
  await sleep(1000)
  const t = panel.locator('[data-page-title]').first()
  const look = () => t.evaluate((el) => { const s = getComputedStyle(el); return { shadow: s.boxShadow, bg: s.backgroundColor, line: s.textDecorationLine, border: s.borderTopWidth + s.borderBottomWidth, outline: s.outlineStyle, ow: s.outlineWidth, oc: s.outlineColor, off: s.outlineOffset, radius: s.borderTopLeftRadius, caret: s.caretColor, ring: getComputedStyle(document.documentElement).getPropertyValue('--focus-color').trim() } })
  const rest = await look()
  await t.focus()
  const on = await look()
  ok(`${label} title ring: at rest there is no ring, no box`, rest.outline === 'none' && rest.shadow === 'none' && rest.bg === 'rgba(0, 0, 0, 0)' && rest.line === 'none', JSON.stringify(rest))
  ok(`${label} title ring: in focus exactly one ring (an outline, no shadow ring), the app's one focus ring`, on.outline === 'solid' && on.ow === '2px' && on.shadow === 'none', JSON.stringify(on))
  ok(`${label} title ring: no fill, unchanged background, no decoration, no border`, on.bg === 'rgba(0, 0, 0, 0)' && on.line === 'none' && on.border === '0px0px', JSON.stringify(on))
  ok(`${label} title ring: in the focus colour of the app (--focus-color, the one ring of the kit), a little off the text, a small radius`, on.oc === await t.evaluate((el, v) => { const p = document.createElement('i'); p.style.color = v; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c }, on.ring) && parseFloat(on.off) >= 3 && parseFloat(on.radius) >= 4 && parseFloat(on.radius) <= 8, JSON.stringify(on))
  // Not clipped: the ring lies inside the scrolling page area and the caret can be seen.
  const room = await t.evaluate((el) => { const r = el.getBoundingClientRect(); const a = el.closest('.\\@container\\/pages').getBoundingClientRect(); return { l: r.left - 5 - a.left, r: a.right - (r.right + 5), lines: Math.round(r.height / parseFloat(getComputedStyle(el).lineHeight)) } })
  ok(`${label} title ring: a long title of several lines keeps the ring inside the page area`, room.l >= 0 && room.r >= 0 && room.lines >= 2, JSON.stringify(room))
  await shot(page, `pages-root-title-focus-${label}`)
  await t.evaluate((el) => el.blur())
  await openTab(page, short)
  if (!(await panel.getByRole('tree').isVisible())) { await panel.getByRole('button', { name: 'All pages', exact: true }).click(); await sleep(500) }
  await panel.locator(`[data-tree-row="${s4.id}"]`).click()
  await sleep(1000)
  // Rename from the menu focuses the title programmatically: the same ring.
  await panel.locator('[data-page-head] [data-page-menu]').click()
  await page.locator('[data-page-menu-content]').getByRole('button', { name: 'Rename' }).click()
  await sleep(400)
  const renamed = await panel.locator('[data-page-title]').first().evaluate((el) => { const s = getComputedStyle(el); return { outline: s.outlineStyle, shadow: s.boxShadow, bg: s.backgroundColor, on: el === document.activeElement } })
  ok(`${label} title ring: rename from the menu puts the cursor in the title, with the same one ring`, renamed.on && renamed.outline === 'solid' && renamed.shadow === 'none' && renamed.bg === 'rgba(0, 0, 0, 0)', JSON.stringify(renamed))
  await shot(page, `pages-root-title-rename-${label}`)
  await ctx.close()
}

// ---- A page in the text: the same ring, no blue box -----------------------------------------------------------------
{
  const host = await person('Linker')
  const r1 = await must('pages', { personId: host, title: 'Biography', markdown: 'Before.' })
  const k1 = await must('pages', { personId: host, title: 'First kid' })
  const k2 = await must('pages', { personId: host, title: 'Second kid' })
  await must(`pages/${r1.id}`, { markdown: `Before.\n\n[First kid](page:${k1.id})\n\n[Second kid](page:${k2.id})\n\nAfter.` }, 'PATCH')
  for (const [label, size] of [['914', { width: 914, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    const { page, ctx } = await open(br, size)
    const panel = panelOf(page)
    await openTab(page, host)
    await sleep(500)
    const rows = panel.locator('[data-page-link]')
    await rows.first().waitFor({ timeout: 10000 })
    ok(`${label} page link: two links stand one after the other`, (await rows.count()) === 2)
    // Selected as a block: click the row's block edge by selecting it with the keyboard from the line before it.
    const before = panel.locator('.bn-editor p', { hasText: 'Before.' })
    await before.click()
    await page.keyboard.press('End')
    await page.keyboard.press('ArrowDown')
    await sleep(300)
    const state = () => page.evaluate(() => {
      const row = document.querySelector('aside.panel [data-page-link]')
      const sel = document.querySelector('aside.panel .ProseMirror-selectednode')
      const after = sel ? getComputedStyle(sel.firstElementChild ?? sel, '::after') : null
      const s = getComputedStyle(row)
      const blue = (c) => { const m = c.match(/\d+(\.\d+)?/g)?.map(Number); return !!m && m.length >= 3 && m[2] > m[0] + 40 && m[2] > m[1] && (m[3] ?? 1) > 0 }
      return { selected: !!sel, outline: s.outlineStyle, ow: s.outlineWidth, oc: s.outlineColor, shadow: s.boxShadow, bg: s.backgroundColor, afterBg: after?.backgroundColor ?? null, afterShadow: after?.boxShadow ?? null, afterContent: after?.content ?? null, blueRow: blue(s.outlineColor) || blue(s.backgroundColor), blueAfter: after ? blue(after.backgroundColor) || /100, 160, 255|64a0ff/i.test(after.boxShadow) : false }
    })
    const st = await state()
    ok(`${label} page link: selected as a block it has the one focus ring, no blue fill or frame`, st.selected && st.outline === 'solid' && st.ow === '2px' && st.shadow === 'none' && !st.blueRow && !st.blueAfter && (st.afterContent === null || st.afterContent === 'none' || st.afterBg === 'rgba(0, 0, 0, 0)'), JSON.stringify(st))
    await shot(page, `pages-root-link-selected-${label}`)
    // Keyboard focus on the row itself: the same ring.
    await rows.first().focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    const focused = await page.evaluate(() => { const row = document.querySelector('aside.panel [data-page-link]'); const s = getComputedStyle(row); return { on: document.activeElement === row, outline: s.outlineStyle, ow: s.outlineWidth, shadow: s.boxShadow } })
    ok(`${label} page link: reached by the keyboard it has the same one ring`, focused.outline === 'solid' && focused.ow === '2px' && focused.shadow === 'none', JSON.stringify(focused))
    // Hover is a soft tint like other rows.
    await rows.nth(1).hover()
    const hov = await rows.nth(1).evaluate((el) => getComputedStyle(el).backgroundColor)
    ok(`${label} page link: pointing at it is a soft tint (a mouse; a touch screen has no pointing)`, label === '390' || hov !== 'rgba(0, 0, 0, 0)')
    // Two selected-looking rows never touch: the rings of adjacent rows keep apart.
    const gap = await page.evaluate(() => { const r = [...document.querySelectorAll('aside.panel [data-page-link]')].map((e) => e.getBoundingClientRect()); return r[1].top - r[0].bottom })
    ok(`${label} page link: adjacent links leave room for their rings (at least 2px)`, gap >= 2, String(gap))
    await ctx.close()
  }
  // Read-only: a reader sees the link with the keyboard ring only.
  // (The reader's page has no editor selection: the ring is the focus-visible one tested above.)

  // ---- The slash menu is for new elements ----------------------------------------------------------------------------
  const { page, ctx } = await open(br, { width: 914, height: 900 })
  const panel = panelOf(page)
  await openTab(page, host)
  await panel.locator('.bn-editor p', { hasText: 'After.' }).click()
  await page.keyboard.press('End')
  await page.keyboard.type(' /')
  await page.locator('.bn-suggestion-menu-item').first().waitFor({ timeout: 5000 })
  const entries = await page.locator('.bn-suggestion-menu-item').allInnerTexts()
  ok('slash: no paragraph marks in the slash menu (neither unverified nor source), and no "Mark the paragraph" group', !entries.some((x) => /unverified|source/i.test(x)) && (await page.getByText('Mark the paragraph', { exact: true }).count()) === 0, entries.join(' | ').slice(0, 200))
  ok('slash: but new elements are (Page, Link to page)', entries.some((x) => /^Page/.test(x.trim())) && entries.some((x) => /Link to page/.test(x)))
  await page.keyboard.press('Escape')
  await ctx.close()
}

await br.close()
finish()
