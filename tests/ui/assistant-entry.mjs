// The AI assistant has an entry of its own: a spark and the word «AI» in the bottom row, not a tab in the top bar. It keeps
// its full name as label, hint and open state, overlaps no other bar, and what it opens never moves the bottom row: the
// panel stands above the row, with a gap, inside the screen.
import { browser, finish, ok, open, O, shot, sleep } from './lib.mjs'

const innerWidthOf = (size) => size.width
const br = await browser()
for (const size of [{ width: 390, height: 844 }, { width: 914, height: 992 }, { width: 1440, height: 900 }]) {
  const L = `${size.width}`
  const { page, ctx, errors } = await open(br, size)
  page.setDefaultTimeout(15000)
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(1200)
  const entry = page.locator('.bottom-row .assistant-entry')
  ok(`${L} the assistant has its own button in the bottom row`, (await entry.count()) === 1)
  ok(`${L} it is no longer in the main bar`, (await page.locator('.main-bar [aria-label="AI assistant"]').count()) === 0)
  const read = () => entry.evaluate((el) => {
    const s = getComputedStyle(el), r = el.getBoundingClientRect()
    const rival = [...document.querySelectorAll('.main-bar, .view-bar, .view-tools, section.chart-legend, .bottom-row > :not(.assistant-entry)')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map((e) => { const q = e.getBoundingClientRect(); return { n: e.className.toString().slice(0, 30), hit: q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1 } }).filter((x) => x.hit)
    return { bg: s.backgroundColor, color: s.color, w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y), inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, text: el.innerText.trim(), label: el.getAttribute('aria-label'), expanded: el.getAttribute('aria-expanded'), hint: el.dataset.hint ?? '', rival, rim: s.backgroundImage, spark: !!el.querySelector('svg'), anim: getComputedStyle(el, '::after').animationName }
  })
  const a = await read()
  ok(`${L} it wears the accent: a gradient rim, light text`, a.color === 'rgb(255, 253, 248)' && a.rim.includes('gradient'), `${a.color} ${a.rim.slice(0, 60)}`)
  ok(`${L} a spark and just «AI»`, a.text === 'AI' && a.spark, JSON.stringify(a.text))
  ok(`${L} it keeps its name and hint`, a.label === 'AI assistant' && a.hint.length > 10, `${a.label}`)
  ok(`${L} a finger-sized target`, a.h >= 44 && a.w >= 44, `${a.w}x${a.h}`)
  ok(`${L} it is on the screen and overlaps no bar`, a.inside && a.rival.length === 0, JSON.stringify({ at: [a.x, a.y], rival: a.rival }))
  ok(`${L} idle, a slow sheen runs`, a.anim === 'ai-sheen', a.anim)
  const rowBox = () => page.locator('.bottom-row').evaluate((el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10) })
  const kids = () => page.locator('.bottom-row > *').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10) }))
  const rowBefore = await rowBox(), kidsBefore = await kids()
  await shot(page, `assistant-entry-closed-${L}`)
  await entry.click(); await sleep(900)
  const b = await read()
  ok(`${L} open, it says so`, b.expanded === 'true')
  ok(`${L} open, it is filled and its sheen rests`, b.rim.includes('gradient') && b.anim === 'none')
  // Wide screens: the chat is a column docked at the left and the whole app moves right by its width, so the bottom row moves
  // with the app (same size, same height, shifted sideways, clear of the column). Narrow screens: a sheet above the row, nothing moves.
  const docked = await page.evaluate(() => { const d = getComputedStyle(document.documentElement).getPropertyValue('--dock-w').trim(); return d !== '' && d !== '0px' })
  const sheet = await page.locator('aside.assistant').evaluate((el) => { const r = el.getBoundingClientRect(), row = document.querySelector('.bottom-row').getBoundingClientRect(), bar = document.querySelector('.main-bar')?.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, rowTop: row.top, rowLeft: row.left, barTop: bar?.top ?? innerHeight, scrolls: [...el.querySelectorAll('*')].some((c) => /(auto|scroll)/.test(getComputedStyle(c).overflowY)) || /(auto|scroll)/.test(getComputedStyle(el).overflowY) } })
  const rowNow = await rowBox(), kidsNow = await kids()
  if (docked) {
    const dx = rowNow[0] - rowBefore[0]
    ok(`${L} docked, the bottom row moves with the app and keeps its size and height`, dx > 0 && rowNow[1] === rowBefore[1] && rowNow[2] === rowBefore[2] && rowNow[3] === rowBefore[3] && kidsNow.every((k, i) => Math.abs(k[0] - kidsBefore[i][0] - dx) < 0.5 && k[1] === kidsBefore[i][1] && k[2] === kidsBefore[i][2]), JSON.stringify({ rowBefore, now: rowNow, kidsBefore, kidsNow }))
    ok(`${L} docked, the column stands left of the bottom row`, sheet.right <= sheet.rowLeft + 0.5, JSON.stringify(sheet))
  } else {
    ok(`${L} opening moves nothing in the bottom row`, JSON.stringify(rowNow) === JSON.stringify(rowBefore) && JSON.stringify(kidsNow) === JSON.stringify(kidsBefore), JSON.stringify({ rowBefore, now: rowNow }))
    ok(`${L} the panel stands above the bottom row, with a gap`, sheet.bottom <= sheet.rowTop - 6 && sheet.bottom > sheet.rowTop - 20, JSON.stringify(sheet))
  }
  ok(`${L} the panel is inside the screen and clear of the top bar`, sheet.top >= 8 && sheet.left >= 0 && sheet.right <= innerWidthOf(size) && sheet.bottom <= size.height, JSON.stringify(sheet))
  await page.keyboard.press('Escape'); await sleep(500)
  ok(`${L} Esc closes it and the button follows`, (await read()).expanded === 'false')
  await entry.click(); await sleep(600)
  const was = (await read()).expanded
  await entry.click(); await sleep(500)
  ok(`${L} the button itself closes it again`, was === 'true' && (await read()).expanded === 'false')
  await entry.click(); await sleep(900)
  ok(`${L} open, it still overlaps no bar`, b.inside && b.rival.length === 0, JSON.stringify({ at: [b.x, b.y], rival: b.rival }))
  ok(`${L} the panel opened`, (await page.locator('.assistant, [data-assistant]').count()) > 0 || (await page.getByRole('heading').filter({ hasText: /assistant/i }).count()) > 0)
  await shot(page, `assistant-entry-open-${L}`)
  // The shortcut still opens and closes it, and the button follows.
  await page.locator('body').click({ position: { x: 3, y: 3 } }).catch(() => {})
  await page.keyboard.press('Control+j'); await sleep(500)
  ok(`${L} Ctrl+J closes it, the button follows`, (await read()).expanded === 'false')
  await page.keyboard.press('Control+j'); await sleep(500)
  ok(`${L} Ctrl+J opens it again`, (await read()).expanded === 'true')
  // The map has the entry too, and nothing of the map's own lies under it.
  await page.goto(`${O}/?view=map`)
  await page.locator('.map-face').first().waitFor({ state: 'attached', timeout: 60000 })
  await sleep(1500)
  const m = await read()
  const under = await entry.evaluate((el) => { const r = el.getBoundingClientRect(); return [...document.querySelectorAll('button, [role=slider], input, .leaflet-control')].filter((e) => e !== el && !el.contains(e) && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').filter((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1 }).map((e) => (e.getAttribute('aria-label') || e.className.toString()).slice(0, 40)) })
  ok(`${L} map: the entry is there, in view, over nothing`, m.inside && m.rival.length === 0 && under.length === 0, JSON.stringify({ at: [m.x, m.y], rival: m.rival, under }))
  await shot(page, `assistant-entry-map-${L}`)
  ok(`${L} no script error`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
