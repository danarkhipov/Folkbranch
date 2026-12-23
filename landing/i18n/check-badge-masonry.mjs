// Check the marker catalogue on the published static homes, shut and opened, against the app's own catalogue, and the
// Railway card. BROWSER=webkit runs Safari's engine. SHOTS=<folder> also saves 2x pictures of the panel.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { chromium, webkit } from 'playwright-core'
import { MARKERS, MARKER_CATEGORIES } from '../../lib/genogram-catalogue.ts'
import { createStaticPreviewServer } from '../../tests/static-preview-server.mjs'

const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const host = createStaticPreviewServer('landing/site')
const origin = await host.listen()
const browser = process.env.BROWSER === 'webkit' ? await webkit.launch() : await chromium.launch({ headless:true, args:['--use-mock-keychain','--password-store=basic'] })
const groups = MARKER_CATEGORIES.map((c) => ({ id: c.id, markers: MARKERS.filter((m) => m.category === c.id).map((m) => m.id) }))
// Width of the window, then the columns the opened catalogue must have there.
// The pages may describe a newer app than this branch holds; then the panel comes from the cache.
const older = MARKERS.length < JSON.parse(readFileSync(new URL('markers-cache.json', import.meta.url), 'utf8')).en.markers
const views = [[390,844,1],[820,1180,2],[1024,768,3],[1180,820,3],[1440,900,3]]

// Everything inside its card: no icon cut or missing, no word sticking out, one stroke weight.
const inside = (rail) => {
  const out = []
  const seen = [...rail.querySelectorAll('.badgeTopic article, .badgeTopic article *')].filter((e) => e.checkVisibility() && !e.closest('svg'))
  for (const el of seen) {
    const box = el.getBoundingClientRect()
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth) out.push(`wide: ${el.tagName} ${el.textContent.slice(0, 40)}`)
    if (el.tagName !== 'I') continue
    const icon = el.querySelector('svg')
    const at = icon.getBoundingClientRect()
    if (at.width < 12 || at.left < box.left - .5 || at.right > box.right + .5 || at.top < box.top - .5 || at.bottom > box.bottom + .5) out.push(`icon: ${el.parentElement.textContent}`)
    if (icon.getAttribute('stroke-width') !== '1.65') out.push(`weight: ${el.parentElement.textContent}`)
  }
  return out
}

try {
  for (const path_ of ['/', '/ru/', '/es/', '/ca/']) for (const [width, height, want] of views) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1200, deviceScaleFactor: shots ? 2 : 1 })
    const page = await context.newPage()
    await page.route("**/*", route => route.request().url().startsWith(origin) ? route.continue() : route.abort())
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(origin + path_)
    const at = `${path_} ${width}`
    const lang = path_.split('/')[1] || 'en'
    const rail = page.locator('#badges')
    const toggle = page.locator('.badgePanel button.catalog')
    const shot = async (name) => {
      if (!shots) return
      // The sticky header would cover the top of a tall picture.
      await page.locator('.badgePanel').screenshot({ path: path.join(shots, `${lang}-${width}-${name}.png`), style: 'header.top{visibility:hidden}', animations: 'disabled' })
    }
    assert.match(await toggle.textContent(), new RegExp(`\\b(${MARKERS.length}|128)\\b`), `${at}: button count`)
    assert.match(await page.locator('h3[data-marker-counts]').textContent(), new RegExp(`\\b(${MARKERS.length}|128)\\b`), `${at}: heading count`)
    await rail.scrollIntoViewIfNeeded()
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(1200) // the cards are dealt out as they come into view
    assert.deepEqual(await rail.evaluate(inside), [], `${at}: shut`)
    await shot('shut')
    await toggle.click()
    await page.waitForTimeout(200)
    const found = await rail.evaluate((el) => [...el.querySelectorAll('article')].map((a) => ({ id: a.dataset.group, markers: [...a.querySelectorAll('[data-kind]')].filter((s) => s.checkVisibility()).map((s) => s.dataset.kind) })))
    if (!older) assert.deepEqual(found, groups, `${at}: the cards are not the app's catalogue`)
    else assert.equal(found.flatMap((g) => g.markers).length, 128, `${at}: markers shown`)
    assert.deepEqual(await rail.evaluate(inside), [], `${at}: opened`)
    const layout = await rail.evaluate((el) => {
      const root = el.getBoundingClientRect()
      const cards = [...el.querySelectorAll('article')].map((a) => {
        const r = a.getBoundingClientRect()
        // Blank left under the card's last row when it is drawn down to the column's bottom edge.
        const blank = r.bottom - a.lastElementChild.getBoundingClientRect().bottom - parseFloat(getComputedStyle(a).paddingBottom)
        return { x: Math.round(r.x), top: r.top, bottom: r.bottom, left: r.left, right: r.right, blank }
      })
      const columns = [...new Set(cards.map((c) => c.x))].sort((a, b) => a - b).map((x) => cards.filter((c) => c.x === x).sort((a, b) => a.top - b.top))
      return {
        outside: cards.filter((c) => c.left < root.left - 1 || c.right > root.right + 1).length,
        columns: columns.length,
        gaps: columns.flatMap((col) => col.slice(1).map((card, i) => card.top - col[i].bottom)),
        tops: columns.map((col) => col[0].top),
        bottoms: columns.map((col) => col.at(-1).bottom),
        blank: Math.max(...cards.map((c) => c.blank)),
        overflow: el.parentElement.scrollWidth - el.parentElement.clientWidth,
      }
    })
    const spread = (list) => Math.max(...list) - Math.min(...list)
    assert.equal(layout.columns, want, `${at}: columns`)
    assert.equal(layout.outside, 0, `${at}: card outside catalogue`)
    assert(layout.overflow <= 0, `${at}: the panel is ${layout.overflow}px wider than the page`)
    assert(layout.gaps.every((g) => g >= 0 && g <= 16), `${at}: gaps between cards ${layout.gaps}`)
    assert(spread(layout.tops) <= 1 && spread(layout.bottoms) <= 1, `${at}: a hole under a column, bottoms ${layout.bottoms}`)
    assert(layout.blank <= 120, `${at}: ${Math.round(layout.blank)}px blank inside a card`)
    await shot('open')
    // Shut again: the fan comes back as it was.
    await toggle.click()
    assert.deepEqual(await rail.evaluate((el) => [el.classList.contains('packed'), [...el.querySelectorAll('.badgeTopic')].filter((t) => t.checkVisibility()).length]), [false, 5], `${at}: shut again`)
    await page.locator('#tab-railway').click()
    const railway = await page.locator('#panel-railway a').evaluate((el) => { const t = el.querySelector('strong'), r = t.getBoundingClientRect(); return { width: r.width, scroll: t.scrollWidth, lines: r.height / parseFloat(getComputedStyle(t).lineHeight), arrow: !!el.querySelector(':scope > .fb-ext:last-child') } })
    assert(railway.width >= railway.scroll - 1 && railway.lines < 1.5 && railway.arrow, `${at}: ${JSON.stringify(railway)}`)
    assert.deepEqual(errors, [], `${at}: script errors`)
    console.log(path_, width, `columns=${layout.columns}`, `blank=${Math.round(layout.blank)}`)
    await context.close()
  }
} finally { await browser.close(); await host.close() }
