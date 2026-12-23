// A browser that cannot run the demo must be told so, never left on a loader that turns for ever.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createStaticPreviewServer } from './static-preview-server.mjs'
const host = createStaticPreviewServer('.local/browser-demo-website')
const origin = process.argv[2] || await host.listen()
const browser = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
async function visit(lang, setup) {
  const context = await browser.newContext()
  await context.route(/cloudflareinsights|posthog/, (route) => route.abort())
  await setup(context)
  const page = await context.newPage()
  await page.goto(`${origin}/browser-demo/?lang=${lang}`)
  const note = page.locator('#demo-unsupported')
  await note.waitFor({ timeout: 10000 })
  const text = await note.innerText()
  assert.equal(await page.locator('#demo-message .fb-loader').count(), 0, 'the loader is gone')
  await context.close()
  return text
}
try {
  assert.match(await visit('en', (c) => c.addInitScript(() => { window.Worker = undefined })), /too old/)
  assert.match(await visit('ru', (c) => c.addInitScript(() => { window.WebAssembly = undefined })), /слишком старый/)
  // A script an old engine cannot parse
  assert.match(await visit('es', (c) => c.route(/entry\.js/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: 'export const x = ;;; ((' }))), /demasiado antiguo/)
  console.log('PASS: a browser that cannot run the demo says so in the page language')
} finally { await browser.close(); if (!process.argv[2]) await host.close() }
