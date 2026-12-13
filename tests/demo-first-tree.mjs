// Usage after pnpm build: node tests/demo-first-tree.mjs [checkout] [port] [language]
// One cold browser, one ready server slot, including the demo entrance page.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'

const root = resolve(process.argv[2] || '.')
const port = Number(process.argv[3] || 43861)
const lang = process.argv[4] || 'ru'
const url = 'http://127.0.0.1:' + port
const build = JSON.parse(readFileSync(resolve(root, '.next/required-server-files.json'), 'utf8')).config.env.NEXT_PUBLIC_FOLKBRANCH_BUILD
const secret = randomBytes(32).toString('hex')
mkdirSync('.local', { recursive: true })
const data = mkdtempSync(resolve('.local/demo-perf-'))
const server = spawn(process.execPath, ['demo/router.mjs'], {
  cwd: root, stdio: 'ignore',
  env: {
    ...process.env, FOLKBRANCH_BUILD_ID: build, PORT: String(port), DEMO_SLOTS: '1',
    DEMO_ROOT: data, DEMO_LANG: lang, DEMO_BASE_PORT: String(port + 1),
    DEMO_PUBLIC_URL: url, DEMO_ROUTER_SECRET: secret, DEMO_APP_DIR: root,
    DEMO_APP_CMD: 'node node_modules/next/dist/bin/next start -H 127.0.0.1',
  },
})
let browser
try {
  for (let i = 0; ; i++) {
    if (i > 160 || server.exitCode !== null) throw Error('Demo slot not ready')
    const stats = await fetch(url + '/stats', { headers: { 'x-demo-secret': secret } }).then(r => r.json()).catch(() => null)
    if (stats?.free === 1) break
    await delay(250)
  }
  browser = await chromium.launch({ headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
  const page = await browser.newPage({ locale: 'en-GB', viewport: { width: 1280, height: 860 } })
  // Regression mode makes the live handshake arrive after the initial response.
  if (process.env.FG_DELAY_HELLO === '1') {
    await page.route('**/api/events', async route => {
      await delay(800)
      await route.continue()
    })
  }
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  const paths = new Map()
  let wire = 0, scripts = 0, graph = 0
  cdp.on('Network.responseReceived', ({ requestId, response, type }) => {
    if (response.url.startsWith(url + '/')) paths.set(requestId, { path: new URL(response.url).pathname, type })
  })
  cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    const response = paths.get(requestId)
    if (!response) return
    wire += encodedDataLength
    if (response.type === 'Script') scripts += encodedDataLength
    if (response.path === '/api/v1/graph') graph++
  })
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 45, downloadThroughput: 1500000, uploadThroughput: 500000,
  })
  await page.addInitScript(() => localStorage.setItem('folkbranch-tour', '1'))
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(url + '/?lang=' + encodeURIComponent(lang))
  const start = performance.now()
  await page.locator('button[type=submit]').click()
  await page.locator('.pcard').first().waitFor({ timeout: 30000 })
  const elapsed = Math.round(performance.now() - start)
  await delay(3200)
  const requests = await page.evaluate(() => performance.getEntriesByType('resource').filter(r => new URL(r.name).origin === location.origin).length)
  console.log(JSON.stringify({ build, elapsed, wire, scripts, requests, graph }))
  assert.deepEqual(errors, [])
  assert.equal(graph, 1, 'the tree should load exactly once')
} finally {
  await browser?.close()
  if (server.exitCode === null && server.signalCode === null) {
    const exit = new Promise(done => server.once('exit', done))
    server.kill('SIGTERM')
    await exit
  }
  rmSync(data, { recursive: true, force: true })
}
