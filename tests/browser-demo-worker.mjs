// A real browser worker exercises the shared operation against an OPFS database.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const missing = []
const server = createServer(async (req, res) => {
  try {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
    const pathname = new URL(req.url, 'http://localhost').pathname
    if (pathname === '/') return res.end('<!doctype html><title>Worker test</title>')
    if (!/^\/browser-demo\/(worker\.js|migrations\.json|sqlite3\.wasm|sqlite3-opfs-async-proxy\.js|seed\/en\/(family\.sqlite3|media\.pack|manifest\.json))$/.test(pathname)) {
      if (pathname !== '/favicon.ico') missing.push(pathname)
      res.writeHead(404)
      return res.end()
    }
    res.setHeader('Content-Type', pathname.endsWith('.wasm') ? 'application/wasm' : pathname.endsWith('.sqlite3') ? 'application/octet-stream' : pathname.endsWith('.json') ? 'application/json' : 'text/javascript')
    res.end(await readFile(`public${pathname}`))
  } catch (error) {
    missing.push(`${req.url}: ${error}`)
    res.writeHead(500)
    res.end(String(error))
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(`http://127.0.0.1:${server.address().port}`)
  async function connect() {
    await page.evaluate(() => {
      window.worker = new Worker('/browser-demo/worker.js', { type: 'module' })
      window.callWorker = (command) => new Promise((resolve, reject) => {
        const id = Math.random()
        const handler = (event) => {
          if (event.data.id !== id) return
          window.worker.removeEventListener('message', handler)
          if (event.data.error) reject(new Error(event.data.error))
          else resolve(event.data.result)
        }
        window.worker.addEventListener('message', handler)
        window.worker.postMessage({ ...command, id })
      })
    })
    const opened = await page.evaluate(() => window.callWorker({ type: 'open', seed: 'en' }))
    assert.equal(opened.archiveLang, 'en')
  }
  await connect()
  const other = await page.context().newPage()
  await other.goto(`http://127.0.0.1:${server.address().port}`)
  const secondTab = await other.evaluate(() => new Promise((resolve, reject) => {
    const worker = new Worker('/browser-demo/worker.js', { type: 'module' })
    worker.onmessage = (event) => { worker.terminate(); resolve(event.data) }
    worker.onerror = (event) => reject(new Error(event.message))
    worker.postMessage({ id: 1, type: 'open', seed: 'en' })
  }))
  assert.match(secondTab.error, /another tab/)
  await other.close()
  const graph = await page.evaluate(() => window.callWorker({ type: 'graph' }))
  assert.ok(graph.persons.length > 10)
  const apiGraph = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))
  assert.equal(apiGraph.persons.length, graph.persons.length)
  const person = await page.evaluate(() => window.callWorker({ type: 'api', method: 'POST', path: 'persons', json: { person: { givenName: 'BrowserUnique', surname: 'Test' } } }))
  assert.ok(person.id)
  await page.evaluate((id) => window.callWorker({ type: 'api', method: 'PATCH', path: `persons/${id}`, json: { givenName: 'Updated', seen: { givenName: 'BrowserUnique' } } }), person.id)
  assert.ok((await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))).persons.some((entry) => entry.id === person.id && entry.givenName === 'Updated'))
  const deleted = await page.evaluate((id) => window.callWorker({ type: 'api', method: 'DELETE', path: `persons/${id}` }), person.id)
  assert.deepEqual(deleted, { ok: true })
  await assert.rejects(page.evaluate(() => window.callWorker({ type: 'api', method: 'POST', path: 'unknown' })), /not available/)
  await page.evaluate(() => window.callWorker({ type: 'api', method: 'PUT', path: 'chronicle/worker-edit/edit', json: { from: '1900', title: { en: 'Original' } } }))
  const editing = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'chronicle/worker-edit/edit' }))
  assert.equal(editing.entry.title.en, 'Original')
  await page.evaluate((seen) => window.callWorker({ type: 'api', method: 'PATCH', path: 'chronicle/worker-edit/edit', json: { seen, title: { en: 'Edited' } } }), editing.updatedAt)
  const edited = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'chronicle/worker-edit/edit' }))
  assert.equal(edited.entry.title.en, 'Edited')
  await page.evaluate((seen) => window.callWorker({ type: 'api', method: 'DELETE', path: 'chronicle/worker-edit/edit', json: { seen } }), edited.updatedAt)
  const avatar = graph.persons.find((person) => person.avatarMediaId)?.avatarMediaId
  assert.ok(avatar)
  const image = await page.evaluate(async (id) => Array.from(await window.callWorker({ type: 'media.read', filename: `${id}.thumb.webp` })), avatar)
  assert.equal(Buffer.from(image.slice(0, 4)).toString(), 'RIFF')
  const batch = await page.evaluate((id) => window.callWorker({ type: 'media.readMany', filenames: [`${id}.thumb.webp`, 'missing.webp'] }), avatar)
  assert.equal(batch.length, 1)
  assert.deepEqual(Array.from(batch[0].bytes), image)
  const saved = await page.evaluate(() => window.callWorker({ type: 'chronicle.put', key: 'worker-proof', value: { from: '1901', title: { en: 'Worker proof' } } }))
  assert.ok(saved.historyId)
  const history = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=20' }))
  assert.ok(history.some((entry) => entry.id === saved.historyId))
  await assert.rejects(page.evaluate(() => window.callWorker({ type: 'chronicle.put', key: 'worker-proof', value: { from: '1902', title: { en: 'Overwrite' } } })), /version is required/)
  assert.ok((await page.evaluate(() => window.callWorker({ type: 'chronicle.list' }))).entries.some((entry) => entry.key === 'worker-proof'))
  await page.reload()
  await connect()
  const savedImage = await page.evaluate(async (id) => Array.from(await window.callWorker({ type: 'media.read', filename: `${id}.thumb.webp` })), avatar)
  assert.deepEqual(savedImage, image)
  assert.ok((await page.evaluate(() => window.callWorker({ type: 'chronicle.list' }))).entries.some((entry) => entry.key === 'worker-proof'))
  await page.evaluate((id) => window.callWorker({ type: 'undo', historyId: id }), saved.historyId)
  assert.ok(!(await page.evaluate(() => window.callWorker({ type: 'chronicle.list' }))).entries.some((entry) => entry.key === 'worker-proof'))
  assert.deepEqual(missing, [], 'all browser worker resources must be served')
  console.log('PASS: browser worker persists a chronicle entry, its history and undo across reload')
} finally {
  await browser?.close()
  await new Promise((resolve) => server.close(resolve))
}
