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
  for (const [width, height] of [[390, 844], [820, 1180], [1180, 820]]) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await context.addCookies(cookiesOf(cookie))
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(B + '/')
    await page.locator('.pcard').first().waitFor()
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
    if (width === 820) {
      await page.locator('nav button[aria-label^="Настройки"]').first().tap()
      await page.locator('[role=dialog] nav .settings-item[title="Мой аккаунт"]').tap()
      await page.getByRole('button', { name: 'Скачать', exact: true }).first().tap()
      await page.getByRole('button', { name: 'Готово', exact: true }).waitFor()
      await page.keyboard.press('Escape')
      await page.locator('[role=dialog]').first().waitFor({ state: 'hidden' })
    }
    // The other two viewports must prepare automatically without opening Settings.
    await until(() => page.evaluate(async () => !!(await caches.match('/atlas/names-ru.json'))))
    const paths = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async key =>
      (await (await caches.open(key)).keys()).map(request => new URL(request.url).pathname)))).flat())
    assert(!paths.some(path => path.startsWith('/api/')))
    await context.setOffline(true)
    const id = await page.locator('.pcard').evaluateAll(cards => cards.find(el => {
      const r = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    })?.dataset.person)
    assert(id)
    await page.locator(`[data-person="${id}"] .card-main`).first().tap()
    const panel = page.locator('aside.panel')
    const field = panel.getByLabel('Имя', { exact: true }).first()
    const updated = 'Тест' + width
    await field.fill(updated, { timeout: 10000 })
    await field.press('Enter')
    await page.locator('.pcard', { hasText: updated }).first().waitFor()
    await panel.getByRole('button', { name: 'Закрыть', exact: true }).first().tap()
    await panel.waitFor({ state: 'hidden' })
    await page.locator('.view-tools [role=radio]').last().tap()
    await page.locator('.leaflet-atlas-pane canvas').first().waitFor({ timeout: 10000 })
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
