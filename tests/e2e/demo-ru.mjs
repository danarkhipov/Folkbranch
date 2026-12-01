// The Russian demo choice is honored even when the visitor's browser prefers English. No paid service is used.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { startModelStub } from '../ui/model-stub.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const port = Number(process.env.E2E_PORT ?? 20870), routerPort = port + 1, appPort = port + 11
const base = `http://127.0.0.1:${routerPort}`
const secret = 'demo-ru-test-secret-0123456789'
const data = mkdtempSync(path.join(tmpdir(), 'folkbranch-demo-ru-'))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const stub = await startModelStub(port, { pause: 10, piece: 10 })
const router = spawn('node', ['demo/router.mjs'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: {
  ...process.env, PORT: String(routerPort), DEMO_ROUTER_SECRET: secret, DEMO_SLOTS: '1', DEMO_ROOT: data,
  DEMO_APP_DIR: root, DEMO_APP_CMD: 'node node_modules/next/dist/bin/next start -H 127.0.0.1',
  DEMO_BASE_PORT: String(appPort), DEMO_PUBLIC_URL: base, AGENT_PROVIDER: 'local',
  AGENT_BASE_URL: `${stub.url}/v1`, AGENT_MODEL: 'stub-small', AGENT_API_KEY: 'stub',
} })
let tail = ''
for (const stream of [router.stdout, router.stderr]) stream.on('data', (chunk) => { tail = (tail + chunk).slice(-4000) })
let browser
try {
  const until = Date.now() + 180_000
  let ready = false
  while (Date.now() < until && !ready) {
    const stats = await fetch(`${base}/stats`, { headers: { 'x-demo-secret': secret } }).then((r) => r.json()).catch(() => null)
    ready = stats?.free === 1
    if (!ready) await sleep(500)
  }
  if (!ready) throw new Error(`demo copy did not start\n${tail}`)
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ locale: 'en-GB', viewport: { width: 1280, height: 860 } })
  await context.addInitScript(() => localStorage.setItem('folkbranch-tour', '1'))
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${base}/?lang=ru`)
  await page.getByRole('button', { name: 'Начать демо' }).click()
  await page.locator('.pcard').first().waitFor({ timeout: 60_000 })
  await page.waitForFunction(() => document.documentElement.lang === 'ru', null, { timeout: 15_000 }).catch(() => { throw new Error('the interface language did not switch to Russian') })
  if (!(await page.getByRole('button', { name: 'Поиск людей', exact: true }).count())) throw new Error('the interface did not switch to Russian')
  const graph = await page.evaluate(async () => (await (await fetch('/api/v1/graph')).json()).persons)
  if (!graph.some((person) => /[А-Яа-яЁё]/.test(person.givenName))) throw new Error('the demo family is not Russian')
  await page.reload()
  await page.locator('.pcard').first().waitFor({ timeout: 60_000 })
  await page.waitForFunction(() => document.documentElement.lang === 'ru', null, { timeout: 15_000 })
  if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`)
  console.log('PASS Russian selection opens a Russian demo and survives reload in an English browser')
  await context.close()
} catch (error) {
  console.error('FAIL', error.message)
  process.exitCode = 1
} finally {
  await browser?.close()
  if (router.exitCode === null && router.signalCode === null) {
    await new Promise((resolve) => { router.once('exit', resolve); router.kill('SIGTERM'); setTimeout(resolve, 6000).unref() })
  }
  stub.stop()
  rmSync(data, { recursive: true, force: true })
}
