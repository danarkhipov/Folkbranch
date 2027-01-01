// At the smallest zoom even a single window has more people than the ordinary
// card cache. A quick reversal must not evict them. At rest the cache shrinks.
import { browser, finish, ok, O, COOKIE, shot } from './lib.mjs'
import { pinch } from './perf-lib.mjs'
import { cookiesFor } from './serve.mjs'

const br = await browser()
try {
  const ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true, isMobile: true, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(O, COOKIE))
  const page = await ctx.newPage(), errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(O)
  await page.locator('.world .pcard').first().waitFor({ timeout: 60000 })
  await page.waitForFunction(() => !document.querySelector('.fb-loader-screen'))
  // Thousands of invisible strokes used to arrive in one frame after the fingers lifted.
  await page.evaluate(() => {
    const hits = document.querySelector('.world').getElementsByClassName('line-hit')
    let previous = hits.length, peak = 0, frame
    const measure = () => {
      peak = Math.max(peak, hits.length - previous)
      previous = hits.length
      frame = requestAnimationFrame(measure)
    }
    window.readHits = () => {
      cancelAnimationFrame(frame)
      return { total: hits.length, peak: Math.max(peak, hits.length - previous) }
    }
    measure()
  })
  await page.evaluate(pinch, [[0.005, 1200, 200]])
  await page.waitForFunction(() => document.querySelectorAll('.world > .pcard.afar').length > 1600)
  await page.waitForFunction(() => document.querySelectorAll('.world .line-hit[data-edge-child][tabindex="0"]').length > 1500)
  const hits = await page.evaluate(() => window.readHits())
  ok('a large overview gains its relationship targets over multiple frames', hits.peak > 0 && hits.peak <= 400, `${hits.total} total, ${hits.peak} at once`)
  const r = await page.evaluate(pinch, [[0.8, 950, 650], [0.005, 1200, 800]])
  ok('people already drawn survive a quick return to the overview', r.seen > 1500 && !r.lost, `${r.seen} seen, ${r.lost} lost`)
  await shot(page, 'zoom-thousands-overview')

  // The scaled world has no intrinsic width. A selected link's control must
  // still fit its word, and adding more paths must not steal the focus back.
  await page.waitForFunction(() => document.querySelectorAll('.world .line-hit[data-edge-child]').length > 1500)
  const edge = await page.evaluateHandle(() => {
    const el = [...document.querySelectorAll('.world [data-edge-child]')].find(path => {
      const r = path.getBoundingClientRect()
      return r.left > 350 && r.right < innerWidth - 350 && r.top > 150 && r.bottom < innerHeight - 150
    })
    el.focus({ preventScroll: true })
    return el
  })
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.activeElement?.closest('.linkbar'))
  const label = await page.locator('.linkbar [role=combobox]').first().evaluate(el => {
    const range = document.createRange()
    range.selectNodeContents(el.querySelector('.truncate'))
    return { text: range.toString(), height: range.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight) }
  })
  ok('the relationship fits on one line at the smallest zoom', !!label.text && label.height > 0 && label.height <= label.line + 1, JSON.stringify(label))
  await page.keyboard.press('Escape')
  await page.waitForFunction(path => document.activeElement === path && !document.querySelector('.linkbar'), edge)
  await edge.dispose()

  await page.evaluate(pinch, [[0.85, 1000, 200]])
  await page.waitForFunction(() => Number(document.querySelector('.canvas').style.getPropertyValue('--k')) > 0.4
    && document.querySelectorAll('.world > .pcard').length <= 1000)
  const id = await page.evaluate(() => {
    const person = [...document.querySelectorAll('.world > .pcard:not(.afar)')].find(el => {
      const r = el.getBoundingClientRect()
      return r.x > 60 && r.y > 90 && r.right < innerWidth - 60 && r.bottom < innerHeight - 90
    })
    person.querySelector('.card-main').focus({ preventScroll: true })
    return person.dataset.person
  })
  await page.keyboard.press('Enter')
  await page.waitForFunction(who => new URL(location.href).searchParams.get('p') === who, id)
  ok('a visible person still opens by keyboard after trimming the cache', !!id && !errors.length, errors.join(' | '))
} finally {
  await br.close()
}
finish()
