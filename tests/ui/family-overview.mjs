// The family overview: one view of cards, no tabs. What is coming up (with a month strip and "Show all"), the family at a
// glance (a decade histogram a bar of which opens who is in it), the places and the archives, each with its way to manage.
// Run against three families by size: the demo (82 people), an empty archive, and 1,000 people (speed on a 4x slower CPU).
import { browser, revealChartActions, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'
import { openPage, throttle, measure } from './perf-lib.mjs'
// A task over this holds the page. A big overview opens slower on a shared CI machine, so it gets more room there.
const HOLD = process.env.CI ? 180 : 120

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const graph = await api('graph')
const people = graph.persons.length
const mode = people === 0 ? 'empty' : people > 500 ? 'big' : 'demo'
console.log(`family: ${people} people → ${mode}`)
const br = await browser()
const OPENER = { name: 'Family overview' }
const decades = (kind) => new Set(graph.persons.filter((p) => !p.hidden && Number.isInteger(p[`${kind}Year`])).map((p) => Math.floor(p[`${kind}Year`] / 10))).size

const openDialog = async (page, opener = OPENER) => {
  await page.goto(O + '/')
  await revealChartActions(page)
  await page.getByRole('button', opener).first().waitFor({ timeout: 90000 })
  await sleep(1200)
  await page.getByRole('button', opener).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor({ timeout: 20000 })
  await sleep(700)
  return dialog
}

if (mode === 'demo') {
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 })
  const dialog = await openDialog(page)
  ok('the dialog is named "Family overview" and says what it is for', (await dialog.getByRole('heading', { name: 'Family overview' }).count()) === 1 && /coming up in the family/i.test(await dialog.textContent()))
  ok('no tabs: nothing to choose between before seeing everything', (await dialog.locator('[role=tablist], [role=tab]').count()) === 0)
  for (const title of ['Coming up', 'The family at a glance', 'Places', 'Sources and archives']) ok(`card "${title}" has a title`, (await dialog.getByRole('heading', { name: title, exact: true }).count()) === 1)
  ok('each card says in one line what it is for', (await dialog.locator('section > header > div > p').count()) === 4)
  await shot(page, 'family-overview-1440')

  // The histogram.
  const bars = dialog.locator('[data-bars] [data-bin]')
  const group = dialog.locator('[data-bars]')
  ok('the histogram is a labelled group', /^Births: \d+/.test(await group.getAttribute('aria-label') ?? ''), await group.getAttribute('aria-label'))
  ok('one bar for each decade with births', (await bars.count()) === decades('birth'), `${await bars.count()} of ${decades('birth')}`)
  ok('every bar says its years and count', (await bars.evaluateAll((els) => els.every((e) => /^\d{4}–\d{4}: \d+$/.test(e.getAttribute('aria-label') ?? '')))))
  await bars.first().focus()
  ok('a bar can be reached with the keyboard', await bars.first().evaluate((e) => e === document.activeElement))
  await page.keyboard.press('Enter')
  ok('choosing a bar shows who is in it', (await dialog.locator('[data-chosen]').count()) === 1 && (await dialog.locator('[data-chosen] button[data-kit=button]').count()) > 0)
  ok('the chosen bar is marked', (await bars.first().getAttribute('aria-pressed')) === 'true')
  await shot(page, 'family-overview-chosen')
  await bars.first().click()
  ok('choosing it again clears the choice', (await dialog.locator('[data-chosen]').count()) === 0)
  await dialog.getByRole('radio', { name: 'Deaths' }).click()
  ok('the same chart counts deaths', (await bars.count()) === decades('death') && /^Deaths/.test(await group.getAttribute('aria-label') ?? ''), `${await bars.count()} of ${decades('death')}`)
  await dialog.getByRole('radio', { name: 'Births' }).click()
  await dialog.locator('[data-years] details summary').click()
  ok('the numbers are also given as a table', (await dialog.locator('[data-years] details table tr').count()) === decades('birth'))

  // Coming up.
  const rows = dialog.locator('#overview-dates [data-day]')
  const first = await rows.count()
  ok('coming up shows a handful of dates at first', first >= 1 && first <= 5, `${first}`)
  const show = dialog.getByRole('button', { name: /^Show all/ })
  const months = dialog.locator('[data-months] button')
  ok('a strip of twelve months', (await months.count()) === 12)
  if (await show.count()) {
    await show.click()
    ok('"Show all" lists more, grouped by month', (await rows.count()) > first && (await dialog.locator('#overview-dates h4').count()) > 0, `${await rows.count()}`)
    ok('and offers a search', (await dialog.locator('#overview-dates input').count()) === 1)
    await shot(page, 'family-overview-all')
    await dialog.getByRole('button', { name: 'Show fewer' }).click()
  } else ok('few dates: nothing to expand', first <= 5)
  const busy = months.locator('xpath=self::*[not(@disabled)]')
  if (await busy.count()) {
    await busy.first().click()
    ok('a month in the strip narrows the list to that month', (await rows.count()) >= 1 && (await busy.first().getAttribute('aria-pressed')) === 'true')
    await busy.first().click()
  }
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), dialog.getByRole('button', { name: 'To calendar' }).click()])
  ok('"To calendar" saves the calendar file as before', !!download && download.suggestedFilename() === 'family-days.ics')
  if (download) { const saved = (await import('node:path')).join(await (await import('node:fs/promises')).mkdtemp((await import('node:path')).join((await import('node:os')).tmpdir(), 'overview-')), 'days.ics'); await download.saveAs(saved); const body = await (await import('node:fs/promises')).readFile(saved, 'utf8'); ok('it holds the family\'s days', /BEGIN:VEVENT/.test(body)) }

  // What the old tabs did stays reachable.
  await dialog.getByRole('button', { name: 'Manage places' }).click(); await sleep(600)
  ok('Manage places opens the places list, with a way back', (await dialog.getByPlaceholder('Find a place').count()) === 1 && (await dialog.getByRole('button', { name: 'Back to overview' }).count()) === 1)
  ok('and a way to add a place', (await dialog.getByRole('button', { name: /Place$/ }).count()) > 0)
  await shot(page, 'family-overview-places')
  await dialog.getByRole('button', { name: 'Back to overview' }).click(); await sleep(300)
  ok('back to the overview', (await dialog.getByRole('heading', { name: 'Coming up' }).count()) === 1)
  await dialog.getByRole('button', { name: /Manage archives|Add an archive/ }).click(); await sleep(500)
  ok('the archives can be managed (add)', (await dialog.getByRole('button', { name: /Archive$/ }).count()) > 0 && (await dialog.getByRole('button', { name: 'Back to overview' }).count()) === 1)
  await dialog.getByRole('button', { name: 'Back to overview' }).click(); await sleep(300)
  await dialog.getByRole('button', { name: 'Open on the map' }).click()
  await page.waitForURL(/view=map/, { timeout: 15000 })
  ok('"Open on the map" closes the overview and shows the map', (await page.getByRole('dialog').count()) === 0)
  ok('no script error', errors.length === 0, errors.join(' | '))
  await ctx.close()

  // The date format of the archive reaches the list, in each language.
  for (const [lang, format, shape] of [['ru', 'auto', /^\d{2}\.\d{2}$/], ['en', 'auto', /^\d{1,2} [A-Z][a-z]{2}$/], ['en', 'iso', /^\d{2}-\d{2}$/]]) {
    await api('settings', { dateFormat: format }, 'PATCH')
    const t = await open(br, { width: 1440, height: 900 }, { lang })
    const d = await openDialog(t.page, lang === 'ru' ? { name: 'Обзор семьи' } : OPENER)
    const dates = await d.locator('#overview-dates [data-day] > span:first-child').allTextContents()
    ok(`dates in the list: ${lang} / ${format} look like ${shape}`, dates.length > 0 && dates.every((x) => shape.test(x.trim())), dates.slice(0, 3).join(' | '))
    await t.ctx.close()
  }
  await api('settings', { dateFormat: 'auto' }, 'PATCH')

  // Sizes: cards stack on a phone and stand in two columns on wider screens; nothing overflows or overlaps.
  for (const [name, size, columns] of [['phone-390', { width: 390, height: 844 }, 1], ['window-914', { width: 914, height: 900 }, 2], ['desktop-1440', { width: 1440, height: 900 }, 2]]) {
    const t = await open(br, size)
    const d = await openDialog(t.page)
    const m = await d.evaluate((el) => {
      const cards = [...el.querySelectorAll('section')].map((s) => s.getBoundingClientRect())
      const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
      let overlap = 0
      for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) if (hit(cards[i], cards[j])) overlap++
      const lefts = new Set(cards.map((c) => Math.round(c.left)))
      return { overflow: el.scrollWidth - el.clientWidth, page: document.documentElement.scrollWidth - innerWidth, overlap, columns: lefts.size, n: cards.length, wide: cards.filter((c) => c.right > el.getBoundingClientRect().right + 1).length }
    })
    if (m.overflow > 0) console.log('  wider than the dialog:', await d.evaluate((el) => [...el.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > el.getBoundingClientRect().right + 1).slice(0, 5).map((e) => e.tagName + '.' + String(e.className).slice(0, 60) + ' ' + Math.round(e.getBoundingClientRect().right))))
    ok(`${name}: no horizontal overflow`, m.overflow <= 0 && m.page <= 0 && m.wide === 0, JSON.stringify(m))
    ok(`${name}: the four cards do not overlap`, m.n === 4 && m.overlap === 0, JSON.stringify(m))
    ok(`${name}: ${columns} column${columns > 1 ? 's' : ''}`, m.columns === columns, JSON.stringify(m))
    await d.evaluate((el) => { el.scrollTop = 0 })
    await shot(t.page, `family-overview-${name}`)
    await d.evaluate((el) => { el.scrollTop = el.scrollHeight })
    await sleep(200)
    await shot(t.page, `family-overview-${name}-end`)
    ok(`${name}: no script error`, t.errors.length === 0, t.errors.join(' | '))
    await t.ctx.close()
  }
}

if (mode === 'empty') {
  for (const [name, size] of [['window-914', { width: 914, height: 900 }], ['phone-390', { width: 390, height: 844 }]]) {
    const { page, ctx, errors } = await open(br, size)
    const dialog = await openDialog(page)
    const text = await dialog.textContent()
    ok('an empty archive still opens the overview, with four cards', (await dialog.getByRole('heading', { level: 3 }).count()) === 4)
    ok('each empty card says what it is for and what to do', /Nobody is in the archive yet/.test(text) && /Nothing in the next year/.test(text) && /No places yet/.test(text) && /No archives yet/.test(text))
    ok('an empty card offers the one action', (await dialog.getByRole('button', { name: 'Add an archive' }).count()) === 1 && (await dialog.getByRole('button', { name: 'Manage places' }).count()) === 1)
    ok('"To calendar" is off without dates', await dialog.getByRole('button', { name: 'To calendar' }).isDisabled())
    ok(`${name}: no horizontal overflow`, (await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)) <= 0)
    await shot(page, `family-overview-empty-${name}`)
    ok(`${name}: no script error`, errors.length === 0, errors.join(' | '))
    await ctx.close()
  }
}

if (mode === 'big') {
  const { page, cdp, errors } = await openPage(br, O, COOKIE, { width: 1440, height: 900 })
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 120000 })
  await sleep(2500)
  // Once to load the window's code, so the measure is of the window and not of the network.
  await page.getByRole('button', OPENER).first().click()
  await page.getByRole('dialog').waitFor({ timeout: 30000 })
  await sleep(800)
  await page.keyboard.press('Escape'); await sleep(600)
  await throttle(cdp, 4)
  const r = await measure(page, () => page.getByRole('button', OPENER).first().evaluate((el) => el.click()), '[role=dialog]')
  console.log(`  1,000 people, 4x CPU: first ${r.first} ms, settle ${r.settle} ms, longest task ${r.longDuring} ms`)
  ok('the overview shows within 500 ms of the click on 1,000 people (4x slower CPU)', r.first != null && r.first <= 500, `${r.first} ms`)
  ok(`and does not hold the page for over ${HOLD} ms`, r.longDuring <= HOLD, `${r.longDuring} ms`)
  const dialog = page.getByRole('dialog')
  const bars = dialog.locator('[data-bars] [data-bin]')
  ok('the histogram stays one shape: at most 36 bars', (await bars.count()) > 0 && (await bars.count()) <= 36, `${await bars.count()}`)
  const open2 = await measure(page, () => dialog.getByRole('button', { name: /^Show all/ }).evaluate((el) => el.click()), '#overview-dates input')
  ok(`"Show all" on a big family does not hold the page for over ${HOLD} ms`, open2.longDuring <= HOLD, `${open2.longDuring} ms`)
  ok('and shows one page of dates, not a wall', (await dialog.locator('#overview-dates [data-day]').count()) <= 20, `${await dialog.locator('#overview-dates [data-day]').count()}`)
  await shot(page, 'family-overview-1000')
  const pick = await measure(page, () => bars.nth(2).evaluate((el) => el.click()), '[data-chosen]')
  ok(`choosing a bar does not hold the page for over ${HOLD} ms`, pick.longDuring <= HOLD, `${pick.longDuring} ms`)
  ok('no script error', errors.length === 0, errors.join(' | '))
}

await br.close()
finish()
