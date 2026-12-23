// A visitor who asked the browser to save data must not get the background download of the demo's other windows (about 9 MB).
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createStaticPreviewServer } from './static-preview-server.mjs'
const host = createStaticPreviewServer('.local/browser-demo-website')
const origin = process.argv[2] || await host.listen()
const browser = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
async function cached(saveData) {
  const context = await browser.newContext()
  if (saveData) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'connection', { get: () => ({ saveData: true, effectiveType: '3g', addEventListener() {}, removeEventListener() {} }) }))
  const page = await context.newPage()
  await page.goto(`${origin}/browser-demo/?lang=en`)
  await page.locator('.pcard').first().waitFor({ timeout: 30000 })
  // The copy starts after a quiet second; give a normal visit time to begin and to fill its cache.
  await page.waitForTimeout(saveData ? 8000 : 4000)
  const entries = await page.evaluate(async () => { let n = 0; for (const k of await caches.keys()) n += (await (await caches.open(k)).keys()).length; return n })
  await context.close()
  return entries
}
try {
  assert((await cached(false)) > 0, 'control: a normal visit fetches the other windows ahead')
  assert.equal(await cached(true), 0, 'Data Saver: nothing is fetched ahead')
  console.log('PASS: Data Saver visitors do not download the background copy')
} finally { await browser.close(); if (!process.argv[2]) await host.close() }
