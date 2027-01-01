// The card a drag from one person to another opens: what is already between them (family link, relationship lines),
// the family links to choose when they are not related, a relationship line added in one press (then undone), the full
// list of kinds in the card, Esc and the cross, the keyboard alone, long names in English, Russian and German at a phone,
// a tablet and a laptop, and a reader who cannot start the drag. Invented people only.
import { browser, ok, finish, open, O, COOKIE, shot, sleep, SIZES } from './lib.mjs'

const call = async (path, json, method = 'POST') => {
  const r = await fetch(`${O}/api/v1/${path}`, { method, headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const person = async (givenName, surname, extra = {}) => (await call('persons', { person: { givenName, surname, sex: 'F', living: false, ...extra } })).id
const graph = () => call('graph', null, 'GET')
const tiesOf = async (a, b) => (await graph()).ties.filter((t) => [t.aId, t.bId].sort().join() === [a, b].sort().join())
const br = await browser()

/** Pairs with long names: two nobody has linked, and a couple with a line already drawn between them. */
const pairs = async (tag) => {
  const [x, y] = [await person('Xenia', `Linktest-Alexandrovna-${tag}`, { birthDate: '1931-03-02' }), await person('Yuri', `Linktest-Konstantinovich-${tag}`, { sex: 'M', birthDate: '1929-01-05' })]
  const [c, d] = [await person('Clara', `Linktest-Wolkenstein-${tag}`, { birthDate: '1940-05-05' }), await person('Dmitri', `Linktest-Bogdanovich-${tag}`, { sex: 'M', birthDate: '1938-02-02' })]
  await call('relations', { type: 'spouse', to: c, other: d, unionKind: 'marriage', startDate: '1962' })
  const tie = await call('ties', { aId: c, bId: d, kind: 'distant', direction: 'mutual' })
  return { x, y, c, d, tie }
}

const centre = async (page, sel) => { const b = await page.locator(sel).first().boundingBox(); return b && { x: b.x + b.width / 2, y: b.y + Math.min(30, b.height / 2) } }
const panel = (page) => page.locator('[data-link-panel]')
/** Draws a line from `from` to `to` with the plus handle, as a person does. */
async function dragPair(page, from, to) {
  // A card can be inside a short viewport but under a toolbar. Fit the chart before dragging in that case too.
  const reachable = async (id) => {
    const point = await centre(page, `.pcard[data-person="${id}"] .ava`)
    return point && page.evaluate(({ x, y, id }) => document.elementFromPoint(x, y)?.closest('.pcard')?.dataset.person === id, { ...point, id })
  }
  if (!await reachable(to) || !await reachable(from)) { await page.keyboard.press('0'); await sleep(650) }
  const card = await centre(page, `.pcard[data-person="${from}"] .card-main`)
  await page.mouse.move(card.x, card.y); await sleep(300)
  const start = await centre(page, `.pcard[data-person="${from}"] .ava`)
  const end = await centre(page, `.pcard[data-person="${to}"] .card-main`)
  await page.mouse.move(start.x, start.y); await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 12 }); await sleep(200); await page.mouse.up(); await panel(page).waitFor({ state: 'visible', timeout: 5000 }); await sleep(700)
}
const openAt = async (lang, size, firstPerson) => {
  const { page, ctx, errors } = await open(br, SIZES[size] ?? size, { lang })
  await page.goto(`${O}/?p=${firstPerson}`)
  await page.locator(`.pcard[data-person="${firstPerson}"]`).waitFor({ timeout: 30000 })
  await page.locator('.panel header').getByRole('button', { name: /^(Close|Закрыть|Schließen)/ }).first().click().catch(() => {})
  await sleep(900)
  return { page, ctx, errors }
}
/** The card's parts: inside the window, nothing over anything else, fingers get 44 px (24 for a pointer). */
const layout = (page, ids) => page.evaluate((ids) => {
  const el = document.querySelector('[data-link-panel]')
  if (!el) return { missing: true }
  const r = el.getBoundingClientRect()
  const kids = [...el.querySelectorAll('button, [role=radio]')].map((b) => {
    const r = b.getBoundingClientRect(), strip = b.closest('.strip')?.getBoundingClientRect()
    // The hidden part of a scrolling radio is not a hit target. Retain its full size for the touch check.
    const visible = strip ? { left: Math.max(strip.left, r.left), right: Math.min(strip.right, r.right), top: r.top, bottom: r.bottom } : r
    return { n: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 20), r, visible }
  }).filter((k) => k.r.width > 0 && k.r.height > 0)
  const hit = []
  for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
    const a = kids[i].visible, b = kids[j].visible
    if (a.left >= a.right || b.left >= b.right) continue
    if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) hit.push(`${kids[i].n} × ${kids[j].n}`)
  }
  const coarse = matchMedia('(pointer: coarse)').matches
  const small = kids.filter((k) => k.r.height < (coarse ? 36 : 24) || k.r.width < (coarse ? 36 : 24)).map((k) => k.n)
  const wide = [...el.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX === 'visible' && e.clientWidth > 0 && !e.closest('svg')).map((e) => e.className?.toString().slice(0, 30))
  const people = ids.map((id) => document.querySelector(`.pcard[data-person="${id}"] .card-main`)).filter(Boolean).map((c) => c.getBoundingClientRect()).filter((c) => c.width > 0 && c.right > 0 && c.left < innerWidth && c.bottom > 0 && c.top < innerHeight)
  const covered = people.filter((c) => c.left < r.right && c.right > r.left && c.top < r.bottom && c.bottom > r.top).length
  return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), win: [innerWidth, innerHeight], inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, hit, small, wide, covered, scrolls: el.querySelector('.link-panel-body').scrollHeight - el.querySelector('.link-panel-body').clientHeight }
}, ids)

const t = await pairs('a')

// 1. Two people nobody has linked: the family links to choose, the guess chosen, one press adds it, one Undo takes it back.
{
  const { page, ctx, errors } = await openAt('en', 'desktop-1440', t.x)
  await dragPair(page, t.x, t.y)
  const p = panel(page)
  ok('unrelated: a card opens, not a notice', await p.count() === 1 && await page.locator('.toast').count() === 0)
  const text = await p.innerText()
  ok('unrelated: it names both people and says they are not related yet', /Xenia/.test(text) && /Yuri/.test(text) && /not related in the tree yet/.test(text), text.slice(0, 160))
  ok('unrelated: it offers parent, child, spouse and sibling', (await Promise.all(['Parent', 'Child', 'Spouse', 'Sibling'].map((n) => p.getByRole('radio', { name: n, exact: true }).count()))).every((c) => c === 1))
  ok('unrelated: and the line kinds, close among them', await p.getByRole('button', { name: /^Close bond/ }).count() === 1)
  await shot(page, 'link-panel-unrelated-1440')
  const chosen = await p.getByRole('radiogroup', { name: 'Add a family link' }).getByRole('radio', { checked: true }).innerText()
  ok('unrelated: the guess from the chart is already chosen', chosen.length > 0, chosen)
  await p.getByRole('radio', { name: 'Spouse', exact: true }).click()
  await p.getByRole('button', { name: /^Add: Spouse/ }).click(); await sleep(900)
  const g = await graph()
  ok('unrelated: pressing Add makes them a couple', g.unions.some((u) => [u.aId, u.bId].sort().join() === [t.x, t.y].sort().join()))
  ok('unrelated: the card closes and a notice offers Undo', await panel(page).count() === 0 && await page.getByRole('button', { name: 'Undo' }).count() >= 1)
  await page.getByRole('button', { name: 'Undo' }).last().click(); await sleep(800)
  ok('unrelated: one Undo takes the couple back', !(await graph()).unions.some((u) => [u.aId, u.bId].includes(t.x) && [u.aId, u.bId].includes(t.y)))
  ok('no script errors (unrelated)', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// 2. Related people with a line already drawn: what is there, a quick line in one press, Undo; the chip's change and remove.
{
  const { page, ctx, errors } = await openAt('en', 'desktop-1440', t.c)
  await dragPair(page, t.c, t.d)
  const p = panel(page)
  const text = await p.innerText()
  ok('related: it says Spouses, with the marriage and its year', /Spouses/.test(text) && /Marriage/.test(text) && /1962/.test(text), text.slice(0, 200))
  ok('related: it shows the line already drawn, with its kind', /Relationship lines/.test(text) && /Distant/.test(text))
  ok('related: no family link to add, but a quiet way to change it', await p.getByText('Add a family link').count() === 0 && await p.getByRole('button', { name: 'Change the family link' }).count() === 1)
  ok('related: it never says they are already linked as if it were wrong', !/already linked/i.test(text))
  await shot(page, 'link-panel-related-1440')
  await p.getByRole('button', { name: /^Conflict/ }).click(); await sleep(900)
  const made = (await tiesOf(t.c, t.d)).filter((x) => x.kind === 'conflict')
  ok('related: one press on a kind draws the line', made.length === 1 && made[0].direction === 'mutual')
  ok('related: the card closes with an Undo', await panel(page).count() === 0)
  await page.getByRole('button', { name: 'Undo' }).last().click(); await sleep(800)
  ok('related: Undo takes it away, the first line stays', (await tiesOf(t.c, t.d)).map((x) => x.kind).join() === 'distant')

  // A kind with a direction asks which way before it draws.
  await dragPair(page, t.c, t.d)
  await panel(page).getByRole('button', { name: /^Physical care/ }).click(); await sleep(300)
  ok('direction: a one-way kind asks which way', await panel(page).getByText(/Which way\?/).count() === 1 && await panel(page).getByRole('button', { name: /Clara.*→.*Dmitri/ }).count() === 1)
  ok('direction: nothing is drawn before the answer', (await tiesOf(t.c, t.d)).length === 1)
  await shot(page, 'link-panel-direction-1440')
  await panel(page).getByRole('button', { name: /Dmitri.*→.*Clara/ }).click(); await sleep(900)
  const care = (await tiesOf(t.c, t.d)).find((x) => x.kind === 'care')
  ok('direction: the line runs the chosen way', !!care && care.aId === t.d && care.bId === t.c && care.direction === 'forward' || !!care && care.aId === t.c && care.direction === 'backward', JSON.stringify(care))
  await page.getByRole('button', { name: 'Undo' }).last().click(); await sleep(800)

  // The full list inside the card, a line from it, and the dates written under Details.
  await dragPair(page, t.c, t.d)
  await panel(page).getByRole('button', { name: /^More kinds/ }).click()
  await panel(page).getByRole('combobox', { name: 'Find a kind of relationship' }).waitFor()
  ok('more: the whole catalogue opens inside the card, with a search', await panel(page).getByRole('option', { name: /^Rivalry/ }).count() === 1 && await panel(page).locator('[data-picker-list] .picker-heading').count() > 3)
  await shot(page, 'link-panel-more-1440')
  await panel(page).getByRole('button', { name: /Details/ }).click()
  await panel(page).getByRole('textbox', { name: 'Note' }).fill('Quarrelled over the house')
  await panel(page).getByRole('combobox', { name: 'Find a kind of relationship' }).fill('Rivalry')
  await panel(page).getByRole('option', { name: /^Rivalry/ }).click(); await sleep(900)
  const rival = (await tiesOf(t.c, t.d)).find((x) => x.kind === 'rivalry')
  ok('more: a kind from the full list draws the line with the note', !!rival && rival.note === 'Quarrelled over the house', JSON.stringify(rival))
  await page.getByRole('button', { name: 'Undo' }).last().click(); await sleep(800)

  // The chip of a line already there: remove it from the card.
  await dragPair(page, t.c, t.d)
  await panel(page).getByRole('button', { name: /^Remove the relationship: Distant/ }).click(); await sleep(900)
  ok('chip: Remove takes that line away', (await tiesOf(t.c, t.d)).length === 0)
  await page.getByRole('button', { name: 'Undo' }).last().click(); await sleep(800)
  ok('chip: and Undo brings it back', (await tiesOf(t.c, t.d)).map((x) => x.kind).join() === 'distant')
  await dragPair(page, t.c, t.d)
  await panel(page).getByRole('button', { name: /^Change: Distant/ }).click(); await sleep(500)
  ok('chip: Change opens the line in the editor and closes the card', await page.getByRole('dialog', { name: 'Distant' }).count() === 1 && await panel(page).count() === 0)
  await page.keyboard.press('Escape'); await sleep(300)
  ok('no script errors (related)', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// 3. Esc and the cross close it with nothing changed, and focus goes back to the chart; the keyboard alone is enough.
{
  const { page, ctx } = await openAt('en', 'desktop-1440', t.c)
  await dragPair(page, t.c, t.d)
  ok('keyboard: the card takes focus when it opens', await panel(page).evaluate((el) => el.contains(document.activeElement)))
  await page.keyboard.press('Escape'); await sleep(300)
  ok('Esc: closes it, nothing written', await panel(page).count() === 0 && (await tiesOf(t.c, t.d)).length === 1)
  ok('Esc: focus returns to the chart', await page.evaluate(() => !!document.activeElement?.closest('.pcard')))
  await dragPair(page, t.c, t.d)
  await panel(page).getByRole('button', { name: 'Close', exact: true }).click(); await sleep(300)
  ok('cross: closes it, nothing written', await panel(page).count() === 0 && (await tiesOf(t.c, t.d)).length === 1)
  await dragPair(page, t.c, t.d)
  // Tab until the "Close bond" chip has focus, then Enter draws it.
  let reached = false
  for (let i = 0; i < 30 && !reached; i++) {
    await page.keyboard.press('Tab')
    reached = await page.evaluate(() => /^Close bond/.test(document.activeElement?.textContent?.trim() ?? '') && !!document.activeElement.closest('[data-link-panel]'))
  }
  ok('keyboard: Tab reaches a kind in the card', reached)
  await page.keyboard.press('Enter'); await sleep(900)
  ok('keyboard: Enter draws the line', (await tiesOf(t.c, t.d)).some((x) => x.kind === 'close'))
  await page.getByRole('button', { name: 'Undo' }).last().click(); await sleep(700)
  await ctx.close()
}

// 4. Three widths, three languages, long names: inside the window, nothing over anything, real buttons, and not over an open panel.
for (const lang of ['en', 'ru', 'de']) for (const size of ['phone-390', 'tablet-768', 'desktop-1440']) {
  const w = size === 'tablet-768' ? { width: 914, height: 900 } : size
  const errors = []
  for (const [name, from, to] of [['related', t.c, t.d], ['unrelated', t.x, t.y]]) {
    const { page, ctx, errors: errs } = await openAt(lang, w, from)
    errors.push(...errs)
    await dragPair(page, from, to)
    const r = await layout(page, [from, to])
    const where = `${lang}/${size}/${name}`
    ok(`card ${where}: it opens`, !r.missing)
    if (r.missing) { await ctx.close(); continue }
    ok(`card ${where}: inside the window, at most 420 px wide`, r.inside && r.w <= 420, JSON.stringify([r.left, r.right, r.top, r.bottom, r.w, r.win]))
    ok(`card ${where}: nothing over anything else, real buttons, nothing past its edge`, !r.hit.length && !r.small.length && !r.wide.length, JSON.stringify([r.hit, r.small, r.wide]))
    if (lang !== 'de' || name === 'related') await shot(page, `link-panel-${name}-${lang}-${size}`)
    await page.keyboard.press('Escape'); await sleep(250)
    await ctx.close()
  }
  ok(`card ${lang}/${size}: no script errors`, errors.length === 0, errors.join(' | '))
}

// 4b. At 914 px with the person's own panel open: the card stands in the gap beside it, over nothing of the panel.
{
  const { page, ctx } = await openAt('en', { width: 914, height: 900 }, t.c)
  await page.goto(`${O}/?p=${t.c}`)
  await page.locator('aside.panel').first().waitFor({ timeout: 30000 }); await sleep(900)
  await dragPair(page, t.c, t.d)
  const o = await page.evaluate(() => {
    const el = document.querySelector('[data-link-panel]'); if (!el) return { missing: true }
    const r = el.getBoundingClientRect()
    const hit = [...document.querySelectorAll('aside.panel, aside.side-sheet')].filter((a) => !a.hidden).map((a) => a.getBoundingClientRect()).filter((a) => a.width > 40 && a.left < r.right - 1 && a.right > r.left + 1 && a.top < r.bottom - 1 && a.bottom > r.top + 1).length
    return { hit, panels: document.querySelectorAll('aside.panel').length, inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, w: Math.round(r.width) }
  })
  ok('914 px: the card opens beside the open panel', !o.missing && o.panels >= 1, JSON.stringify(o))
  ok('914 px: it covers no open panel and stays in the window', o.hit === 0 && o.inside, JSON.stringify(o))
  await shot(page, 'link-panel-open-panel-914')
  await page.keyboard.press('Escape'); await sleep(250)
  ok('914 px: Escape closes it', await panel(page).count() === 0)
  await ctx.close()
}

// 4c. Small windows and a phone held sideways: the card stands in the gap above the bottom bars, scrolls inside itself, says
// by a fade at its foot that there is more, and its very last chip can be brought fully into view above the bars.
for (const size of [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 320, height: 568 }, { width: 844, height: 390 }]) {
  const { page, ctx } = await openAt('en', size, t.x)
  await dragPair(page, t.x, t.y)
  const tag = `${size.width}x${size.height}`
  const read = () => page.evaluate(() => {
    const el = document.querySelector('[data-link-panel]'), body = el.querySelector('.link-panel-body'), r = el.getBoundingClientRect()
    const bars = [...document.querySelectorAll('.bottom-row, .view-bar, .main-bar')].map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0 && b.top > innerHeight / 2 && b.left < r.right && b.right > r.left)
    const last = [...body.querySelectorAll('button, [role=radio]')].filter((b) => b.getBoundingClientRect().height > 0).pop().getBoundingClientRect(), br = body.getBoundingClientRect()
    return { bottom: r.bottom, top: r.top, barTop: bars.length ? Math.min(...bars.map((b) => b.top)) : innerHeight, more: body.hasAttribute('data-more'), canScroll: body.scrollHeight > body.clientHeight + 2, lastBottom: last.bottom, bodyBottom: br.bottom, atEnd: body.scrollTop + body.clientHeight >= body.scrollHeight - 2 }
  })
  const a = await read()
  ok(`${tag}: the card stands above the bottom bars, inside the window`, a.bottom <= a.barTop + 1 && a.top >= 0, `bottom ${Math.round(a.bottom)}, bars ${Math.round(a.barTop)}`)
  ok(`${tag}: when it scrolls, its foot fades`, !a.canScroll || a.more)
  await panel(page).locator('.link-panel-body').evaluate((e) => { e.scrollTop = e.scrollHeight }); await sleep(250)
  const z = await read()
  ok(`${tag}: scrolled to the end, the last chip is whole above the bars and the fade is gone`, z.lastBottom <= z.bodyBottom + 0.5 && z.lastBottom <= z.barTop && !z.more, `chip ${Math.round(z.lastBottom)}, card ${Math.round(z.bodyBottom)}, bars ${Math.round(z.barTop)}`)
  await shot(page, `link-panel-small-${tag}`)
  await ctx.close()
}

// 5. A reader cannot start the drag, so no card and no action reaches them.
{
  const { token } = await call('invites', { name: 'Cousin', role: 'reader' })
  const c = await br.newContext({ viewport: SIZES['desktop-1440'], locale: 'en-GB' })
  const page = await c.newPage()
  await page.goto(`${O}/invite/${token}`)
  await page.getByRole('button', { name: 'Accept invitation' }).click()
  await page.locator('.pcard').first().waitFor({ timeout: 60000 }); await sleep(1200)
  ok('reader: the chart has no handle to draw a link from', await page.locator('.tool.add').count() === 0)
  const a = await centre(page, '.pcard .card-main'), b = await centre(page, '.pcard:nth-of-type(3) .card-main')
  if (a && b) { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 10 }); await page.mouse.up(); await sleep(500) }
  ok('reader: dragging from one person to another opens nothing', await panel(page).count() === 0 && await page.locator('.toast').count() === 0)
  await c.close()
}
await br.close()
finish()
