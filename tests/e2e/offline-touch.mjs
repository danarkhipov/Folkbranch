// Run with FG_IMAGE pointing to a local production build. The archive is synthetic and disposable.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright-core'
import { boot, cookiesOf, docker, IMAGE } from './lib.mjs'

async function until(check) {
  const deadline = Date.now() + 30000
  while (!await check()) {
    assert(Date.now() < deadline, 'Timed out waiting for ' + check)
    await new Promise(resolve => setTimeout(resolve, 400))
  }
}

const name = 'fg-offline-' + randomUUID()
const browser = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
try {
  const { B, cookie } = await boot(name, 18462, IMAGE, { volume: false, people: 120 })
  for (const [width, height] of [[390, 844], [820, 1180], [1180, 820], [1366, 900]]) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 1300, hasTouch: width < 1300, deviceScaleFactor: 2 })
    if (width === 390) {
      // Start on a metered connection and reconnect without reloading. The
      // map must still draw without workers or OffscreenCanvas.
      await context.addInitScript(() => {
        const connection = Object.assign(new EventTarget(), { saveData: true, effectiveType: '2g' })
        Object.defineProperty(navigator, 'connection', { configurable: true, value: connection })
        Object.defineProperty(window, 'Worker', { configurable: true, value: undefined })
        Object.defineProperty(window, 'OffscreenCanvas', { configurable: true, value: undefined })
      })
    }
    await context.addCookies(cookiesOf(cookie))
    const page = await context.newPage()
    const errors = []
    const press = width < 1300 ? 'tap' : 'click'
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(B + '/')
    await page.locator('.pcard').first().waitFor()
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
    const hasAtlas = () => page.evaluate(async () => !!(await caches.match('/atlas/names-ru.json')))
    if (width === 390) {
      await page.waitForFunction(() => !document.querySelector('.fb-loader-screen'))
      await page.waitForTimeout(4000)
      assert.equal(await hasAtlas(), false, 'Data Saver fetched the map')
      await page.evaluate(() => {
        Object.assign(navigator.connection, { saveData: false, effectiveType: '4g' })
        navigator.connection.dispatchEvent(new Event('change'))
      })
    }
    // No trip to Settings or manual download should be needed.
    await until(hasAtlas)
    const paths = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async key =>
      (await (await caches.open(key)).keys()).map(request => new URL(request.url).pathname)))).flat())
    assert(!paths.some(path => path.startsWith('/api/')))
    for (const part of ['land', 'lakes', 'rivers', 'borders']) {
      assert(paths.includes('/atlas/' + part + '.json'), 'Map labels arrived before ' + part)
    }
    await context.setOffline(true)
    const id = await page.locator('.pcard').evaluateAll(cards => cards.find(el => {
      const r = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    })?.dataset.person)
    assert(id)
    await page.locator(`[data-person="${id}"] .card-main`).first()[press]()
    const panel = page.locator('aside.panel')
    const field = panel.getByLabel('Имя', { exact: true }).first()
    const updated = 'Тест' + width
    await field.fill(updated, { timeout: 10000 })
    await field.press('Enter')
    await page.locator('.pcard', { hasText: updated }).first().waitFor()
    await panel.getByRole('button', { name: 'Закрыть', exact: true }).first()[press]()
    await panel.waitFor({ state: 'hidden' })
    await page.getByRole('radio', { name: 'Карта', exact: true })[press]()
    await page.locator('.leaflet-atlas-pane canvas.map-canvas').waitFor({ timeout: 10000 })
    await page.getByRole('button', { name: 'Слои карты', exact: true })[press]()
    await page.getByRole('heading', { name: 'Слои карты', exact: true }).waitFor()
    await context.setOffline(false)
    await until(() => page.evaluate(async ([key, expected]) =>
      (await (await fetch('/api/v1/graph')).json()).persons.some(x => x.id === key && x.givenName === expected),
    [id, updated]))
    assert.deepEqual(errors, [])
    console.log(width, 'offline edit, map and server sync verified')
    await context.close()
  }
} finally {
  await browser.close()
  docker('rm', '-fv', name)
}
