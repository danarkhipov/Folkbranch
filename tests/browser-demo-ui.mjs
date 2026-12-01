// Exercise the built static UI, including its network boundary and local data.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const unexpected = []
const types = { js: 'text/javascript', css: 'text/css', html: 'text/html', json: 'application/json', wasm: 'application/wasm', woff2: 'font/woff2', woff: 'font/woff', png: 'image/png' }
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname
  if (pathname === '/favicon.ico') { res.writeHead(204); return res.end() }
  if (!pathname.startsWith('/browser-demo/') && !pathname.startsWith('/atlas/')) {
    unexpected.push(pathname)
    res.writeHead(404)
    return res.end()
  }
  const file = pathname === '/browser-demo/' ? '/browser-demo/index.html' : pathname
  try {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
    res.setHeader('Content-Type', types[file.split('.').pop()] ?? 'application/octet-stream')
    res.end(await readFile(`public${file}`))
  } catch {
    unexpected.push(`missing ${file}`)
    res.writeHead(404)
    res.end()
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ locale: 'en-US' })
  const page = await context.newPage()
  const origin = `http://127.0.0.1:${server.address().port}`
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
  assert.deepEqual(unexpected, [], 'the static preview must not call the server API or miss assets')
  console.log('PASS: static demo edits and reloads a person without server API requests')
} finally {
  await browser?.close()
  await new Promise((resolve) => server.close(resolve))
}
