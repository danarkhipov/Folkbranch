import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createStaticPreviewServer } from './static-preview-server.mjs'

const host = createStaticPreviewServer(process.argv[2] || '.local/browser-demo-website')
const requests = []
host.server.on('request', req => requests.push(req.url))
const origin = await host.listen()
const browser = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(origin + '/?lang=ru')
  await page.locator('.pcard').first().waitFor()
  assert.equal(await page.locator('#demo-warning button').count(), 0)
  await page.waitForFunction(() => document.documentElement.dataset.offlineReady === 'ru', null, { timeout: 120000 })
  const background = requests.slice(requests.indexOf('/demo-sw.js'))
  assert(background.some(url => url.endsWith('.bin')))
  assert(background.length < 100, 'Background preparation must batch small files')
  assert(!requests.some(url => /\/seed\/(en|es|ca)\//.test(url)))
  console.log('Background requests including service worker:', background.length)
  const paths = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys()).find(k => k.startsWith('folkbranch-static-demo-')))
    return (await cache.keys()).map(r => new URL(r.url).pathname)
  })
  assert(paths.includes('/browser-demo/seed/ru/family.sqlite3'))
  assert(paths.some(p => p.startsWith('/browser-demo/seed/ru/photos/')))
  assert(paths.every(p => !p.startsWith('/api/') && (!p.includes('/seed/') || p.includes('/seed/ru/'))))
  await context.setOffline(true)
  await page.goto(origin + '/?lang=ru')
  await page.locator('.pcard').first().waitFor({ timeout: 15000 })
  const point = await page.locator('.card-main').evaluateAll(cards => cards.map(el => {
    const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2
    return el.contains(document.elementFromPoint(x, y)) ? [x, y] : null
  }).find(Boolean))
  assert(point)
  await page.touchscreen.tap(...point)
  const panel = page.locator('aside.panel')
  const name = panel.getByLabel('Имя', { exact: true }).first()
  await name.fill('Офлайнпроверка', { timeout: 10000 })
  await name.press('Enter')
  await page.locator('.pcard', { hasText: 'Офлайнпроверка' }).first().waitFor({ timeout: 6000 })
  const tabs = panel.locator('.panel-tabs [role=tab]')
  assert(await tabs.count() >= 5)
  for (const tab of await tabs.all()) {
    await tab.tap()
    await page.waitForTimeout(220)
    assert.equal(await tab.getAttribute('aria-selected'), 'true')
  }
  await panel.getByRole('button', { name: 'Закрыть', exact: true }).first().tap()
  await panel.waitFor({ state: 'hidden' })
  await page.getByRole('radio', { name: 'Карта', exact: true }).tap()
  await page.locator('.map-track').waitFor()
  await page.locator('.leaflet-atlas-pane canvas.map-canvas').waitFor()
  assert.deepEqual(errors, [])
  assert.deepEqual(host.unexpected, [])
  console.log('Offline navigation, tree, map and language isolation passed', paths.length)
} finally {
  await browser.close()
  await host.close()
}
