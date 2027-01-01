// Synthetic local archive, no model requests or provider credentials.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright-core'
import { boot, cookiesOf, docker, IMAGE } from './lib.mjs'

const name = 'fg-space-' + randomUUID()
const browser = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
try {
  const { B, cookie } = await boot(name, 18465, IMAGE, {
    volume: false, people: 120, args: '-e AGENT_PROVIDER=local -e AGENT_BASE_URL=http://127.0.0.1:18466/v1 -e AGENT_MODEL=stub',
  })
  const headers = { origin: B, cookie, 'content-type': 'application/json' }
  for (const [path, method, body] of [['settings', 'PATCH', { assistantEnabled: '1' }], ['me/assistant-shown', 'PUT', { on: true }]]) {
    assert((await fetch(B + '/api/v1/' + path, { method, headers, body: JSON.stringify(body) })).ok)
  }
  for (const [width, height] of [[390, 844], [320, 568], [844, 390], [820, 1180], [1180, 820]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true })
    await ctx.addCookies(cookiesOf(cookie))
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.setDefaultTimeout(9000)
    const shot = key => page.screenshot({ path: '.local/mobile-' + width + '-' + key + '.png' })
    await page.goto(B + '/')
    await page.locator('.pcard').first().waitFor()
    await page.locator('.fb-loader-screen').waitFor({ state: 'hidden' })
    await page.waitForTimeout(350)
    await shot('tree')
    const compact = width <= 640 || height <= 500
    if (compact) {
      assert.equal(await page.locator('.bottom-row').count(), 0)
      const more = page.locator('.more-trigger')
      await more.tap()
      await page.locator('.mobile-actions').waitFor()
      await page.waitForTimeout(300)
      await shot('more')
      // History opens as a panel of its own; the last row of the menu is "About Folkbranch", which is a small card.
      await page.locator('.mobile-actions button[aria-controls="side-history"]').tap()
      await page.locator('#side-history').waitFor()
      await page.locator('#side-history [data-kit=close-button]').first().tap()
      await page.locator('#side-history').waitFor({ state: 'hidden' })
    }
    await page.locator('.assistant-entry').tap()
    const chat = page.locator('aside.assistant')
    await chat.waitFor()
    await page.waitForTimeout(450)
    await shot('chat')
    const rect = await chat.boundingBox()
    assert(await chat.locator('textarea,[contenteditable=true]').count())
    console.log(width, rect)
    if (compact) assert.deepEqual(rect, { x: 0, y: 0, width, height })
    const close = chat.locator('header [data-kit=close-button]').first()
    const size = await close.boundingBox()
    assert(size.width >= 44 && size.height >= 44)
    await close.tap()
    await chat.waitFor({ state: 'hidden' })
    // On the bar where there is room, else a row of the More menu.
    const settings = page.locator('nav button[aria-label^="Настройки"]').first()
    if (await settings.isVisible()) await settings.tap()
    else { await page.locator('.more-trigger').tap(); await page.locator('.mobile-actions button[aria-label^="Настройки"]').tap() }
    const sections = page.locator('[role=dialog] nav .settings-item')
    await sections.first().waitFor()
    const count = await sections.count()
    assert(count >= 10)
    for (let i = 0; i < count; i++) {
      await sections.nth(i).tap()
      await page.waitForTimeout(200)
      const content = page.locator('[data-settings-scroll]').first()
      await content.waitFor()
      assert(await content.evaluate(el => el.scrollWidth <= el.clientWidth + 1), width + ' settings ' + i)
      await shot('tab-' + i)
      const back = page.locator('[data-settings-back]')
      if (await back.isVisible()) await back.tap()
    }
    assert.deepEqual(errors, [])
    console.log(width, count, 'settings sections OK')
    await ctx.close()
  }
} finally {
  await browser.close()
  docker('rm', '-fv', name)
}
