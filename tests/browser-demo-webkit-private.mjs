// WebKit's isolated context may refuse OPFS. Verify the error is actionable on this test host.
import assert from 'node:assert/strict'
import { webkit } from 'playwright-core'
import { createStaticPreviewServer } from './static-preview-server.mjs'

const host = createStaticPreviewServer('public', { allowPath: (pathname) => pathname.startsWith('/browser-demo/') || pathname.startsWith('/atlas/') })
let browser
try {
  const origin = await host.listen()
  browser = await webkit.launch({ headless: true })
  const context = await browser.newContext({ locale: 'en-US' })
  const page = await context.newPage()
  await page.goto(`${origin}/browser-demo/`)
  await page.getByText('The browser could not open local storage. Try a regular window or another browser.').waitFor({ timeout: 30000 })
  assert.deepEqual(host.unexpected, [])
  console.log('PASS: unavailable WebKit storage shows an actionable message')
} finally {
  await browser?.close()
  await host.close()
}
