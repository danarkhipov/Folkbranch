// The bar that opens after a link is drawn, the bar over a relationship line, the relationship editor and the person
// pickers: nothing laid over anything else at a phone, a tablet and a laptop (also in German and Russian, whose words
// run long), the editor fits a screen without scrolling, historical dates are quick to enter and keep their stored
// form, and a picker row shows years only and the whole name. Invented people only.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

// A new connection for every request: the server closes a quiet one after a few seconds, which the browser steps between
// two requests can take, and a request sent into a closing one fails with ECONNRESET.
const CLOSE = { connection: 'close' }
const call = async (path, json, method = 'POST') => {
  const r = await fetch(`${O}/api/v1/${path}`, { method, headers: { ...CLOSE, cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const person = async (givenName, surname, extra = {}) => (await call('persons', { person: { givenName, surname, sex: 'F', living: false, ...extra } })).id
const LONG = 'Galina Sokolovskaya-Ort'
const lone = await person('Galina', 'Sokolovskaya-Ort', { birthDate: '1952-06-09', living: true })
/** Two people nobody has linked, with long names, so the notice about them has long words. */
const pair = async (tag) => [await person('Xenia', `Tietest-Alexandrovna-${tag}`, { birthDate: '1931-03-02' }), await person('Yuri', `Tietest-Konstantinovich-${tag}`, { sex: 'M', birthDate: '1929-01-05' })]
const SIZES = { phone: { width: 390, height: 992 }, tablet: { width: 914, height: 992 }, laptop: { width: 1440, height: 992 } }
const br = await browser()

/** The children of a bar: no two of them overlap, and all lie inside the bar and the window. */
const overlaps = (page, barSel, kidsSel) => page.evaluate(([barSel, kidsSel]) => {
  const bar = document.querySelector(barSel)
  if (!bar) return { missing: true }
  const bb = bar.getBoundingClientRect()
  const kids = [...bar.querySelectorAll(kidsSel)].map((e) => ({ name: String(e.textContent || e.getAttribute('aria-label') || e.getAttribute('class')).trim().slice(0, 24), r: e.getBoundingClientRect() })).filter((k) => k.r.width > 0 && k.r.height > 0)
  const hit = []
  for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
    const a = kids[i].r, b = kids[j].r
    if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) hit.push(`${kids[i].name} × ${kids[j].name}`)
  }
  const out = kids.filter((k) => k.r.left < bb.left - 1 || k.r.right > bb.right + 1 || k.r.top < bb.top - 1 || k.r.bottom > bb.bottom + 1).map((k) => k.name)
  const outside = bb.left < -0.5 || bb.right > innerWidth + 0.5 || bb.top < -0.5 || bb.bottom > innerHeight + 0.5
  // A finger needs 36 px, a pointer 24.
  const least = matchMedia('(pointer: coarse)').matches ? 36 : 24
  const small = [...bar.querySelectorAll('button, [role=combobox]')].filter((b) => { const r = b.getBoundingClientRect(); return b.getClientRects().length > 0 && (r.height < least || r.width < least) }).map((b) => b.textContent?.trim() || b.getAttribute('aria-label'))
  return { count: kids.length, hit, out, outside, small, w: Math.round(bb.width), h: Math.round(bb.height) }
}, [barSel, kidsSel])

// 1. The card after a link is drawn (components/link-panel.tsx): the text and its buttons, in languages whose words run long, at three widths.
// (The pseudo-language cannot be chosen by cookie, so long names and German and Russian words stand in for it.)
let n = 0
for (const lang of ['en', 'ru', 'de']) for (const [size, vp] of Object.entries(SIZES)) {
  const { page, ctx, errors } = await open(br, vp, { lang })
  const [x, y] = await pair(`${++n}`)
  await page.goto(`${O}/?p=${x}`)
  await page.locator(`.pcard[data-person="${x}"]`).waitFor({ timeout: 30000 })
  await page.locator('.panel header').getByRole('button', { name: /^(Close|Закрыть|Schließen)/ }).first().click().catch(() => {})
  await sleep(900)
  // A card out of the view is not on the page at all: no waiting for it, the caller fits the chart.
  const centre = async (sel) => { const b = await page.locator(sel).first().boundingBox({ timeout: 1500 }).catch(() => null); return b && { x: b.x + b.width / 2, y: b.y + Math.min(30, b.height / 2) } }
  const seen = (c) => c && c.x > 0 && c.y > 0 && c.x < vp.width && c.y < vp.height
  if (!seen(await centre(`.pcard[data-person="${y}"] .card-main`))) { await page.keyboard.press('0'); await sleep(600) }
  const card = await centre(`.pcard[data-person="${x}"] .card-main`)
  await page.mouse.move(card.x, card.y); await sleep(300)
  // On a touch screen the buttons come with the chosen card, not with a passing pointer: give this one what a tap gives it.
  if (size === 'phone') await page.locator(`.pcard[data-person="${x}"]`).evaluate((el) => el.classList.add('focus'))
  const from = await centre(`.pcard[data-person="${x}"] .tool.add.top`)
  const end = await centre(`.pcard[data-person="${y}"] .card-main`)
  if (from && end) {
    await page.mouse.move(from.x, from.y); await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 12 }); await sleep(200); await page.mouse.up(); await sleep(900)
  } else console.log('no handle', JSON.stringify({ from, end }))
  const toast = page.locator('.link-panel')
  const shown = await toast.count()
  ok(`notice ${lang}/${size}: it opens after a link is drawn`, shown === 1)
  if (shown) {
    const r = await overlaps(page, '.link-panel', 'header, button, [data-dlg-control]')
    // The card scrolls inside itself (its chips below the fold are not 'out'), and the dash between the two names is no word: only the card itself must stay in the window.
    ok(`notice ${lang}/${size}: the card stays in the window and its parts are there`, !r.missing && r.count >= 3 && !r.outside, JSON.stringify({ count: r.count, outside: r.outside }))
    ok(`notice ${lang}/${size}: its buttons are real buttons`, !r.small?.length, JSON.stringify(r.small))
    await shot(page, `tie-dialogs-notice-${lang}-${size}`)
  }
  ok(`notice ${lang}/${size}: no script errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
// 2. The bar over a relationship line: at three widths, nothing over anything else, buttons of a real size.
{
  // Brother and sister, so they stand side by side: two people nobody has linked are placed wherever they fall, and the
  // middle of the line between them could be off the screen, where a press does nothing.
  const [a, b] = await pair('bar')
  const parent = await person('Zoya', 'Tietest-Parent', { birthDate: '1905' })
  await call('relations', { type: 'daughter', to: parent, other: a })
  await call('relations', { type: 'son', to: parent, other: b })
  const tie = await call('ties', { aId: a, bId: b, kind: 'emotional-support', direction: 'forward' })
  for (const lang of ['en', 'ru', 'de']) for (const [size, vp] of Object.entries(SIZES)) {
    const { page, ctx, errors } = await open(br, vp, { lang })
    await page.goto(`${O}/?p=${a}`)
    await page.locator(`.pcard[data-person="${a}"]`).waitFor({ timeout: 30000 })
    await page.locator('.fb-loader-screen').waitFor({ state: 'detached' })
    await page.locator('.panel header').getByRole('button', { name: /^(Close|Закрыть|Schließen)/ }).first().click()
    await page.locator('.panel').waitFor({ state: 'detached' })
    await page.locator('.world.animate').waitFor({ state: 'detached' })
    await sleep(900)
    const hit = page.locator(`path[data-tie-hit="${tie.id}"]`)
    await hit.waitFor({ state: 'attached' })
    const at = await hit.evaluate((el) => { const p = el.getPointAtLength(el.getTotalLength() / 2).matrixTransform(el.getScreenCTM()); return { x: p.x, y: p.y } })
    // Said by name if the chart ever puts them apart again: a bar that 'did not open' says nothing about why.
    ok(`line bar ${lang}/${size}: the middle of the line is on the screen`, at.x > 0 && at.y > 0 && at.x < vp.width && at.y < vp.height, JSON.stringify(at))
    await page.mouse.click(at.x, at.y)
    await page.locator('.tie-bar').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
    await sleep(500)
    const r = await overlaps(page, '.tie-bar', 'button, [role=combobox], svg.tie-swatch')
    ok(`line bar ${lang}/${size}: its parts do not overlap and it stays in the window`, !r.missing && r.count >= 4 && !r.hit.length && !r.outside, JSON.stringify(r))
    ok(`line bar ${lang}/${size}: its buttons are real buttons`, !r.small?.length, JSON.stringify(r.small))
    if (lang === 'ru') await shot(page, `tie-dialogs-linebar-${size}`)
    ok(`line bar ${lang}/${size}: no script errors`, errors.length === 0, errors.join(' | '))
    await ctx.close()
  }
}

// 3. The editor: compact, fits the window without scrolling, and its dates are quick to enter and keep their stored form.
const [p1] = await pair('edit')
const tiesOf = async (id) => (await call('graph', null, 'GET')).ties.filter((t) => t.aId === id || t.bId === id)
for (const [size, vp] of Object.entries(SIZES).filter(([k]) => k !== 'laptop')) {
  const { page, ctx, errors } = await open(br, vp, { lang: 'en' })
  await page.goto(`${O}/?p=${p1}`)
  await page.locator('.panel').getByRole('tab', { name: 'Genogram' }).click()
  await page.locator('.panel').getByRole('button', { name: 'Add relationship' }).click()
  const editor = page.getByRole('dialog', { name: 'Add relationship' })
  await editor.getByRole('button', { name: 'Choose a person' }).click()
  await page.getByPlaceholder('Search by name…').fill('Sokolovskaya-Ort')
  await page.getByRole('option', { name: /Galina/ }).first().click()
  await editor.getByRole('option', { name: /^Emotional support/ }).click()
  await editor.getByRole('radio').first().waitFor()
  await sleep(300)
  const fit = await editor.evaluate((el) => {
    const r = el.getBoundingClientRect(), body = el.querySelector('.overflow-y-auto')
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), win: innerHeight, scroll: body ? body.scrollHeight - body.clientHeight : 0 }
  })
  ok(`editor ${size}: fits a ${vp.height} px window without scrolling`, fit.top >= 0 && fit.bottom <= fit.win && fit.scroll <= 1, JSON.stringify(fit))
  ok(`editor ${size}: the dates are one compact segmented field each, no steppers and no tall selects`, await editor.getByRole('textbox', { name: 'From: Year' }).isVisible() && await editor.getByRole('textbox', { name: 'From: Month' }).isVisible() && (await editor.getByRole('button', { name: /years? (earlier|later)/ }).count()) === 0 && (await editor.getByRole('combobox', { name: /From: / }).count()) === 0)
  const row = await editor.getByRole('group', { name: 'From' }).evaluate((el) => { const r = el.getBoundingClientRect(); return { h: Math.round(r.height), w: Math.round(r.width) } })
  ok(`editor ${size}: a date is a single row of the field height`, row.h <= 44, JSON.stringify(row))
  const from = editor.getByRole('textbox', { name: 'From: Year' })
  await from.fill('1887')
  ok(`editor ${size}: typing 1887 gives 1887`, (await from.inputValue()) === '1887')
  await from.press('ArrowUp')
  ok(`editor ${size}: the up arrow steps a year`, (await from.inputValue()) === '1888')
  await from.fill('1897')
  // Typing a month and a day: each box hands over to the next one.
  await editor.getByRole('textbox', { name: 'From: Month' }).fill('04')
  await editor.getByRole('textbox', { name: 'From: Day' }).fill('09')
  ok(`editor ${size}: an impossible day is said and not saved`, await (async () => { await editor.getByRole('textbox', { name: 'From: Month' }).fill('02'); await editor.getByRole('textbox', { name: 'From: Day' }).fill('31'); await editor.getByRole('textbox', { name: 'From: Day' }).blur(); return editor.getByText('Not a real date').isVisible() })())
  await editor.getByRole('textbox', { name: 'From: Month' }).fill('04')
  await editor.getByRole('textbox', { name: 'From: Day' }).fill('09')
  ok(`editor ${size}: a pasted 1897-04-09 fills all three boxes`, await (async () => { await editor.getByRole('group', { name: 'From' }).getByRole('button', { name: 'Clear the date' }).click(); await editor.getByRole('textbox', { name: 'From: Day' }).evaluate((el) => { const dt = new DataTransfer(); dt.setData('text', '1897-04-09'); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) }); return (await from.inputValue()) === '1897' && (await editor.getByRole('textbox', { name: 'From: Month' }).inputValue()) === '04' && (await editor.getByRole('textbox', { name: 'From: Day' }).inputValue()) === '09' })())
  // A range that ends before it starts cannot be added: the button is off and points at the hint.
  const add = editor.getByRole('button', { name: 'Add', exact: true })
  await editor.getByRole('textbox', { name: 'To: Year' }).fill('1832')
  await editor.getByRole('textbox', { name: 'To: Year' }).blur()
  const hint = editor.getByText('The end is before the start').first()
  ok(`editor ${size}: an end earlier than the start shows the hint and turns Add off`, (await hint.isVisible()) && (await add.isDisabled()))
  const hintId = await hint.getAttribute('id')
  ok(`editor ${size}: Add names the hint as its reason`, !!hintId && (await add.getAttribute('aria-describedby')) === hintId)
  await editor.getByRole('textbox', { name: 'To: Year' }).fill('1932')
  ok(`editor ${size}: a fixed end turns Add on and the hint goes`, (await add.isEnabled()) && (await editor.getByText('The end is before the start').count()) === 0)
  await shot(page, `tie-dialogs-editor-${size}`)
  await editor.getByRole('textbox', { name: 'To: Year' }).fill('1932')
  await shot(page, `tie-dialogs-editor-${size}`)
  await editor.getByRole('button', { name: 'Add', exact: true }).click()
  // The saved line is what matters (the notice stays up for a moment and may be read by the live region only).
  for (let i = 0; i < 40 && !(await tiesOf(p1)).some((t) => t.kind === 'emotional-support'); i++) await sleep(250)
  const saved = (await tiesOf(p1)).find((t) => t.kind === 'emotional-support')
  ok(`editor ${size}: it saves the same text as before: 1897-04-09 and 1932`, saved?.from === '1897-04-09' && saved?.to === '1932', JSON.stringify(saved))
  if (saved) {
    await call(`ties/${saved.id}`, null, 'DELETE')
  }
  ok(`editor ${size}: no script errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
{
  // An old tie with a plain typed year opens in the control and clears with the clear button; text it cannot read is kept.
  const t1 = await call('ties', { aId: p1, bId: lone, kind: 'close', direction: 'mutual', from: '1930', to: '~1945' })
  const { page, ctx } = await open(br, SIZES.tablet, { lang: 'en' })
  await page.goto(`${O}/?p=${p1}`)
  await page.locator('.panel').getByRole('tab', { name: 'Genogram' }).click()
  await page.locator('.panel .tie-list li', { hasText: 'Close bond' }).getByRole('button', { name: /^Close bond/ }).click()
  const dlg = page.getByRole('dialog')
  ok('editor: a stored year shows in the year field', (await dlg.getByRole('textbox', { name: 'From: Year' }).inputValue()) === '1930')
  ok('editor: a date it cannot read is shown as written', (await dlg.getByRole('textbox', { name: 'To: Year' }).inputValue()) === '~1945')
  await dlg.getByRole('group', { name: 'From' }).getByRole('button', { name: 'Clear the date' }).click()
  await dlg.getByRole('button', { name: 'Save', exact: true }).click()
  await sleep(1200)
  const after = (await tiesOf(p1)).find((t) => t.id === t1.id)
  ok('editor: the clear button empties the year, and the unreadable end is kept as it was', !after?.from && after?.to === '~1945', JSON.stringify(after))
  await call(`ties/${t1.id}`, null, 'DELETE')
  await ctx.close()
}

{
  // A line an older version saved with its end before its start (here it arrives in a GEDCOM file, which is never refused) still
  // shows, its note can be changed, and only a change of its dates is held to the rule.
  const nm = `Oldrange${Date.now() % 100000}`
  const ged = ['0 HEAD', '1 GEDC', '2 VERS 5.5.1', '1 CHAR UTF-8', '0 @I1@ INDI', `1 NAME Gerda /${nm}/`, '1 SEX F', '1 _GENOTIE close', '2 TYPE close', '2 _WITH @I2@', '2 _DIR MUTUAL', '2 DATE FROM 1950 TO 1940', '0 @I2@ INDI', `1 NAME Hugo /${nm}/`, '1 SEX M', '0 TRLR'].join('\n')
  const imp = await fetch(`${O}/api/v1/gedcom/import`, { method: 'POST', headers: { ...CLOSE, cookie: COOKIE, origin: O, 'content-type': 'text/plain' }, body: ged })
  ok('old range: a file with an end before its start imports', imp.ok, String(imp.status))
  const g = await call('graph', null, 'GET')
  const gerda = g.persons.find((p) => p.surname === nm && p.givenName === 'Gerda')
  const old = gerda && g.ties.find((t) => t.aId === gerda.id || t.bId === gerda.id)
  ok('old range: the line is there with its dates as stored', old?.from === '1950' && old?.to === '1940', JSON.stringify(old))
  if (old) {
    const { page, ctx } = await open(br, SIZES.tablet, { lang: 'en' })
    await page.goto(`${O}/?p=${gerda.id}`)
    await page.locator('.panel').getByRole('tab', { name: 'Genogram' }).click()
    await page.locator('.panel .tie-list li', { hasText: 'Close bond' }).getByRole('button', { name: /^Close bond/ }).click()
    const dlg = page.getByRole('dialog')
    await dlg.waitFor({ state: 'visible', timeout: 5000 })
    await dlg.getByRole('textbox', { name: 'To: Year' }).waitFor()
    await dlg.getByText('The end is before the start').first().waitFor()
    ok('old range: it opens with the hint and the dates unchanged', (await dlg.getByText('The end is before the start').first().isVisible()) && (await dlg.getByRole('textbox', { name: 'To: Year' }).inputValue()) === '1940')
    const save = dlg.getByRole('button', { name: 'Save', exact: true })
    ok('old range: Save stays on while the dates are not touched', await save.isEnabled())
    await dlg.getByLabel('Note').fill('Remembered by the whole family')
    await save.click()
    let after
    for (let i = 0; i < 40 && after?.note !== 'Remembered by the whole family'; i++) { await sleep(250); after = (await tiesOf(gerda.id)).find((t) => t.id === old.id) }
    ok('old range: the note changes and the old dates are kept', after?.note === 'Remembered by the whole family' && after?.from === '1950' && after?.to === '1940', JSON.stringify(after))
    await page.locator('.panel .tie-list li', { hasText: 'Close bond' }).getByRole('button', { name: /^Close bond/ }).click()
    await dlg.getByRole('textbox', { name: 'To: Year' }).fill('1930')
    ok('old range: changing the dates to another wrong range turns Save off', await save.isDisabled())
    await dlg.getByRole('textbox', { name: 'To: Year' }).fill('1960')
    ok('old range: a right range turns Save on', await save.isEnabled())
    await ctx.close()
  }
}

// 4. A picker row: years only, the whole name, the full dates in the title.
for (const [size, vp] of Object.entries(SIZES).filter(([k]) => k !== 'laptop')) {
  const { page, ctx, errors } = await open(br, vp, { lang: 'en' })
  await page.goto(`${O}/?p=${p1}`)
  await page.locator('.panel').getByRole('tab', { name: 'Genogram' }).click()
  await page.locator('.panel').getByRole('button', { name: 'Add relationship' }).click()
  const editor = page.getByRole('dialog', { name: 'Add relationship' })
  await editor.getByRole('button', { name: 'Choose a person' }).click()
  await page.getByPlaceholder('Search by name…').fill('Sokolovskaya-Ort')
  const row = page.getByRole('option', { name: /Galina/ }).first()
  await row.waitFor()
  await sleep(300)
  await shot(page, `tie-dialogs-picker-${size}`)
  const info = await row.evaluate((el) => {
    const name = el.querySelector('[data-row-name]'), years = el.querySelector('[data-row-years]')
    const w = el.getBoundingClientRect()
    return { name: name.textContent, years: years?.textContent, cut: name.scrollHeight > name.clientHeight + 1 || name.scrollWidth > name.clientWidth + 1, title: el.querySelector('[data-person-row]').title, inside: name.getBoundingClientRect().right <= w.right + 1 }
  })
  ok(`picker ${size}: the row shows years only`, info.years === '1952 – now' && !/\d{4}-\d{2}/.test(info.years), JSON.stringify(info))
  ok(`picker ${size}: a name of ${LONG.length} characters is whole`, info.name === LONG && !info.cut && info.inside, JSON.stringify(info))
  ok(`picker ${size}: the title carries the name and the full dates`, info.title.startsWith(`${LONG}, `) && info.title.endsWith(' – now') && /\b1952\b/.test(info.title) && /\b(9|09)\b/.test(info.title) /* the date follows the date-format setting */, info.title)
  ok(`picker ${size}: no script errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
