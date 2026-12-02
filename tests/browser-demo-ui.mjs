// Exercise the built static UI, including its network boundary and local data.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createStaticPreviewServer } from './static-preview-server.mjs'

const host = createStaticPreviewServer(process.env.BROWSER_DEMO_STATIC_ROOT ?? 'public', { allowPath: (pathname) => pathname.startsWith('/browser-demo/') || pathname.startsWith('/atlas/') })
const { unexpected } = host
const origin = await host.listen()
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ locale: 'en-US' })
  const page = await context.newPage()
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin) return route.continue()
    unexpected.push(`external request: ${url.origin}${url.pathname}`)
    return route.abort()
  })
  page.on('pageerror', (error) => unexpected.push(`page error: ${error.message}`))
  await page.goto(`${origin}/browser-demo/`)
  await page.locator('.pcard').first().waitFor({ timeout: 20000 })
  // The chart is transformed and some cards are outside its viewport or under
  // the toolbar; choose one a person can actually click.
  const visible = await page.waitForFunction(() => Array.from(document.querySelectorAll('.pcard')).find((card) => {
    const box = card.getBoundingClientRect()
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    return x > 0 && y > 0 && x < innerWidth && y < innerHeight && card.contains(document.elementFromPoint(x, y))
  })?.getAttribute('data-person'))
  const visibleId = await visible.jsonValue()
  assert.ok(visibleId, 'an accessible card must be visible in the chart')
  await page.locator(`[data-person="${visibleId}"]`).click()
  const name = page.getByLabel('Given name').first()
  await name.waitFor()
  await name.fill('Localbrowserproof')
  await name.press('Enter')
  await page.locator('.pcard', { hasText: 'Localbrowserproof' }).first().waitFor()
  await page.reload()
  await page.locator('.pcard', { hasText: 'Localbrowserproof' }).first().waitFor({ timeout: 20000 })
  await page.getByRole('button', { name: 'AI assistant' }).click()
  await page.getByText('The AI assistant is not available in this browser preview.').waitFor()
  assert.deepEqual(unexpected, [], 'the static preview must not call the server API or miss assets')
  console.log('PASS: static demo edits and reloads a person without server API requests')
} finally {
  await browser?.close()
  await host.close()
}
