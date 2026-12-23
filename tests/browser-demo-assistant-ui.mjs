import assert from 'node:assert/strict'
import { cp, mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import Database from 'better-sqlite3'
import { createStaticPreviewServer } from './static-preview-server.mjs'
import { handleDemoAiRequest } from '../demo/ai-http.ts'
import { DEMO_AI_LEDGER_APPLICATION_ID, DEMO_AI_LEDGER_SCHEMA_SQL, DEMO_AI_LEDGER_SCHEMA_VERSION } from '../demo/ai-gateway.ts'

await mkdir('.local', { recursive: true })
const temp = await mkdtemp(path.resolve('.local', 'folkbranch-assistant-ui-'))
const demo = path.join(temp, 'browser-demo')
const ledger = path.join(temp, 'budget.sqlite')
const database = new Database(ledger)
database.pragma(`application_id = ${DEMO_AI_LEDGER_APPLICATION_ID}`)
database.pragma(`user_version = ${DEMO_AI_LEDGER_SCHEMA_VERSION}`)
database.exec(DEMO_AI_LEDGER_SCHEMA_SQL)
database.prepare("INSERT INTO demo_ai_budget (id, remaining) VALUES ('public-demo', 2)").run()
database.close()
await mkdir(demo)
const proxies = (await readdir('public/browser-demo')).filter(name => /^sqlite3-opfs-async-proxy\.[a-f0-9]{12}\.js$/.test(name))
assert(proxies.length > 0, 'missing versioned SQLite worker')
for (const name of ['worker.js', 'migrations.json', 'sqlite3.wasm', ...proxies, 'seed']) {
  await cp(path.join('public/browser-demo', name), path.join(demo, name), { recursive: true })
}
await cp('public/atlas', path.join(temp, 'atlas'), { recursive: true })
await cp('public/browser-demo/global.css', path.join(demo, 'global.css'))
for (const file of await readdir('public/browser-demo')) {
  if (file.endsWith('.woff2')) await cp(path.join('public/browser-demo', file), path.join(demo, file))
}
const root = process.cwd()
await build({
  entryPoints: ['tests/browser-demo-assistant-entry.tsx'], bundle: true, splitting: true, format: 'esm', platform: 'browser', outdir: demo,
  alias: { 'next/dynamic': path.join(root, 'lib/browser-demo/next-dynamic.tsx'), 'next/navigation': path.join(root, 'lib/browser-demo/next-navigation.ts') },
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_FOLKBRANCH_BUILD': '"demo"', 'process.env.NEXT_PUBLIC_FOLKBRANCH_ABOUT': '"{}"' }, loader: { '.woff2': 'file', '.woff': 'file', '.png': 'file', '.svg': 'file' },
})
await writeFile(path.join(demo, 'index.html'), '<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="./browser-demo-assistant-entry.css"><link rel="stylesheet" href="./global.css"></head><body><div id="app"></div><script type="module" src="./browser-demo-assistant-entry.js"></script></body></html>')
const fixture = createStaticPreviewServer(temp)
let browser
try {
  const origin = await fixture.listen()
  browser = await chromium.launchPersistentContext(path.join(temp, 'profile'), { locale: 'en-US', headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
  const context = browser
  const page = await context.newPage()
  const unexpected = []
  const received = []
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin && url.pathname === '/api/preview-ai/turn') {
      const body = route.request().postData() ?? ''
      received.push(JSON.parse(body))
      const request = new Request(url.href, { method: 'POST', headers: { 'content-type': 'application/json' }, body })
      const response = await handleDemoAiRequest(request, { enabled: true, budgetDbPath: ledger, verifyVisitorGrant: (grant) => grant === 'test-grant', model: { complete: async () => ({ type: 'create_person', firstName: 'Previewtest', lastName: 'Person' }) } })
      return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() })
    }
    if (url.origin !== origin || url.pathname.startsWith('/api/')) { unexpected.push(url.href); return route.abort() }
    return route.continue()
  })
  page.on('pageerror', (error) => unexpected.push(error.message))
  await page.goto(`${origin}/browser-demo/`)
  await page.locator('.pcard').first().waitFor({ timeout: 20000 })
  await page.getByRole('button', { name: 'AI assistant' }).click()
  const input = page.getByRole('textbox', { name: 'Message to the assistant' })
  await input.fill('Create a person')
  await input.press('Enter')
  const consent = page.getByRole('alertdialog').filter({ hasText: 'Send this message to a cloud AI service?' })
  await consent.getByRole('button', { name: 'Cancel' }).click()
  assert.equal(await page.locator('html').getAttribute('data-test-ai-calls'), null)
  assert.equal(received.length, 0, 'declining consent must not call the gateway')
  await input.fill('Create a person')
  await input.press('Enter')
  await consent.getByRole('button', { name: 'Send', exact: true }).click()
  const approval = page.getByText('Add a person:', { exact: false })
  await approval.waitFor()
  assert.match(await approval.innerText(), /Previewtest\s+Person/)
  assert.equal(await page.locator('.pcard', { hasText: 'Previewtest' }).count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Allow and stop asking' }).count(), 0)
  await page.getByRole('button', { name: 'Allow once' }).click()
  await page.locator('.pcard', { hasText: 'Previewtest' }).first().waitFor()
  assert.equal(await page.locator('html').getAttribute('data-test-ai-calls'), '1')
  await input.fill('Another person')
  await input.press('Enter')
  await consent.getByRole('button', { name: 'Send', exact: true }).click()
  await page.getByRole('button', { name: 'Decline', exact: true }).click()
  await page.getByText('You declined', { exact: false }).first().waitFor()
  assert.equal(await page.locator('html').getAttribute('data-test-ai-calls'), '2')
  assert.deepEqual(received.map(({ text, consent, visitorGrant }) => ({ text, consent, visitorGrant })), [
    { text: 'Create a person', consent: true, visitorGrant: 'test-grant' },
    { text: 'Another person', consent: true, visitorGrant: 'test-grant' },
  ])
  const remaining = new Database(ledger, { readonly: true })
  try { assert.equal(remaining.prepare("SELECT remaining FROM demo_ai_budget WHERE id = 'public-demo'").pluck().get(), 0) } finally { remaining.close() }
  assert.equal(await page.locator('.pcard', { hasText: 'Previewtest' }).count(), 1)
  await page.reload()
  await page.locator('.pcard', { hasText: 'Previewtest' }).first().waitFor({ timeout: 20000 })
  assert.equal(await page.locator('.pcard', { hasText: 'Previewtest' }).count(), 1)
  assert.deepEqual(unexpected, [])
  assert.deepEqual(fixture.unexpected, [])
  console.log('PASS: preview assistant requests consent and applies one confirmed local proposal')
} finally {
  await browser?.close()
  await fixture.close()
  await rm(temp, { recursive: true, force: true })
}
