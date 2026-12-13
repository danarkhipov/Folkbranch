import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'

await mkdir('.local', { recursive: true })
const temp = await mkdtemp(path.resolve('.local', 'folkbranch-chat-transport-'))
const bundle = path.join(temp, 'chat-transport.js')
await build({ entryPoints: ['tests/browser-demo-chat-transport.browser.ts'], outfile: bundle, bundle: true, platform: 'browser', format: 'iife', globalName: 'PreviewTransportTest', target: 'es2022', minify: true })

const root = path.resolve('public/browser-demo')
const requests = []
const server = createServer(async (req, res) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
  const pathname = new URL(req.url, 'http://localhost').pathname
  if (pathname === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.end('<!doctype html><title>Chat transport worker test</title><script src="/test/chat-transport.js"></script>')
  }
  if (pathname === '/test/chat-transport.js') {
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
    return res.end(await readFile(bundle))
  }
  if (pathname.startsWith('/browser-demo/')) {
    const file = path.resolve(root, pathname.slice('/browser-demo/'.length))
    if (!file.startsWith(`${root}${path.sep}`)) { res.writeHead(400); return res.end() }
    try {
      const data = await readFile(file)
      const type = file.endsWith('.wasm') ? 'application/wasm' : file.endsWith('.json') ? 'application/json' : file.endsWith('.sqlite3') || file.endsWith('.pack') ? 'application/octet-stream' : 'text/javascript; charset=utf-8'
      res.setHeader('Content-Type', type)
      res.setHeader('Cache-Control', 'no-store')
      return res.end(data)
    } catch {
      res.writeHead(404)
      return res.end()
    }
  }
  res.writeHead(404)
  res.end()
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const address = server.address()
const origin = `http://127.0.0.1:${address.port}`
let browser
try {
  browser = await chromium.launchPersistentContext(path.join(temp, 'profile'), { headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
  const page = await browser.newPage()
  const pageErrors = []
  page.on('request', (request) => requests.push(request.url()))
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.goto(origin)
  const result = await page.evaluate(() => window.runBrowserDemoChatTransportFlow())
  assert.equal(result.graphBeforeCount, result.graphAfterProposalCount, 'proposing a person must not change the tree')
  assert.equal(result.historyBeforeCount, result.historyAfterProposalCount, 'proposing a person must not add history')
  assert.equal(result.historyAfterConfirmCount, result.historyBeforeCount + 1, 'explicit approval must create one history row')
  assert.equal(result.historyAfterReplayCount, result.historyAfterConfirmCount, 'replay after worker restart must not duplicate history')
  assert.equal(pageErrors.length, 0, `browser page errors: ${pageErrors.join('; ')}`)
  const unexpected = requests.filter((url) => {
    const parsed = new URL(url)
    return parsed.origin !== origin || parsed.pathname.startsWith('/api/')
  })
  assert.deepEqual(unexpected, [], 'chat transport must not contact APIs or external origins')
  process.stdout.write(`PASS: SDK chat transport used real browser worker; person ${result.personId} confirmed once and replayed after worker restart\n`)
} finally {
  await browser?.close()
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  await rm(temp, { recursive: true, force: true })
}
