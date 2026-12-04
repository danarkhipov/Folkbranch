// Exercise the built static UI, including its network boundary and local data.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { chromium, firefox, webkit } from 'playwright-core'
import { createStaticPreviewServer } from './static-preview-server.mjs'

const host = createStaticPreviewServer(process.env.BROWSER_DEMO_STATIC_ROOT ?? 'public', { allowPath: (pathname) => pathname.startsWith('/browser-demo/') || pathname.startsWith('/atlas/') })
const { unexpected } = host
const origin = await host.listen()
let browser
let context
let profile
try {
  const engine = process.env.BROWSER_DEMO_TEST_BROWSER ?? 'chrome'
  if (!['chrome', 'firefox', 'webkit'].includes(engine)) throw new Error(`Unsupported browser: ${engine}`)
  if (process.env.BROWSER_DEMO_PERSISTENT === '1') {
    profile = await mkdtemp(path.join(tmpdir(), 'folkbranch-browser-profile-'))
    const type = engine === 'chrome' ? chromium : engine === 'firefox' ? firefox : webkit
    context = await type.launchPersistentContext(profile, { locale: 'en-US', headless: true, ...(engine === 'chrome' ? { channel: 'chrome' } : {}) })
  } else {
    browser = engine === 'chrome' ? await chromium.launch({ channel: 'chrome', headless: true })
      : await (engine === 'firefox' ? firefox : webkit).launch({ headless: true })
    context = await browser.newContext({ locale: 'en-US' })
  }
  const page = await context.newPage()
  const diagnostic = []
  page.on('console', (message) => { if (message.type() === 'error' || message.type() === 'warning') diagnostic.push(message.text()) })
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin) return route.continue()
    unexpected.push(`external request: ${url.origin}${url.pathname}`)
    return route.abort()
  })
  page.on('pageerror', (error) => unexpected.push(`page error: ${error.message}`))
  await page.goto(`${origin}/browser-demo/`)
  try { await page.locator('.pcard').first().waitFor({ timeout: 20000 }) }
  catch (error) {
    const startup = await page.locator('#app').innerText().catch(() => '')
    throw new Error(`${engine} preview did not start: ${startup || '(no startup message)'}; browser diagnostics: ${diagnostic.join(' | ') || '(none)'}`, { cause: error })
  }
  assert.equal(await page.locator('nav').first().getByText('Whitlock', { exact: true }).count(), 1, 'the preview must display the fictional family name')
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
  await page.getByRole('button', { name: 'Review', exact: true }).click()
  await page.getByText('No sources', { exact: false }).first().waitFor({ timeout: 20000 })
  await page.getByRole('button', { name: 'Review', exact: true }).click()
  await page.getByRole('radio', { name: 'Map', exact: true }).click()
  await page.locator('.family-map .leaflet-pane canvas').first().waitFor({ state: 'attached', timeout: 20000 })
  await page.waitForFunction(() => document.querySelectorAll('.family-map .leaflet-pane canvas').length >= 3, null, { timeout: 20000 })
  await page.locator('.map-face-in img').first().waitFor({ state: 'attached', timeout: 20000 })
  const portraitSize = await page.locator('.map-face-in img').first().evaluate((image) => {
    const { width, height } = image.getBoundingClientRect()
    return { width, height }
  })
  assert.deepEqual(portraitSize, { width: 24, height: 24 }, 'map portraits must remain round when Leaflet CSS is loaded')
  assert.ok(await page.evaluate(() => [...performance.getEntriesByType('resource')].some((entry) => entry.name.includes('/atlas/labels.json'))), 'map must load its local atlas')
  await page.getByRole('button', { name: 'AI assistant' }).click()
  await page.getByText('The AI assistant is not available in this browser preview.').waitFor()
  assert.deepEqual(unexpected, [], 'the static preview must not call the server API or miss assets')
  console.log(`PASS: ${engine} static demo edits and reloads a person without server API requests`)
} finally {
  if (profile) await context?.close()
  await browser?.close()
  await host.close()
  if (profile) await rm(profile, { recursive: true, force: true })
}
