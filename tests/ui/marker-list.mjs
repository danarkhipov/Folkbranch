// A card's marker badge grows, in place, into the list of its markers: the mouse is already over it and can move into
// it, it scrolls when long, it stays inside the window and off the rail, the bars and the legend, and it closes by a tap
// elsewhere, Escape or its ✕. The keyboard opens it and moves along it; a row opens the card on its Genogram tab.
// Laptop (1440 and 914 × 992) and a 390 px phone with a finger. Invented people only (the demo family).
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const { persons } = await api('graph')
const basil = persons.find((p) => p.givenName === 'Basil')
// Ten markers: more than fit beside the card, so the list must scroll.
const ADD = [['breadwinner', 'Kept the mill running through two famines'], ['many-children', ''], ['profession-dynasty', 'Millers for four generations'], ['peacemaker', ''], ['ww2-participant', ''], ['family-historian', 'Wrote down every name in the family Bible'], ['kinkeeper', ''], ['refugee', 'Left Odessa on the last ship'], ['caregiver', '']]
await api(`persons/${basil.id}`, { markers: [...basil.markers, ...ADD.map(([kind, note], i) => ({ id: `ml-${i}`, kind, ...(note ? { note } : {}) }))] }, 'PATCH')

const list = (page) => page.locator('.geno-list')
const chart = async (page, path = '/') => { await page.goto(O + path); await page.locator('.pcard').first().waitFor({ timeout: 60000 }); await sleep(1200) }
const pillOf = (page) => page.locator(`[data-person="${basil.id}"] .geno-mark`)
const AVOID = ['.main-bar', '.view-bar', '.view-tools', '.bottom-row', 'section.chart-legend']
/** The list's box against the window and everything it must keep off. */
const placed = (page) => page.evaluate((avoid) => {
  const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom } }
  const l = box(document.querySelector('.geno-list'))
  const hits = avoid.flatMap((sel) => [...document.querySelectorAll(sel)].filter((el) => el.offsetWidth).map((el) => [sel, box(el)]))
    .filter(([, b]) => Math.min(l.r, b.r) - Math.max(l.l, b.l) > 1 && Math.min(l.b, b.b) - Math.max(l.t, b.t) > 1).map(([sel]) => sel)
  return { l, inside: l.l >= 0 && l.t >= 0 && l.r <= innerWidth && l.b <= innerHeight, hits }
}, AVOID)
const br = await browser()

// Laptop: in place, the way in, scrolling, leaving, the keyboard, a row.
{
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 })
  await chart(page, `/?p=${basil.id}`)
  await page.locator('.panel header button[aria-label="Close"]').click()
  await sleep(600)
  const pill = pillOf(page)
  const pb = await pill.boundingBox()
  ok('desktop: the badge keeps its look, three icons and a count', (await pill.locator('.geno-dot').count()) === 3 && /^\d+$/.test(await pill.locator('.geno-count').innerText()))
  await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2)
  await list(page).waitFor({ timeout: 3000 })
  await sleep(350)
  const lb = await list(page).boundingBox()
  const align = await page.evaluate((id) => {
    const c = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }
    const dot = c(document.querySelector(`[data-person="${id}"] .geno-dot`)), icon = c(document.querySelector('.geno-list .crow-badge'))
    return { dx: Math.abs(dot.x - icon.x), dy: Math.abs(dot.y - icon.y) }
  }, basil.id)
  ok('desktop: the list opens in place, over the badge, its first icon where the first dot is', lb.x <= pb.x + 2 && lb.y <= pb.y + 2 && lb.x + lb.width >= pb.x + pb.width && align.dx < 3 && align.dy < 3, JSON.stringify({ lb, pb, align }))
  ok('desktop: each row says the marker, its years or note, and its category', /Patriarch/.test(await list(page).innerText()) && /1882–1930/.test(await list(page).innerText()) && /Family roles/.test(await list(page).innerText()))
  await shot(page, 'marker-list-hover-desktop')
  // The way in: slow, slanting, and once just past the edge, as a hand does. The list stays.
  const end = { x: lb.x + lb.width - 12, y: lb.y + lb.height - 12 }
  await page.mouse.move(lb.x + lb.width + 8, lb.y + lb.height / 2, { steps: 12 })
  await sleep(120)
  await page.mouse.move(end.x, end.y, { steps: 12 })
  await sleep(300)
  ok('desktop: the mouse moves from the badge into the list, past its edge and back, and it stays', (await list(page).count()) === 1)
  const before = await page.locator('.world').evaluate((el) => el.style.transform)
  const scroll = list(page).locator('.geno-list-scroll')
  const s0 = await scroll.evaluate((el) => ({ top: el.scrollTop, more: el.scrollHeight > el.clientHeight + 4 }))
  await page.mouse.wheel(0, 500)
  await sleep(400)
  const s1 = await scroll.evaluate((el) => el.scrollTop)
  ok('desktop: a long list scrolls inside with the wheel, and the chart does not move', s0.more && s1 > s0.top && (await page.locator('.world').evaluate((el) => el.style.transform)) === before && (await list(page).count()) === 1, JSON.stringify({ s0, s1 }))
  const p1 = await placed(page)
  ok('desktop: inside the window and off the bars, the rail and the legend', p1.inside && !p1.hits.length, JSON.stringify(p1))
  await shot(page, 'marker-list-scrolled-desktop')
  await page.mouse.move(5, 450, { steps: 4 })
  await list(page).waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
  ok('desktop: moved well away, the list goes', (await list(page).count()) === 0)

  // The keyboard: Enter opens it on its first row, the arrows move, Escape closes and gives the focus back.
  await page.keyboard.press('Shift')
  await pill.focus()
  await list(page).waitFor({ timeout: 3000 })
  ok('desktop: a focused badge shows its list', (await list(page).getAttribute('data-mode')) === 'focus')
  await page.keyboard.press('Enter')
  await sleep(250)
  const focused = () => page.evaluate(() => document.activeElement?.closest('[data-card-row-main]')?.dataset.kind ?? document.activeElement?.className)
  ok('desktop: Enter moves into the list, onto its first row', (await focused()) === 'patriarch', await focused())
  await page.keyboard.press('ArrowDown')
  ok('desktop: ArrowDown moves to the next row', (await focused()) === 'breadwinner', await focused())
  await page.keyboard.press('End')
  const lastKind = await focused()
  const lastRow = await list(page).locator('[data-card-row-main]').last().getAttribute('data-kind')
  ok('desktop: End to the last, scrolled into sight', lastKind === lastRow && await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(), s = document.querySelector('.geno-list-scroll').getBoundingClientRect(); return r.bottom <= s.bottom + 1 && r.top >= s.top - 1 }), lastKind)
  await page.keyboard.press('Escape')
  await sleep(300)
  ok('desktop: Escape closes it and the focus is back on the badge, which does not open it again', (await list(page).count()) === 0 && await pill.evaluate((el) => el === document.activeElement), String(await list(page).count()))
  // A row opens the card on its Genogram tab, at that marker.
  await page.keyboard.press('ArrowDown')
  await list(page).locator('[data-card-row-main][data-kind="profession-dynasty"]').click()
  const panel = page.locator('.panel')
  await panel.waitFor({ timeout: 5000 })
  await panel.locator('[data-marker-kind="profession-dynasty"]').waitFor({ timeout: 5000 })
  await page.locator(`.geno-list[data-person="${basil.id}"]`).waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
  ok('desktop: a row opens the card on its Genogram tab, at that marker', (await panel.getByRole('tab', { name: 'Genogram' }).getAttribute('aria-selected')) === 'true' && (await page.locator(`.geno-list[data-person="${basil.id}"]`).count()) === 0, JSON.stringify(await panel.getByRole('tab').evaluateAll((els) => els.map((e) => e.textContent + e.getAttribute('aria-selected')))) + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.geno-list')].map((el) => [el.dataset.mode, el.dataset.person, el.className]))))
  ok('desktop: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// Reduced motion: it simply appears.
{
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await chart(page)
  const pb = await pillOf(page).boundingBox()
  await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2)
  await list(page).waitFor({ timeout: 3000 })
  const anims = await page.evaluate(() => document.querySelector('.geno-list').getAnimations({ subtree: true }).map((a) => `${a.constructor.name} ${a.transitionProperty ?? a.animationName ?? ''} ${a.effect?.target?.className?.baseVal ?? a.effect?.target?.className}`))
  ok('reduced motion: no animation as it opens', anims.length === 0, anims.join(' | '))
  ok('reduced motion: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// 914 × 992, the window Daniel has: badges all over the chart, the legend open, the list always inside and clear.
{
  const { page, ctx, errors } = await open(br, { width: 914, height: 992 })
  await chart(page)
  await page.locator('.view-tools .legend-toggle').click()
  await sleep(500)
  const marks = await page.locator('.pcard .geno-mark').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; return { x, y, top: document.elementFromPoint(x, y)?.closest('.geno-mark') === el } }).filter((m) => m.top))
  const bad = []
  for (const m of marks) {
    await page.mouse.move(m.x, m.y)
    await list(page).waitFor({ timeout: 3000 }).catch(() => {})
    await sleep(260)
    if (!(await list(page).count())) { bad.push(`${Math.round(m.x)},${Math.round(m.y)}: no list`); continue }
    const p = await placed(page)
    if (!p.inside || p.hits.length) bad.push(`${Math.round(m.x)},${Math.round(m.y)}: ${JSON.stringify(p)}`)
    await page.mouse.move(3, 500)
    await list(page).waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
  }
  ok(`914: on every badge in reach (${marks.length}) the list stays in the window, off the bars and the open legend`, marks.length > 3 && !bad.length, bad.join(' | '))
  const some = marks[Math.floor(marks.length / 2)]
  await page.mouse.move(some.x, some.y)
  await list(page).waitFor()
  await sleep(300)
  await shot(page, 'marker-list-914')
  ok('914: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// A phone: a finger has no hover. A tap opens it, the ✕ or a tap elsewhere closes it, and it fits above the bars.
{
  const { page, ctx, errors } = await open(br, { width: 390, height: 844 })
  await chart(page, `/?p=${basil.id}`)
  await page.locator('.panel header button[aria-label="Close"]').click()
  await sleep(600)
  const pill = pillOf(page)
  await pill.tap()
  await list(page).waitFor({ timeout: 3000 })
  await sleep(300)
  ok('phone: a tap opens the list and leaves the card closed', (await list(page).getAttribute('data-mode')) === 'pinned' && (await page.locator('.panel').count()) === 0)
  const p = await placed(page)
  ok('phone: it fits the screen, above the bars and off the rail', p.inside && !p.hits.length, JSON.stringify(p))
  const rows = await list(page).locator('[data-card-row-main]').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))
  ok('phone: every row is at least 40 px tall for a finger', rows.every((h) => h >= 40), rows.join(','))
  const sc = await list(page).locator('.geno-list-scroll').evaluate((el) => el.scrollHeight >= el.clientHeight)
  ok('phone: the list scrolls when long', sc)
  await shot(page, 'marker-list-phone')
  await list(page).getByRole('button', { name: 'Close' }).tap()
  await list(page).waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
  ok('phone: its ✕ closes it', (await list(page).count()) === 0)
  await sleep(300)
  console.log('before second tap', await page.evaluate(() => [document.activeElement?.className, document.querySelectorAll('.geno-list').length]))
  await pill.tap()
  await sleep(500)
  console.log('after second tap', await page.evaluate(() => [document.activeElement?.className, document.querySelectorAll('.geno-list').length]))
  await list(page).waitFor({ timeout: 3000 })
  const lb = await list(page).boundingBox()
  const x = lb.x > 30 ? lb.x / 2 : Math.min(386, (lb.x + lb.width + 390) / 2)
  ok('phone: the place tapped is outside the list', x < lb.x || x > lb.x + lb.width, JSON.stringify(lb))
  await page.touchscreen.tap(x, lb.y + lb.height + 30 < 700 ? lb.y + lb.height + 30 : lb.y + 40)
  await list(page).waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
  ok('phone: a tap elsewhere closes it', (await list(page).count()) === 0)
  ok('phone: no sideways scroll', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  ok('phone: no script errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
