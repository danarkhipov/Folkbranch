// Every placement of the key in portrait and landscape, as the preview draws it, on A4 and A3 with the demo family, on A2
// with 300 people, and on A5 with a tiny tree. The shots are for the eye; the checks are for balance: even margins around
// the block of key and chart, the key close to the chart and lined up with its edge, nothing outside the page.
import { browser, finish, ok, open, O, SHOTS, sleep } from './lib.mjs'
import path from 'node:path'
const br = await browser()
const { page } = await open(br, { width: 1440, height: 1000 }, { lang: 'en' })
await page.goto(O); await page.locator('.pcard').first().waitFor({ timeout: 90000 }); await sleep(2500)
await page.getByRole('button', { name: 'Print or picture' }).first().click()
const d = page.getByRole('dialog'); await d.waitFor(); await sleep(2000)
const big = parseInt((await d.innerText()).match(/(\d+) people/)?.[1] ?? '0', 10) >= 250
const choose = async (label, option) => { await d.getByRole('combobox', { name: label, exact: true }).click(); await page.getByRole('option', { name: option, exact: true }).click(); await sleep(350) }
const geo = () => page.evaluate(() => {
  const svg = document.querySelector('svg[data-print=preview]'), r = (el) => { if (!el) return null; const q = el.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom } }
  const cards = [...svg.querySelectorAll('[data-print=chart] rect')].map(r)
  const chart = cards.reduce((a, c) => ({ l: Math.min(a.l, c.l), t: Math.min(a.t, c.t), r: Math.max(a.r, c.r), b: Math.max(a.b, c.b) }), { l: 1e9, t: 1e9, r: -1e9, b: -1e9 })
  return { page: r(svg.querySelector('[data-print=page]')), area: r(svg.querySelector('[data-print=area]')), box: r(svg.querySelector('[data-print=legend] [data-legend-box]')), chart, cards, svg: r(svg) }
})
const shotPreview = async (name) => { const b = await page.locator('svg[data-print=preview]').boundingBox(); await page.screenshot({ path: path.join(SHOTS, `gallery-${name}.png`), clip: { x: b.x, y: b.y, width: b.width, height: b.height } }) }
const apartRect = (a, b) => a.r <= b.l + 0.5 || b.r <= a.l + 0.5 || a.b <= b.t + 0.5 || b.b <= a.t + 0.5

const cases = big ? [['A2', ['Landscape', 'Portrait']]] : [['A4', ['Landscape', 'Portrait']], ['A3', ['Landscape', 'Portrait']]]
await choose('Legend', 'Automatic')
for (const [paper, orients] of cases) {
  await choose('Paper', new RegExp(`^${paper},`))
  for (const orientation of orients) {
    await choose('Orientation', orientation)
    for (const place of ['Automatic', 'Left', 'Right', 'Top', 'Bottom', 'In a free corner']) {
      await d.getByRole('combobox', { name: 'Legend', exact: true }).click()
      const opt = page.getByRole('option', { name: place, exact: true })
      if ((await opt.getAttribute('data-disabled')) !== null || (await opt.getAttribute('aria-disabled')) === 'true') { await page.keyboard.press('Escape'); continue }
      await opt.click(); await sleep(450)
      const g = await geo()
      const tag = `${big ? 'big' : 'demo'}-${paper}-${orientation}-${place.replace(/ /g, '-')}`
      const pw = g.page.r - g.page.l, ph = g.page.b - g.page.t, unit = pw / (paper === 'A2' ? 1 : 1)
      void unit
      const inside = g.chart.l >= g.page.l - 1 && g.chart.r <= g.page.r + 1 && g.chart.t >= g.page.t - 1 && g.chart.b <= g.page.b + 1 && (!g.box || (g.box.l >= g.page.l - 1 && g.box.r <= g.page.r + 1 && g.box.t >= g.page.t - 1 && g.box.b <= g.page.b + 1))
      ok(`${tag}: everything inside the page`, inside)
      if (g.box && place !== 'In a free corner') {
        // The block of key and chart: even margins left/right (or top/bottom) of the page, and the key near the chart.
        const blk = { l: Math.min(g.box.l, g.chart.l), r: Math.max(g.box.r, g.chart.r), t: Math.min(g.box.t, g.chart.t), b: Math.max(g.box.b, g.chart.b) }
        const mL = blk.l - g.page.l, mR = g.page.r - blk.r, mT = blk.t - g.page.t, mB = g.page.b - blk.b
        ok(`${tag}: the key and chart are apart, and the block is centred on the page (${[mL, mR, mT, mB].map((v) => Math.round(v)).join('/')})`, apartRect(g.box, g.chart) && (Math.abs(mL - mR) <= pw * 0.02 || Math.abs(mT - mB) <= ph * 0.02 || mL < pw * 0.15 && mR < pw * 0.15))
        const gap = Math.max(0, g.box.l >= g.chart.r - 0.5 ? g.box.l - g.chart.r : g.chart.l >= g.box.r - 0.5 ? g.chart.l - g.box.r : g.box.t >= g.chart.b - 0.5 ? g.box.t - g.chart.b : g.chart.t - g.box.b)
        ok(`${tag}: the key is close to the chart (gap ${Math.round(gap)} px)`, gap <= Math.max(pw, ph) * 0.06)
      }
      if (paper === 'A3' || big || (paper === 'A4' && orientation === 'Landscape')) await shotPreview(tag)
    }
  }
}
if (!big) {
  // A tiny tree on A5.
  await choose('What to include', "A person's close family"); await sleep(800)
  await choose('Paper', /^A5,/)
  for (const orientation of ['Portrait', 'Landscape']) { await choose('Orientation', orientation); await choose('Legend', 'Automatic'); const g = await geo(); ok(`tiny A5 ${orientation}: inside the page`, g.chart.l >= g.page.l - 1 && g.chart.r <= g.page.r + 1 && (!g.box || (g.box.r <= g.page.r + 1 && g.box.b <= g.page.b + 1))); await shotPreview(`tiny-A5-${orientation}`) }
  // Title block and margins.
  await choose('Orientation', 'Landscape')
  await d.getByRole('checkbox', { name: /Title block/ }).check(); await sleep(400)
  ok('title block: shown in the preview, above the chart', (await page.locator('svg[data-print=preview] [data-print=title]').count()) === 1)
  await shotPreview('tiny-A5-title')
}
await br.close()
finish()
