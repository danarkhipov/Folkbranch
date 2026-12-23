// The print dialog's key: one small boxed legend, in a word or two a row, with no counts, placed automatically or at the
// left, right, top, bottom or in a free corner of the page; the chart is scaled after the key takes its room. The preview is
// the print: key and chart apart, both inside the page, the key a small part of the sheet. Invented people only.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { browser, revealChartActions, finish, ok, open, O, shot, sleep } from './lib.mjs'
import { crowd } from './geo.mjs'
import { choose, dialog, drawn, mode, segment, state } from './print-window.mjs'

await crowd()
const br = await browser()
const apart = (a, b) => a.r <= b.l + 1 || b.r <= a.l + 1 || a.b <= b.t + 1 || b.b <= a.t + 1
const within = (a, p) => a.l >= p.l - 1 && a.r <= p.r + 1 && a.t >= p.t - 1 && a.b <= p.b + 1
const area = (a) => (a.r - a.l) * (a.b - a.t)

for (const [name, size] of [['1440', { width: 1440, height: 900 }], ['914', { width: 914, height: 992 }], ['390', { width: 390, height: 844 }]]) {
  const { page, ctx, errors } = await open(br, size, { lang: 'en' })
  await page.goto(O); await page.locator('.pcard').first().waitFor({ timeout: 60000 }); await sleep(1200)
  await page.locator('.view-tools .legend-toggle').click(); await sleep(500)
  await page.locator('#legend-tab-chart-markers').click(); await sleep(300)
  const onScreen = await page.locator('section.chart-legend .legend-list li').count()
  await page.keyboard.press('Escape')
  await revealChartActions(page)
  await page.getByRole('button', { name: 'Print or picture' }).first().click()
  await dialog(page).waitFor(); await drawn(page)

  let s = await state(page)
  ok(`${name}: the key is on by default (Automatic), as the chart has markers and lines`, !!s.box && s.markers > 0, JSON.stringify({ m: s.markers }))
  ok(`${name}: its markers are the ones the on-screen legend lists, no more`, s.markers === onScreen, `${s.markers} vs ${onScreen}`)
  ok(`${name}: the key is a small box: under 15% of the page, with a border, and apart from the chart`, !!s.box && area(s.box) / area(s.page) <= 0.15 && apart(s.box, s.chart) && within(s.box, s.page) && within(s.chart, s.page), JSON.stringify({ share: s.box && s.page ? area(s.box) / area(s.page) : null }))
  ok(`${name}: short words and no counts: no number stands alone in it`, s.text.length > 5 && !s.text.some((t) => /^\d+$/.test(t)) && s.text.includes('Marriage') && !s.text.some((t) => /children come from/i.test(t)), s.text.slice(0, 8).join('|'))
  ok(`${name}: the dialog does not scroll sideways`, await page.evaluate(() => { const d = document.querySelector('[role=dialog]'); return d.scrollWidth <= d.clientWidth + 1 }))
  await shot(page, `print-legend-${name}-auto-a3`)

  // Each placement, on a landscape and a portrait page of three sizes.
  for (const paper of ['A4', 'A3', 'A5']) {
    await choose(page, 'Paper', new RegExp(`^${paper} ·`))
    for (const orientation of ['Landscape', 'Portrait']) {
      await segment(page, 'Orientation', orientation)
      for (const place of ['Left', 'Right', 'Top', 'Bottom', 'In a free corner']) {
        const combo = dialog(page).getByRole('combobox', { name: 'Legend', exact: true })
        await combo.click()
        const opt = page.getByRole('option', { name: place, exact: true })
        if (await opt.getAttribute('aria-disabled') === 'true' || await opt.getAttribute('data-disabled') !== null) { await page.keyboard.press('Escape'); ok(`${name}: ${paper} ${orientation}: no free corner, so that option is off`, place === 'In a free corner'); continue }
        await opt.click(); await sleep(400)
        s = await state(page)
        const portrait = s.page.r - s.page.l < s.page.b - s.page.t
        const inPage = !!s.box && within(s.box, s.page) && within(s.chart, s.page)
        const clear = place === 'In a free corner' ? s.cardsUnderKey === 0 : apart(s.box, s.chart)
        ok(`${name}: ${paper} ${orientation} (${portrait ? 'portrait' : 'landscape'}), key ${place}: inside the page, off the chart, under 15%`, inPage && clear && area(s.box) / area(s.page) <= 0.15 && portrait === (orientation === 'Portrait'), JSON.stringify({ inPage, clear, share: s.box && s.page ? +(area(s.box) / area(s.page)).toFixed(3) : null }))
        if (paper === 'A3' && orientation === 'Landscape' && name === '1440') await shot(page, `print-legend-a3-land-${place.replace(/ /g, '-')}`)
        if (paper === 'A4' && name === '1440') await shot(page, `print-legend-a4-${orientation}-${place.replace(/ /g, '-')}`)
      }
    }
  }
  await segment(page, 'Orientation', 'Automatic')
  await choose(page, 'Paper', /^A3 ·/)
  await choose(page, 'Legend', 'Automatic')

  // Size: small, medium, large keep their share.
  for (const sz of ['Medium', 'Large', 'Small']) {
    await segment(page, 'Legend size', sz)
    s = await state(page)
    ok(`${name}: size ${sz}: the key is still inside the page and apart from the chart`, !!s.box && within(s.box, s.page) && apart(s.box, s.chart) && area(s.box) / area(s.page) <= 0.2)
  }
  // Genogram off: markers and relationship lines leave the chart and the key.
  await dialog(page).getByRole('checkbox', { name: /Genogram/ }).uncheck(); await sleep(500)
  s = await state(page)
  ok(`${name}: genogram off: no markers in the key`, s.markers === 0)
  await dialog(page).getByRole('checkbox', { name: /Genogram/ }).check(); await sleep(500)
  // No legend.
  await choose(page, 'Legend', 'No legend')
  s = await state(page)
  ok(`${name}: "No legend" leaves only the chart`, !s.box && s.markers === 0)
  await choose(page, 'Legend', 'Left')
  // Last choices are kept.
  await dialog(page).getByRole('button', { name: 'Close' }).first().click().catch(() => page.keyboard.press('Escape'))
  await sleep(400)
  await revealChartActions(page)
  await page.getByRole('button', { name: 'Print or picture' }).first().click(); await dialog(page).waitFor(); await drawn(page)
  ok(`${name}: the last choices are remembered (paper A3, legend at the left)`, (await dialog(page).getByRole('combobox', { name: 'Legend', exact: true }).innerText()).includes('Left') && (await dialog(page).getByRole('combobox', { name: 'Paper', exact: true }).innerText()).startsWith('A3'))
  ok(`${name}: the preview is a drawing of the sheet, in the sheet's shape`, await page.evaluate(() => { const img = document.querySelector('[data-print=drawing]'), g = JSON.parse(document.querySelector('[data-print=preview]').dataset.geometry); return img.naturalWidth > 300 && Math.abs(img.naturalWidth / img.naturalHeight - g.page[0] / g.page[1]) < 0.02 }))
  ok(`${name}: Download stays on the screen while the settings scroll`, await page.evaluate(() => { const panel = document.querySelector('[data-print=settings]'); panel.scrollTop = panel.scrollHeight; const b = document.querySelector('[data-export-button]').getBoundingClientRect(), pv = document.querySelector('[data-print=preview]').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && pv.top >= 0 && pv.height > 150 }))

  if (name === '1440') {
    // Margins, custom size, title block and SVG.
    await choose(page, 'Paper', /^A4 ·/); await segment(page, 'Orientation', 'Landscape'); await choose(page, 'Legend', 'Automatic')
    const widthOf = async () => { const g = await state(page); return g.chart.r - g.chart.l }
    await segment(page, 'Margins', 'Narrow'); const narrow = await widthOf()
    await segment(page, 'Margins', 'Wide'); const wide = await widthOf()
    ok(`${name}: narrow margins leave a larger chart than wide ones`, narrow > wide, `${Math.round(narrow)} vs ${Math.round(wide)}`)
    await segment(page, 'Margins', 'Normal')
    await choose(page, 'Paper', 'Custom size')
    const custom = dialog(page).locator('[data-print=custom]')
    await custom.getByRole('spinbutton', { name: 'Width' }).fill('200'); await custom.getByRole('spinbutton', { name: 'Height' }).fill('20'); await sleep(400)
    ok(`${name}: a custom size outside the limits is held to them and says so`, /Sizes from 60 to 1500 mm/.test(await custom.innerText()), await custom.innerText())
    await custom.getByRole('spinbutton', { name: 'Height' }).fill('300'); await segment(page, 'Orientation', 'Portrait')
    const cg = await state(page)
    ok(`${name}: custom 200 × 300 mm is a portrait page of that ratio, shown as 1 : 1.50`, /1 : 1\.50/.test(await custom.innerText()) && Math.abs((cg.page.b - cg.page.t) / (cg.page.r - cg.page.l) - 1.5) < 0.02 && within(cg.chart, cg.page))
    await shot(page, `print-legend-${name}-custom`)
    await choose(page, 'Paper', /^A4 ·/); await segment(page, 'Orientation', 'Landscape')
    await dialog(page).getByRole('checkbox', { name: /Title block/ }).check(); await sleep(400)
    const titled = await state(page)
    ok(`${name}: the title block is on the page and the chart stays inside it`, titled.title && within(titled.chart, titled.page))
    await segment(page, 'File type', 'SVG')
    const dl = page.waitForEvent('download')
    await dialog(page).getByRole('button', { name: 'Download SVG' }).click()
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'legend-')), 'page.svg'); await (await dl).saveAs(file)
    const { readFileSync, statSync } = await import('node:fs')
    const svg = readFileSync(file, 'utf8')
    ok(`${name}: the SVG is a page of vector with the key and names as outlines, and of a sane size (${Math.round(statSync(file).size / 1024)} KB)`, svg.startsWith('<?xml') && /viewBox="0 0 \d/.test(svg) && !svg.includes('<text') && svg.includes('<use ') && svg.includes('<image ') && statSync(file).size < 6_000_000)
    await segment(page, 'File type', 'PDF')
    await dialog(page).getByRole('checkbox', { name: /Title block/ }).uncheck()
    await choose(page, 'Paper', /^A3 ·/)
  }

  // Tape sheets.
  await mode(page, 'Sheets'); await drawn(page)
  s = await state(page)
  const every = dialog(page).getByRole('checkbox', { name: 'Legend on every sheet' })
  ok(`${name}: taped sheets: the key is clear of the chart, and may be kept to the first sheet`, !!s.box && apart(s.box, s.chart) && (await every.isChecked()))
  await every.uncheck(); await drawn(page)
  await every.check(); await drawn(page)
  await shot(page, `print-legend-${name}-sheets`)
  // A picture: resolution, background and the key beside the chart.
  await mode(page, 'Picture'); await drawn(page)
  s = await state(page)
  ok(`${name}: picture: the key is clear of the chart and inside the picture`, !!s.box && apart(s.box, s.chart) && within(s.box, s.page))
  const px = async () => (await dialog(page).getByRole('status').innerText()).match(/([\d,]+) × ([\d,]+)/)?.slice(1).map((n) => +n.replace(/,/g, ''))
  await segment(page, 'Resolution', '150'); const a = await px()
  await segment(page, 'Resolution', '300'); const b = await px()
  ok(`${name}: picture: 300 dpi is twice 150 dpi in each side (or capped by the browser)`, !!a && !!b && b[0] >= a[0] && b[0] <= 2 * a[0] + 2, JSON.stringify([a, b]))
  await segment(page, 'Background', 'Transparent'); await drawn(page)
  await shot(page, `print-legend-${name}-picture`)
  await segment(page, 'Background', 'Paper tone')
  ok(`${name}: no errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
  await ctx.close()
}

// A chart with no marker, tie or special line: no key by default.
{
  const { page, ctx } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  await page.addInitScript(() => localStorage.setItem('folkbranch.chart.layers', '{"markers":false}'))
  await page.goto(O); await page.locator('.pcard').first().waitFor({ timeout: 60000 }); await sleep(1200)
  await page.getByRole('button', { name: 'Print or picture' }).first().click()
  await dialog(page).waitFor(); await drawn(page)
  const s = await state(page)
  ok('markers off on the chart: the dialog starts with the genogram off and no marker in the key', s.markers === 0)
  await shot(page, 'print-legend-plain')
  await ctx.close()
}
await br.close()
finish()
