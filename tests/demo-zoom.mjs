import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createStaticPreviewServer } from './static-preview-server.mjs'

const host = createStaticPreviewServer(process.argv[2] || '.local/browser-demo-website')
const origin = await host.listen()
const browser = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
try {
  for (const [width, height] of [[390, 844], [820, 1180], [1180, 820], [844, 390]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(origin + '/browser-demo/?lang=ru')
    await page.locator('.pcard').first().waitFor()
    await page.waitForTimeout(1200)
    const toggle = page.locator('.view-tools .legend-toggle')
    await toggle.tap()
    await page.locator('.legend-panel').waitFor()
    await page.waitForTimeout(400)
    const metrics = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect()
      const legend = rect('.legend-panel')
      const bars = [...document.querySelectorAll('.bottom-row,nav.main-bar')].map(el => el.getBoundingClientRect())
      const buttons = [...document.querySelectorAll('.view-tools .bar-btn,.main-bar .bar-btn')].filter(b => b.offsetHeight)
      return {
        reachable: buttons.length > 0 && buttons.every(b => b.offsetHeight >= 44),
        overlap: bars.some(bar => legend.bottom > bar.top && legend.top < bar.bottom && legend.left < bar.right && legend.right > bar.left),
        overflow: document.documentElement.scrollWidth > innerWidth,
      }
    })
    assert.deepEqual(metrics, { reachable: true, overlap: false, overflow: false })
    await page.evaluate(() => document.activeElement.blur())
    await page.keyboard.press('Escape')
    await page.locator('.legend-panel').waitFor({ state: 'hidden' })
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false')

    const cdp = await page.context().newCDPSession(page)
    async function pinch(x, y) {
      const send = (type, radius) => cdp.send('Input.dispatchTouchEvent', {
        type, touchPoints: radius ? [{ x: x - radius, y, id: 0 }, { x: x + radius, y, id: 1 }] : [],
      })
      await send('touchStart', 80)
      for (let r = 78; r >= 36; r -= 3) {
        await send('touchMove', r)
        await page.waitForTimeout(17)
      }
      await send('touchEnd', 0)
      await page.waitForTimeout(550)
    }
    await pinch(width / 2, height * 0.44)
    assert(await page.locator('.pcard').count())
    assert.equal(await page.locator('aside.panel, [role="dialog"]').filter({ visible: true }).count(), 0)
    await page.getByRole('radio', { name: 'Карта', exact: true }).tap()
    await page.locator('.leaflet-atlas-pane canvas.map-canvas').waitFor()
    await page.waitForTimeout(1200)
    await page.evaluate(() => {
      window.framesTest = []
      const tick = () => {
        const el = document.querySelector('.leaflet-atlas-pane canvas.map-canvas')
        const a = el.getBoundingClientRect(), v = document.querySelector('.leaflet-container').getBoundingClientRect()
        const gap = Math.max(0, a.left - v.left, a.top - v.top, v.right - a.right, v.bottom - a.bottom)
        window.framesTest.push({ gap, pixels: el.width * el.height, width: Math.round(a.width) })
        if (window.framesTest.length < 180) requestAnimationFrame(tick)
      }
      tick()
    })
    await pinch(width / 2, height * 0.41)
    const frames = await page.evaluate(() => window.framesTest)
    assert(new Set(frames.map(f => f.width)).size > 1, 'Map did not zoom')
    assert(frames.every(f => f.gap <= 1 && f.pixels > 0 && f.pixels <= 3000000))
    assert.deepEqual(errors, [])
    console.log(width, frames.length, 'map frames covered the viewport')
    await page.close()
  }
} finally {
  await browser.close()
  await host.close()
}
