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
  const photographedPerson = graph.persons.find((person) => person.givenName === 'Nicholas' && person.surname === 'Whitlock')
  assert.ok(photographedPerson, 'the English seed must include the known photographed person')
  const photos = await page.evaluate((id) => window.callWorker({ type: 'api', method: 'GET', path: `persons/${id}/media` }), photographedPerson.id)
  assert.ok(photos.some((photo) => photo.kind === 'image' && photo.tags.some((tag) => tag.personId === photographedPerson.id)), 'the shared media read must return the seed photo with its person tag')
  const photo = photos.find((entry) => entry.kind === 'image')
  const photoDetails = await page.evaluate((id) => window.callWorker({ type: 'api', method: 'GET', path: `media/${id}` }), photo.id)
  assert.deepEqual(photoDetails, photo, 'the shared metadata read must preserve the person-photo response shape')
  const photoBytes = await page.evaluate(async (id) => Array.from(await window.callWorker({ type: 'media.read', filename: `${id}.thumb.webp` })), photo.id)
  assert.equal(Buffer.from(photoBytes.slice(0, 4)).toString(), 'RIFF')
  assert.equal(Buffer.from(photoBytes.slice(8, 12)).toString(), 'WEBP', 'the photo thumbnail must come from the local OPFS media pack')
  const person = await page.evaluate(() => window.callWorker({ type: 'api', method: 'POST', path: 'persons', json: { person: { givenName: 'BrowserUnique', surname: 'Test' } } }))
  assert.ok(person.id)
  await page.evaluate((id) => window.callWorker({ type: 'api', method: 'PATCH', path: `persons/${id}`, json: { givenName: 'Updated', seen: { givenName: 'BrowserUnique' } } }), person.id)
  assert.ok((await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))).persons.some((entry) => entry.id === person.id && entry.givenName === 'Updated'))

  const relationParent = await page.evaluate(() => window.callWorker({ type: 'api', method: 'POST', path: 'persons', json: { person: { givenName: 'BrowserRelationParent', surname: 'WorkerTest' } } }))
  const relationChild = await page.evaluate(() => window.callWorker({ type: 'api', method: 'POST', path: 'persons', json: { person: { givenName: 'BrowserRelationChild', surname: 'WorkerTest' } } }))
  assert.ok(relationParent.id && relationChild.id, 'both relation endpoints must be created')
  const beforeInvalidGraph = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))
  const beforeInvalidHistory = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))
  await assert.rejects(page.evaluate(({ parentId, childId }) => window.callWorker({ type: 'api', method: 'POST', path: 'relations', json: { type: 'daughter', to: parentId, other: childId, otherParentId: childId } }), { parentId: relationParent.id, childId: relationChild.id }), /cannot be their own ancestor/)
  const afterInvalidGraph = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))
  const afterInvalidHistory = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))
  assert.deepEqual(afterInvalidGraph.parentChild.map((link) => link.id).sort(), beforeInvalidGraph.parentChild.map((link) => link.id).sort(), 'a failed link must roll back its initially inserted parent link')
  assert.deepEqual(afterInvalidGraph.unions.map((link) => link.id).sort(), beforeInvalidGraph.unions.map((link) => link.id).sort(), 'a failed link must not leave a union')
  assert.deepEqual(afterInvalidHistory.map((entry) => entry.id).sort(), beforeInvalidHistory.map((entry) => entry.id).sort(), 'a failed link must not add history')

  const historyBeforeRelation = new Set(afterInvalidHistory.map((entry) => entry.id))
  await page.evaluate(({ parentId, childId }) => window.callWorker({ type: 'api', method: 'POST', path: 'relations', json: { type: 'daughter', to: parentId, other: childId } }), { parentId: relationParent.id, childId: relationChild.id })
  const linkedGraph = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))
  const relation = linkedGraph.parentChild.find((link) => link.parentId === relationParent.id && link.childId === relationChild.id)
  assert.ok(relation, 'the browser API must link the two people in the graph')
  const linkedHistory = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))
  const relationHistory = linkedHistory.filter((entry) => !historyBeforeRelation.has(entry.id) && entry.personIds.includes(relationParent.id) && entry.personIds.includes(relationChild.id))
  assert.equal(relationHistory.length, 1, 'the relation write must create one undoable history entry')
  await page.evaluate((id) => window.callWorker({ type: 'api', method: 'POST', path: `history/${id}/undo` }), relationHistory[0].id)
  const undoneGraph = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))
  assert.ok(!undoneGraph.parentChild.some((link) => link.id === relation.id), 'undo must remove the relation from the graph')

  const setParentA = await page.evaluate(() => window.callWorker({ type: 'api', method: 'POST', path: 'persons', json: { person: { givenName: 'BrowserSetParentA', surname: 'WorkerTest' } } }))
  const setParentB = await page.evaluate(() => window.callWorker({ type: 'api', method: 'POST', path: 'persons', json: { person: { givenName: 'BrowserSetParentB', surname: 'WorkerTest' } } }))
  const setParentsChild = await page.evaluate(() => window.callWorker({ type: 'api', method: 'POST', path: 'persons', json: { person: { givenName: 'BrowserSetParentsChild', surname: 'WorkerTest' } } }))
  await page.evaluate(({ parentId, childId }) => window.callWorker({ type: 'api', method: 'POST', path: 'relations', json: { type: 'daughter', to: parentId, other: childId } }), { parentId: setParentA.id, childId: setParentsChild.id })
  const beforeSetParentsHistory = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))
  const beforeSetParentsIds = new Set(beforeSetParentsHistory.map((entry) => entry.id))
  await page.evaluate(({ childId, parentIds }) => window.callWorker({ type: 'api', method: 'POST', path: 'relations/set-parents', json: { childId, parentIds } }), { childId: setParentsChild.id, parentIds: [setParentB.id] })
  const replacedGraph = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))
  const replacedParents = replacedGraph.parentChild.filter((link) => link.childId === setParentsChild.id).map((link) => link.parentId)
  assert.deepEqual(replacedParents, [setParentB.id], 'set-parents must remove the old parent and add the requested parent atomically')
  const afterSetParentsHistory = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))
  const setParentsHistory = afterSetParentsHistory.filter((entry) => !beforeSetParentsIds.has(entry.id))
  assert.equal(setParentsHistory.length, 1, 'replacing a parent must create one undoable history entry')
  assert.ok([setParentA.id, setParentB.id, setParentsChild.id].every((id) => setParentsHistory[0].personIds.includes(id)), 'replacement history must cover the child and both old and new parents')
  await page.evaluate((id) => window.callWorker({ type: 'api', method: 'POST', path: `history/${id}/undo` }), setParentsHistory[0].id)
  const restoredGraph = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))
  assert.deepEqual(restoredGraph.parentChild.filter((link) => link.childId === setParentsChild.id).map((link) => link.parentId), [setParentA.id], 'undo must restore the previous parent set')

  const beforeInvalidSetGraph = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))
  const beforeInvalidSetHistory = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))
  await assert.rejects(page.evaluate(({ childId, parentIds }) => window.callWorker({ type: 'api', method: 'POST', path: 'relations/set-parents', json: { childId, parentIds } }), { childId: setParentsChild.id, parentIds: [setParentB.id, setParentsChild.id] }), /same person/)
  const afterInvalidSetGraph = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))
  const afterInvalidSetHistory = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))
  assert.deepEqual(afterInvalidSetGraph.parentChild.map((link) => link.id).sort(), beforeInvalidSetGraph.parentChild.map((link) => link.id).sort(), 'invalid set-parents must leave all parent links unchanged')
  assert.deepEqual(afterInvalidSetHistory.map((entry) => entry.id).sort(), beforeInvalidSetHistory.map((entry) => entry.id).sort(), 'invalid set-parents must not add history')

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
