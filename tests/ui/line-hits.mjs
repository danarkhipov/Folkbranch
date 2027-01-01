// Choosing a line on the chart: every few pixels along every drawn line, a little off it as a hand lands, a line is under the
// pointer; real presses there open the line's bar; and the cards beside the lines still answer. With a mouse and a finger,
// on the whole family at once (lines are thinnest then) and closer. The family is invented (tests/e2e/gen-tangled-family.py).
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { open, ok, finish, sleep, browser, shot, O, COOKIE } from './lib.mjs'

const ged = execFileSync('python3', [fileURLToPath(new URL('../e2e/gen-tangled-family.py', import.meta.url)), '32'], { encoding: 'utf8' })
const imported = await fetch(O + '/api/v1/gedcom/import', { method: 'POST', headers: { cookie: COOKIE, origin: O, 'content-type': 'text/plain' }, body: ged })
if (!imported.ok) throw new Error('import answered ' + imported.status)

const br = await browser()

/** The chart stands: the loader is gone and it has stopped growing out of it. */
const still = async (page) => {
  await page.locator('.card-main').first().waitFor({ timeout: 60000 })
  await page.locator('.fb-loader-screen').waitFor({ state: 'detached', timeout: 60000 })
  await page.waitForFunction(() => !document.querySelector('.world-stage.growing'))
  await sleep(1200)
}

// Every `step` pixels along every line, `off` pixels to each side of it: what takes the press there.
const sweep = (page, off) => page.evaluate((off) => {
  const k = +/scale\(([\d.]+)\)/.exec(document.querySelector('.world').style.transform)[1]
  const points = []
  let other = 0
  const missed = []
  for (const path of document.querySelectorAll('svg.links path.line, svg.links path.union')) {
    const m = path.getScreenCTM(), length = path.getTotalLength()
    if (!m || length * k < 24) continue
    const at = (l) => { const q = path.getPointAtLength(l); return [q.x * m.a + q.y * m.c + m.e, q.x * m.b + q.y * m.d + m.f] }
    // Not at the very ends: there the line meets a card or a dot, which answer for themselves.
    for (let l = 8 / k; l < length - 8 / k; l += 6 / k) {
      const [x, y] = at(l), [ax, ay] = at(l - 1), [bx, by] = at(l + 1)
      const n = Math.hypot(bx - ax, by - ay) || 1
      for (const o of [-off, 0, off]) {
        const px = x - ((by - ay) / n) * o, py = y + ((bx - ax) / n) * o
        if (px < 2 || py < 2 || px > innerWidth - 2 || py > innerHeight - 2) continue
        const e = document.elementFromPoint(px, py)
        if (!e || e.closest('.pcard, .dot-group, button, a, .float, nav, aside, .bottom-row')) { other++; continue }
        // A finger beside a card or a dot is taken as meant for it (the browser's own adjustment of a tap), so it presses
        // only where neither is near.
        const near = [-18, 0, 18].some((dx) => [-18, 0, 18].some((dy) => document.elementFromPoint(px + dx, py + dy)?.closest('.pcard, .dot-group')))
        if (e.classList.contains('line-hit')) points.push([px, py, near])
        else missed.push([Math.round(px), Math.round(py), e.tagName])
      }
    }
  }
  return { k, points, missed, other }
}, off)

/** Cards whose portrait or name is under something else: the hit areas must not take a press meant for a person. */
const covered = (page) => page.evaluate(() => [...document.querySelectorAll('.pcard[data-person]')].flatMap((card) => ['.ava', '.nm'].filter((part) => {
  const r = card.querySelector(part)?.getBoundingClientRect()
  if (!r || r.width < 1 || r.left < 0 || r.top < 80 || r.right > innerWidth - 70 || r.bottom > innerHeight - 80) return false
  // The middle of it, and half way out to each side.
  return [[0, 0], [-.25, 0], [.25, 0], [0, -.25], [0, .25]].some(([dx, dy]) => document.elementFromPoint(r.x + r.width * (.5 + dx), r.y + r.height * (.5 + dy))?.classList.contains('line-hit'))
}).map((part) => `${card.dataset.person} ${part}`)))

for (const [who, size, touch] of [['mouse', { width: 1440, height: 900 }, false], ['finger', { width: 1024, height: 768 }, true]]) {
  const { page, ctx, errors } = touch
    ? await (async () => {
        const made = await open(br, size)
        const cookies = await made.ctx.cookies()
        await made.ctx.close()
        const ctx = await br.newContext({ viewport: size, hasTouch: true, isMobile: true, locale: 'en-GB' })
        await ctx.addCookies(cookies)
        await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
        const page = await ctx.newPage(), errors = []
        page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)))
        return { page, ctx, errors }
      })()
    : await open(br, size)
  await page.goto(O)
  await still(page)
  for (const [view, keys, off] of [['the whole family', '0', 5], ['closer', '++', touch ? 8 : 5]]) {
    for (const key of keys) { await page.keyboard.press(key); await sleep(250) }
    await sleep(1200)
    const found = await sweep(page, off)
    const total = found.points.length + found.missed.length
    ok(`${who}, ${view}: ${off}px beside any line there is still a line to press`, total > 200 && found.missed.length <= total * 0.01,
      `scale ${found.k.toFixed(2)}, missed ${found.missed.length} of ${total} ${JSON.stringify(found.missed.slice(0, 4))}`)
    const taken = await covered(page)
    ok(`${who}, ${view}: no line takes a press meant for a face or a name`, taken.length === 0, JSON.stringify(taken.slice(0, 6)))
    // Real presses, spread over the whole chart.
    let pressed = 0, chosen = 0
    const dead = []
    const aims = touch ? found.points.filter(([, , near]) => !near) : found.points
    for (let i = 0, step = Math.max(1, Math.floor(aims.length / 20)); i < aims.length && pressed < 20; i += step) {
      const [x, y] = aims[i]
      if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y)
      pressed++
      if (await page.locator('.linkbar, .tie-bar').first().waitFor({ timeout: 1500 }).then(() => true, () => false)) chosen++
      else dead.push([Math.round(x), Math.round(y)])
      await page.keyboard.press('Escape')
      await page.locator('.linkbar, .tie-bar').first().waitFor({ state: 'detached', timeout: 1500 }).catch(() => {})
      // A second press at once would count as a double one.
      await sleep(700)
    }
    ok(`${who}, ${view}: a press on a line chooses it`, pressed >= 15 && chosen === pressed, `${chosen} of ${pressed} ${JSON.stringify(dead.slice(0, 4))}`)
    await shot(page, `line-hits-${who}-${keys === '0' ? 'whole' : 'closer'}`)
  }
  ok(`${who}: nothing broke on the page`, errors.length === 0, errors.slice(0, 2).join(' | '))
  await ctx.close()
}
await br.close()
finish()
