// A real browser worker exercises the shared operation against an OPFS database.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import Database from 'better-sqlite3'
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'

const missing = []
await mkdir('.local', { recursive: true })
const fixtureDirectory = await mkdtemp(path.resolve('.local', 'browser-demo-worker-'))
const fixtureDatabase = path.join(fixtureDirectory, 'family.sqlite3')
await copyFile('public/browser-demo/seed/en/family.sqlite3', fixtureDatabase)
const fixture = new Database(fixtureDatabase)
fixture.exec(`CREATE TRIGGER browser_test_fail_proposal_history BEFORE INSERT ON history
  WHEN NEW.summary LIKE '%ProposalRollback%'
  BEGIN SELECT RAISE(ABORT, 'injected proposal history failure'); END`)
fixture.exec(`CREATE TABLE __folkbranch_browser_ai_proposals_v1 (
  proposal_id TEXT PRIMARY KEY NOT NULL CHECK(length(proposal_id) BETWEEN 8 AND 80),
  schema_version INTEGER NOT NULL CHECK(schema_version = 1),
  kind TEXT NOT NULL CHECK(kind = 'create_person'),
  status TEXT NOT NULL CHECK(status IN ('pending', 'accepted', 'denied')),
  first_name TEXT NOT NULL CHECK(length(first_name) BETWEEN 1 AND 120),
  last_name TEXT NOT NULL CHECK(length(last_name) BETWEEN 1 AND 120),
  person_id TEXT,
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  CHECK(
    (status = 'pending' AND person_id IS NULL AND decided_at IS NULL) OR
    (status = 'accepted' AND person_id IS NOT NULL AND decided_at IS NOT NULL) OR
    (status = 'denied' AND person_id IS NULL AND decided_at IS NOT NULL)
  )
) STRICT`)
fixture.prepare(`INSERT INTO __folkbranch_browser_ai_proposals_v1
  (proposal_id, schema_version, kind, status, first_name, last_name, person_id, created_at, decided_at)
  VALUES (?, 1, 'create_person', 'pending', ?, ?, NULL, ?, NULL)`).run('proposal-corrupt-row-01', '   ', 'Corrupted', Date.now())
fixture.close()
const proposalSeed = await readFile(fixtureDatabase)
const incompatibleDatabase = path.join(fixtureDirectory, 'incompatible.sqlite3')
await copyFile('public/browser-demo/seed/en/family.sqlite3', incompatibleDatabase)
const incompatibleFixture = new Database(incompatibleDatabase)
incompatibleFixture.exec('CREATE TABLE __folkbranch_browser_ai_proposals_v1 (proposal_id TEXT PRIMARY KEY, unknown_payload TEXT)')
incompatibleFixture.close()
const incompatibleSeed = await readFile(incompatibleDatabase)
const mediaSeed = await readFile('public/browser-demo/seed/en/media.pack')
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const proposalManifest = JSON.stringify({ version: 1, database: sha256(proposalSeed), media: sha256(mediaSeed) })
const incompatibleManifest = JSON.stringify({ version: 1, database: sha256(incompatibleSeed), media: sha256(mediaSeed) })
const server = createServer(async (req, res) => {
  try {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
    const pathname = new URL(req.url, 'http://localhost').pathname
    if (pathname === '/') return res.end('<!doctype html><title>Worker test</title>')
    if (!/^\/browser-demo\/(worker\.js|migrations\.json|sqlite3\.wasm|sqlite3-opfs-async-proxy\.[a-f0-9]{12}\.js|seed\/en\/(family\.sqlite3|media\.pack|manifest\.json))$/.test(pathname)) {
      if (pathname !== '/favicon.ico') missing.push(pathname)
      res.writeHead(404)
      return res.end()
    }
    res.setHeader('Content-Type', pathname.endsWith('.wasm') ? 'application/wasm' : pathname.endsWith('.sqlite3') ? 'application/octet-stream' : pathname.endsWith('.json') ? 'application/json' : 'text/javascript')
    const incompatibleHost = req.headers.host?.startsWith('localhost:')
    if (pathname === '/browser-demo/seed/en/family.sqlite3') return res.end(incompatibleHost ? incompatibleSeed : proposalSeed)
    if (pathname === '/browser-demo/seed/en/manifest.json') return res.end(incompatibleHost ? incompatibleManifest : proposalManifest)
    res.end(await readFile(`public${pathname}`))
  } catch (error) {
    missing.push(`${req.url}: ${error}`)
    res.writeHead(500)
    res.end('Fixture read failed')
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
let browser
let confirmedProposalId
let confirmedProposalPersonId
let confirmedProposalHistoryIds
try {
  browser = await chromium.launchPersistentContext(path.join(fixtureDirectory, 'profile'), { headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
  const context = browser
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
          if (event.data.error) reject(Object.assign(new Error(event.data.error), { status: event.data.status }))
          else resolve(event.data.result)
        }
        window.worker.addEventListener('message', handler)
        window.worker.postMessage({ ...command, id })
      })
      window.tryWorker = async (command) => {
        try { return { result: await window.callWorker(command) } }
        catch (error) { return { error: error.message, status: error.status } }
      }
    })
    const opened = await page.evaluate(() => window.callWorker({ type: 'open', seed: 'en' }))
    assert.equal(opened.archiveLang, 'en')
    assert.equal(opened.familyName, 'Whitlock')
  }
  await connect()
  const search = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'search?q=Smith' }))
  assert.ok(search.length > 0, 'search must find the seeded family locally')
  const gaps = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'gaps' }))
  assert.ok(gaps.length > 0 && gaps[0].id && Array.isArray(gaps[0].missing), 'review must show actual incomplete records')
  const duplicates = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'duplicates' }))
  assert.ok(Array.isArray(duplicates))
  const originalViews = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'views' }))
  assert.ok(Array.isArray(originalViews))
  await page.evaluate(() => window.callWorker({ type: 'api', method: 'PUT', path: 'views/main/pin', json: { personId: 'test-person', x: 42 } }))
  const pinnedViews = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'views' }))
  assert.equal(pinnedViews.find((view) => view.id === 'main')?.pins['test-person'], 42)
  await page.evaluate(() => window.callWorker({ type: 'api', method: 'DELETE', path: 'views/main/pins' }))
  const clearedViews = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'views' }))
  assert.deepEqual(clearedViews.find((view) => view.id === 'main')?.pins, {})
  const other = await page.context().newPage()
  await other.goto(`http://127.0.0.1:${server.address().port}`)
  const secondTab = await other.evaluate(() => new Promise((resolve, reject) => {
    const worker = new Worker('/browser-demo/worker.js', { type: 'module' })
    worker.onmessage = (event) => { if (event.data.id !== 1) return; worker.terminate(); resolve(event.data) }
    worker.onerror = (event) => reject(new Error(event.message))
    worker.postMessage({ id: 1, type: 'open', seed: 'en' })
  }))
  assert.match(secondTab.error, /another tab/)
  await other.close()
  const graph = await page.evaluate(() => window.callWorker({ type: 'graph' }))
  const localPerson = graph.persons[0]
  const localChange = await page.evaluate(({ id, oldName }) => window.callWorker({ type: 'api', method: 'POST', path: 'local-sync', json: { entity: 'person', op: 'update', payload: { id, patch: { givenName: 'LocalOnly' }, seen: { givenName: oldName } } } }), { id: localPerson.id, oldName: localPerson.givenName })
  assert.ok(localChange.historyId, 'local edit records history')
  assert.equal((await page.evaluate(() => window.callWorker({ type: 'graph' }))).persons.find(p => p.id === localPerson.id).givenName, 'LocalOnly')
  await page.evaluate(id => window.callWorker({ type: 'api', method: 'POST', path: `history/${id}/undo`, json: {} }), localChange.historyId)
  assert.equal((await page.evaluate(() => window.callWorker({ type: 'graph' }))).persons.find(p => p.id === localPerson.id).givenName, localPerson.givenName, 'local undo restores the original name')
  const staleDelete = await page.evaluate(({ id, updatedAt }) => window.tryWorker({ type: 'api', method: 'POST', path: 'local-sync', json: { entity: 'person', op: 'delete', payload: { id, seen: { updatedAt: updatedAt - 1 } } } }), { id: localPerson.id, updatedAt: localPerson.updatedAt })
  assert.equal(staleDelete.status, 409, 'a stale local delete must not remove a changed card')
  assert.ok((await page.evaluate(() => window.callWorker({ type: 'graph' }))).persons.some(p => p.id === localPerson.id))
  const protectedPage = await page.evaluate(id => window.callWorker({ type: 'api', method: 'POST', path: 'pages', json: { personId: id, title: 'Keep me' } }), localPerson.id)
  const refusedBlank = await page.evaluate(id => window.tryWorker({ type: 'api', method: 'DELETE', path: `pages/${id}?ifBlank=1` }), protectedPage.id)
  assert.equal(refusedBlank.status, 409, 'cleanup must never delete a page that is no longer blank')
  assert.equal((await page.evaluate(id => window.callWorker({ type: 'api', method: 'GET', path: `pages/${id}` }), protectedPage.id)).title, 'Keep me')


  assert.ok(graph.persons.length > 10)

  const proposalGraphBefore = await page.evaluate(() => window.callWorker({ type: 'graph' }))
  const proposalHistoryBefore = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))
  const proposalHistoryIdsBefore = new Set(proposalHistoryBefore.map((entry) => entry.id))
  const corruptedProposal = await page.evaluate(() => window.tryWorker({ type: 'ai.proposal.confirm', proposalId: 'proposal-corrupt-row-01', proposal: { type: 'create_person', firstName: 'ShownName', lastName: 'Corrupted' } }))
  assert.match(corruptedProposal.error, /payload is invalid|proposal is invalid/, 'a whitespace-only stored name must not be confirmed as an empty card')
  assert.deepEqual((await page.evaluate(() => window.callWorker({ type: 'graph' }))).persons.map((person) => person.id), proposalGraphBefore.persons.map((person) => person.id), 'a damaged stored proposal must not write a person')
  assert.deepEqual((await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))).map((entry) => entry.id).sort(), [...proposalHistoryIdsBefore].sort(), 'a damaged stored proposal must not add history')
  confirmedProposalId = 'proposal-confirm-replay-01'
  const proposal = { type: 'create_person', firstName: 'SuggestedLocal', lastName: 'WorkerTest' }
  const pendingProposal = await page.evaluate(({ proposalId, proposal }) => window.callWorker({ type: 'ai.proposal.propose', proposalId, proposal }), { proposalId: confirmedProposalId, proposal })
  assert.deepEqual({ proposal: pendingProposal.proposal, status: pendingProposal.status, personId: pendingProposal.personId }, { proposal, status: 'pending', personId: null })
  assert.deepEqual(await page.evaluate(({ proposalId, proposal }) => window.callWorker({ type: 'ai.proposal.propose', proposalId, proposal }), { proposalId: confirmedProposalId, proposal }), pendingProposal, 're-delivery with the same proposal ID and payload must be idempotent')
  const conflictingProposal = await page.evaluate(({ proposalId }) => window.tryWorker({ type: 'ai.proposal.propose', proposalId, proposal: { type: 'create_person', firstName: 'Changed', lastName: 'Payload' } }), { proposalId: confirmedProposalId })
  assert.equal(conflictingProposal.status, 409, 'a proposal ID cannot be reused for different content')
  const noTreeWrite = await page.evaluate(() => window.callWorker({ type: 'graph' }))
  assert.deepEqual(noTreeWrite.persons.map((person) => person.id), proposalGraphBefore.persons.map((person) => person.id), 'registration must not create a card')
  assert.deepEqual((await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))).map((entry) => entry.id).sort(), [...proposalHistoryIdsBefore].sort(), 'registration must not create history')

  const deniedId = 'proposal-deny-01'
  await page.evaluate(({ proposalId }) => window.callWorker({ type: 'ai.proposal.propose', proposalId, proposal: { type: 'create_person', firstName: 'DeniedLocal', lastName: 'WorkerTest' } }), { proposalId: deniedId })
  const deniedProposal = await page.evaluate((proposalId) => window.callWorker({ type: 'ai.proposal.deny', proposalId }), deniedId)
  assert.equal(deniedProposal.status, 'denied')
  assert.equal((await page.evaluate((proposalId) => window.callWorker({ type: 'ai.proposal.deny', proposalId }), deniedId)).status, 'denied', 'repeated denial must be idempotent')
  assert.equal((await page.evaluate((proposalId) => window.callWorker({ type: 'ai.proposal.propose', proposalId, proposal: { type: 'create_person', firstName: 'DeniedLocal', lastName: 'WorkerTest' } }), deniedId)).status, 'denied', 'redelivering the same denied proposal must not reset its decision')
  const deniedPayload = { type: 'create_person', firstName: 'DeniedLocal', lastName: 'WorkerTest' }
  const confirmDenied = await page.evaluate(({ proposalId, proposal }) => window.tryWorker({ type: 'ai.proposal.confirm', proposalId, proposal }), { proposalId: deniedId, proposal: deniedPayload })
  assert.equal(confirmDenied.status, 409, 'a denied proposal cannot be confirmed')
  const replaceDenied = await page.evaluate((proposalId) => window.tryWorker({ type: 'ai.proposal.propose', proposalId, proposal: { type: 'create_person', firstName: 'Changed', lastName: 'Denied' } }), deniedId)
  assert.equal(replaceDenied.status, 409, 'a decided proposal payload cannot be replaced')
  assert.deepEqual((await page.evaluate(() => window.callWorker({ type: 'graph' }))).persons.map((person) => person.id), proposalGraphBefore.persons.map((person) => person.id), 'deny must not create a card')
  assert.deepEqual((await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))).map((entry) => entry.id).sort(), [...proposalHistoryIdsBefore].sort(), 'deny must not create history')

  const invalidProposal = await page.evaluate(() => window.tryWorker({ type: 'ai.proposal.propose', proposalId: 'proposal-invalid-01', proposal: { type: 'create_person', firstName: ' ', lastName: 'No' } }))
  assert.equal(invalidProposal.status, 400, 'blank names must fail strict proposal validation')
  const arbitraryOperation = await page.evaluate(() => window.tryWorker({ type: 'ai.proposal.propose', proposalId: 'proposal-arbitrary-01', proposal: { type: 'create_person', firstName: 'No', lastName: 'Extra', url: 'https://invalid.example' } }))
  assert.equal(arbitraryOperation.status, 400, 'unknown fields and URLs must not enter the typed proposal')
  const beforeInjectedFailure = await page.evaluate(async () => ({
    graph: await window.callWorker({ type: 'graph' }),
    history: await window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }),
  }))
  const rollbackId = 'proposal-rollback-01'
  await page.evaluate((proposalId) => window.callWorker({ type: 'ai.proposal.propose', proposalId, proposal: { type: 'create_person', firstName: 'ProposalRollback', lastName: 'WorkerTest' } }), rollbackId)
  const rollbackProposal = { type: 'create_person', firstName: 'ProposalRollback', lastName: 'WorkerTest' }
  await assert.rejects(page.evaluate(({ proposalId, proposal }) => window.callWorker({ type: 'ai.proposal.confirm', proposalId, proposal }), { proposalId: rollbackId, proposal: rollbackProposal }), /injected proposal history failure/)
  const pendingAfterFailure = await page.evaluate((proposalId) => window.callWorker({ type: 'ai.proposal.propose', proposalId, proposal: { type: 'create_person', firstName: 'ProposalRollback', lastName: 'WorkerTest' } }), rollbackId)
  assert.equal(pendingAfterFailure.status, 'pending', 'a failed create must leave the proposal pending')
  const afterInjectedFailure = await page.evaluate(async () => ({
    graph: await window.callWorker({ type: 'graph' }),
    history: await window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }),
  }))
  assert.deepEqual(afterInjectedFailure.graph.persons.map((person) => person.id), (await beforeInjectedFailure.graph).persons.map((person) => person.id), 'a failed create must roll back the person row')
  assert.deepEqual(afterInjectedFailure.history.map((entry) => entry.id).sort(), (await beforeInjectedFailure.history).map((entry) => entry.id).sort(), 'a failed create must roll back history')

  const alteredConfirmation = await page.evaluate(({ proposalId }) => window.tryWorker({ type: 'ai.proposal.confirm', proposalId, proposal: { type: 'create_person', firstName: 'ChangedAfterReview', lastName: 'WorkerTest' } }), { proposalId: confirmedProposalId })
  assert.equal(alteredConfirmation.status, 409, 'confirmation must match the exact names reviewed by the user')
  assert.deepEqual((await page.evaluate(() => window.callWorker({ type: 'graph' }))).persons.map((person) => person.id), proposalGraphBefore.persons.map((person) => person.id), 'mismatched confirmation must not create a person')

  const acceptedProposal = await page.evaluate(({ proposalId, proposal }) => window.callWorker({ type: 'ai.proposal.confirm', proposalId, proposal }), { proposalId: confirmedProposalId, proposal })
  assert.equal(acceptedProposal.status, 'accepted')
  confirmedProposalPersonId = acceptedProposal.personId
  const afterConfirmGraph = await page.evaluate(() => window.callWorker({ type: 'graph' }))
  assert.equal(afterConfirmGraph.persons.filter((person) => person.id === confirmedProposalPersonId && person.givenName === 'SuggestedLocal' && person.surname === 'WorkerTest').length, 1, 'explicit confirm creates exactly one named card')
  const afterConfirmHistory = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))
  confirmedProposalHistoryIds = afterConfirmHistory.filter((entry) => !proposalHistoryIdsBefore.has(entry.id)).map((entry) => entry.id)
  assert.equal(confirmedProposalHistoryIds.length, 1, 'confirmed create adds one ordinary undoable history record')
  assert.deepEqual(await page.evaluate(({ proposalId, proposal }) => window.callWorker({ type: 'ai.proposal.confirm', proposalId, proposal }), { proposalId: confirmedProposalId, proposal }), acceptedProposal, 'repeated confirmation must return the stored result without another create')
  const changedReplay = await page.evaluate(({ proposalId }) => window.tryWorker({ type: 'ai.proposal.confirm', proposalId, proposal: { type: 'create_person', firstName: 'ChangedReplay', lastName: 'WorkerTest' } }), { proposalId: confirmedProposalId })
  assert.equal(changedReplay.status, 409, 'even an accepted proposal replay must match the exact payload reviewed')
  assert.equal((await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))).filter((entry) => !proposalHistoryIdsBefore.has(entry.id)).length, 1, 'replay must not add duplicate history')

  const apiGraph = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))
  assert.equal(apiGraph.persons.length, graph.persons.length + 1)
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

  const uploadPerson = await page.evaluate(() => window.callWorker({ type: 'api', method: 'POST', path: 'persons', json: { person: { givenName: 'LocalPhoto', surname: 'WorkerTest' } } }))
  const uploadSnapshot = async () => {
    const [mediaRows, historyRows] = await Promise.all([
      page.evaluate((id) => window.callWorker({ type: 'api', method: 'GET', path: `persons/${id}/media` }), uploadPerson.id),
      page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' })),
    ])
    return { mediaIds: mediaRows.map((entry) => entry.id).sort(), historyIds: historyRows.map((entry) => entry.id).sort() }
  }
  const beforeBadUpload = await uploadSnapshot()
  const invalidUpload = await page.evaluate((personId) => {
    const file = new File([new Uint8Array([1, 2, 3, 4])], 'fake.png', { type: 'image/png' })
    return window.tryWorker({ type: 'media.upload', file, personId })
  }, uploadPerson.id)
  assert.equal(invalidUpload.status, 400, 'invalid file contents must be rejected')
  for (const format of [{ mime: 'image/jpeg', extension: 'jpg' }, { mime: 'image/webp', extension: 'webp' }]) {
    const oversized = await page.evaluate(({ personId, mime, extension }) => {
      const file = new File([new Uint8Array(5 * 1024 * 1024 + 1)], `oversized.${extension}`, { type: mime })
      return window.tryWorker({ type: 'media.upload', file, personId })
    }, { personId: uploadPerson.id, ...format })
    assert.equal(oversized.status, 413, `${format.mime} byte limit must reject before sniffing or decoding`)
  }
  const bombBytes = new Uint8Array(24)
  bombBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  bombBytes.set([0x49, 0x48, 0x44, 0x52], 12)
  new DataView(bombBytes.buffer).setUint32(16, 5000)
  new DataView(bombBytes.buffer).setUint32(20, 5000)
  const bombUpload = await page.evaluate(({ bytes, personId }) => {
    const file = new File([Uint8Array.from(bytes)], 'oversized.png', { type: 'image/png' })
    return window.tryWorker({ type: 'media.upload', file, personId })
  }, { bytes: Array.from(bombBytes), personId: uploadPerson.id })
  assert.equal(bombUpload.status, 400, 'oversized decoded-pixel dimensions must be rejected before decode')
  assert.deepEqual(await uploadSnapshot(), beforeBadUpload, 'invalid and oversized image headers must leave no metadata, tags, or history')

  const uploadedPhoto = await page.evaluate(async (personId) => {
    const canvas = new OffscreenCanvas(8, 6)
    const context = canvas.getContext('2d')
    context.fillStyle = '#b34d6a'
    context.fillRect(0, 0, 8, 6)
    const png = await canvas.convertToBlob({ type: 'image/png' })
    const file = new File([png], 'browser-upload.png', { type: 'image/png' })
    return window.callWorker({ type: 'media.upload', file, personId })
  }, uploadPerson.id)
  assert.equal(uploadedPhoto.kind, 'image')
  assert.ok(uploadedPhoto.tags.some((tag) => tag.personId === uploadPerson.id), 'the uploaded photo must be tagged with its selected person')
  const otherFormatUploads = []
  for (const format of [{ mime: 'image/jpeg', extension: 'jpg' }, { mime: 'image/webp', extension: 'webp' }]) {
    const result = await page.evaluate(async ({ personId, mime, extension }) => {
      const canvas = new OffscreenCanvas(8, 6)
      const context = canvas.getContext('2d')
      context.fillStyle = '#357a54'
      context.fillRect(0, 0, 8, 6)
      const blob = await canvas.convertToBlob({ type: mime })
      const file = new File([blob], `browser-upload.${extension}`, { type: mime })
      return window.callWorker({ type: 'media.upload', file, personId })
    }, { personId: uploadPerson.id, ...format })
    assert.equal(result.mime, format.mime, `${format.mime} must be accepted by decoded signature rather than only filename/type`)
    assert.equal(result.kind, 'image')
    otherFormatUploads.push(result)
  }
  const committedUpload = await uploadSnapshot()
  assert.equal(committedUpload.mediaIds.length, beforeBadUpload.mediaIds.length + 3)
  assert.equal(committedUpload.historyIds.length, beforeBadUpload.historyIds.length + 3, 'each photo metadata/tag pair must make one history entry')
  const uploadedThumb = await page.evaluate((id) => window.callWorker({ type: 'media.read', filename: `${id}.thumb.webp` }), uploadedPhoto.id)
  const decodedThumb = await page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }))
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return size
  }, uploadedThumb)
  assert.deepEqual(decodedThumb, { width: 8, height: 6 }, 'the closed OPFS thumbnail must decode from the local user-media directory')
  for (const other of otherFormatUploads) {
    const bytes = await page.evaluate((id) => window.callWorker({ type: 'media.read', filename: `${id}.thumb.webp` }), other.id)
    const decoded = await page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(new Blob([data], { type: 'image/webp' }))
      const size = { width: bitmap.width, height: bitmap.height }
      bitmap.close()
      return size
    }, bytes)
    assert.deepEqual(decoded, { width: 8, height: 6 }, `the ${other.mime} upload must produce a decodable local WebP thumbnail`)
  }
  const filesBeforeUndo = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const directory = await root.getDirectoryHandle('folkbranch-demo-user-media')
    const names = []
    for await (const [name] of directory.entries()) names.push(name)
    return names.sort()
  })
  const uploadHistoryRows = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))
  const uploadHistory = uploadHistoryRows.find((entry) => !beforeBadUpload.historyIds.includes(entry.id) && entry.summary.includes('browser-upload.png'))
  assert.ok(uploadHistory, 'the PNG upload must have its own undoable history entry')
  const uploadHistoryId = uploadHistory.id
  await page.evaluate((id) => window.callWorker({ type: 'api', method: 'POST', path: `history/${id}/undo` }), uploadHistoryId)
  await assert.rejects(page.evaluate((id) => window.callWorker({ type: 'api', method: 'GET', path: `media/${id}` }), uploadedPhoto.id), /not found/)
  assert.deepEqual(await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const directory = await root.getDirectoryHandle('folkbranch-demo-user-media')
    const names = []
    for await (const [name] of directory.entries()) names.push(name)
    return names.sort()
  }), filesBeforeUndo, 'undo removes SQLite metadata but retains the staged image files')

  const quotaFile = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const directory = await root.getDirectoryHandle('folkbranch-demo-user-media', { create: true })
    const handle = await directory.getFileHandle('quota-fixture.bin', { create: true })
    const writable = await handle.createWritable()
    await writable.truncate(50 * 1024 * 1024)
    await writable.close()
    return true
  })
  assert.equal(quotaFile, true)
  const beforeQuotaFailure = await uploadSnapshot()
  const quotaFailure = await page.evaluate(async (personId) => {
    const canvas = new OffscreenCanvas(8, 6)
    const context = canvas.getContext('2d')
    context.fillStyle = '#b34d6a'
    context.fillRect(0, 0, 8, 6)
    const file = new File([await canvas.convertToBlob({ type: 'image/png' })], 'browser-upload.png', { type: 'image/png' })
    return window.tryWorker({ type: 'media.upload', file, personId })
  }, uploadPerson.id)
  assert.equal(quotaFailure.status, 413, 'a full per-media OPFS directory must reject before reading and committing')
  assert.deepEqual(await uploadSnapshot(), beforeQuotaFailure, 'a physically full user-media directory must reject before metadata/history changes')
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const directory = await root.getDirectoryHandle('folkbranch-demo-user-media')
    await directory.removeEntry('quota-fixture.bin')
  })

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

  const relationHistoryIds = async () => (await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))).map((entry) => entry.id)
  await page.evaluate(({ parentId, childId }) => window.callWorker({ type: 'api', method: 'POST', path: 'relations', json: { type: 'daughter', to: parentId, other: childId } }), { parentId: relationParent.id, childId: relationChild.id })
  const parentLink = (await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))).parentChild.find((link) => link.parentId === relationParent.id && link.childId === relationChild.id)
  assert.ok(parentLink, 'a relation must exist before exercising update and delete')
  const beforeParentUpdate = new Set(await relationHistoryIds())
  await page.evaluate(({ id }) => window.callWorker({ type: 'api', method: 'PATCH', path: `relations/parent/${id}`, json: { kind: 'adopted', certainty: 'documented' } }), { id: parentLink.id })
  let changedParentLink = (await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))).parentChild.find((link) => link.id === parentLink.id)
  assert.deepEqual({ kind: changedParentLink.kind, certainty: changedParentLink.certainty }, { kind: 'adopted', certainty: 'documented' }, 'PATCH must update the existing parent relation')
  let parentUpdateHistory = (await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))).filter((entry) => !beforeParentUpdate.has(entry.id))
  assert.equal(parentUpdateHistory.length, 1, 'updating a relation must create one history entry')
  await page.evaluate((id) => window.callWorker({ type: 'api', method: 'POST', path: `history/${id}/undo` }), parentUpdateHistory[0].id)
  changedParentLink = (await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))).parentChild.find((link) => link.id === parentLink.id)
  assert.deepEqual({ kind: changedParentLink.kind, certainty: changedParentLink.certainty }, { kind: 'birth', certainty: 'family' }, 'undo must restore the previous parent relation')

  const beforeInvalidRelation = new Set(await relationHistoryIds())
  await assert.rejects(page.evaluate(({ id }) => window.callWorker({ type: 'api', method: 'PATCH', path: `relations/parent/${id}`, json: { kind: 'adopted', place: 'Тула' } }), { id: parentLink.id }), /dates and place belong to a union/)
  await assert.rejects(page.evaluate(() => window.callWorker({ type: 'api', method: 'PATCH', path: 'relations/parent/stale-link-id', json: { kind: 'adopted' } })), /not found/)
  await assert.rejects(page.evaluate(() => window.callWorker({ type: 'api', method: 'DELETE', path: 'relations/parent/stale-link-id' })), /not found/)
  const afterInvalidRelationGraph = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))
  assert.deepEqual(afterInvalidRelationGraph.parentChild.find((link) => link.id === parentLink.id), changedParentLink, 'invalid or stale relation writes must not partially change the relation')
  assert.deepEqual(await relationHistoryIds(), [...beforeInvalidRelation], 'invalid or stale relation writes must not add history')

  const beforeParentDelete = new Set(await relationHistoryIds())
  await page.evaluate(({ id }) => window.callWorker({ type: 'api', method: 'DELETE', path: `relations/parent/${id}` }), { id: parentLink.id })
  assert.ok(!(await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))).parentChild.some((link) => link.id === parentLink.id), 'DELETE must remove the parent relation')
  const parentDeleteHistory = (await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))).filter((entry) => !beforeParentDelete.has(entry.id))
  assert.equal(parentDeleteHistory.length, 1, 'deleting a relation must create one history entry')
  await page.evaluate((id) => window.callWorker({ type: 'api', method: 'POST', path: `history/${id}/undo` }), parentDeleteHistory[0].id)
  assert.ok((await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))).parentChild.some((link) => link.id === parentLink.id), 'undo must restore a deleted relation')

  const unionA = await page.evaluate(() => window.callWorker({ type: 'api', method: 'POST', path: 'persons', json: { person: { givenName: 'BrowserUnionA', surname: 'WorkerTest' } } }))
  const unionB = await page.evaluate(() => window.callWorker({ type: 'api', method: 'POST', path: 'persons', json: { person: { givenName: 'BrowserUnionB', surname: 'WorkerTest' } } }))
  await page.evaluate(({ aId, bId }) => window.callWorker({ type: 'api', method: 'POST', path: 'relations', json: { type: 'spouse', to: aId, other: bId } }), { aId: unionA.id, bId: unionB.id })
  const unionLink = (await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))).unions.find((link) => link.aId === unionA.id && link.bId === unionB.id)
  assert.ok(unionLink, 'a union must exist before exercising update and delete')
  const beforeUnionUpdate = new Set(await relationHistoryIds())
  await page.evaluate(({ id }) => window.callWorker({ type: 'api', method: 'PATCH', path: `relations/union/${id}`, json: { kind: 'civil', startDate: '1900', endDate: '1920', endKind: 'separated' } }), { id: unionLink.id })
  const changedUnion = (await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))).unions.find((link) => link.id === unionLink.id)
  assert.deepEqual({ kind: changedUnion.kind, startDate: changedUnion.startDate, endDate: changedUnion.endDate, endKind: changedUnion.endKind }, { kind: 'civil', startDate: '1900', endDate: '1920', endKind: 'separated' }, 'PATCH must update union fields')
  const unionUpdateHistory = (await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))).filter((entry) => !beforeUnionUpdate.has(entry.id))
  assert.equal(unionUpdateHistory.length, 1)
  await page.evaluate((id) => window.callWorker({ type: 'api', method: 'POST', path: `history/${id}/undo` }), unionUpdateHistory[0].id)
  const beforeUnionDelete = new Set(await relationHistoryIds())
  await page.evaluate(({ id }) => window.callWorker({ type: 'api', method: 'DELETE', path: `relations/union/${id}` }), { id: unionLink.id })
  assert.ok(!(await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))).unions.some((link) => link.id === unionLink.id), 'DELETE must remove a union')
  const unionDeleteHistory = (await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))).filter((entry) => !beforeUnionDelete.has(entry.id))
  assert.equal(unionDeleteHistory.length, 1)
  await page.evaluate((id) => window.callWorker({ type: 'api', method: 'POST', path: `history/${id}/undo` }), unionDeleteHistory[0].id)
  assert.ok((await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'graph' }))).unions.some((link) => link.id === unionLink.id), 'undo must restore a deleted union')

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

  const storyPersonId = relationParent.id
  const beforeStoryHistory = new Set(await relationHistoryIds())
  await assert.rejects(page.evaluate((about) => window.callWorker({ type: 'api', method: 'POST', path: 'stories', json: { title: 'Empty story', body: '', about: [about] } }), storyPersonId), /voice recording or text is needed/)
  assert.deepEqual(await relationHistoryIds(), [...beforeStoryHistory], 'a text-only route must reject an empty story without history')
  const createdStory = await page.evaluate((about) => window.callWorker({ type: 'api', method: 'POST', path: 'stories', json: { title: 'Worker text story', body: 'First local telling.', tellerName: 'Local teller', toldOn: '1900', tellerId: null, about: [about] } }), storyPersonId)
  assert.ok(createdStory.id, 'text JSON must create a story in the browser worker')
  let personStories = await page.evaluate((id) => window.callWorker({ type: 'api', method: 'GET', path: `persons/${id}/stories` }), storyPersonId)
  let story = personStories.find((entry) => entry.id === createdStory.id)
  assert.ok(story, 'the new story must be readable through the person stories route')
  assert.deepEqual({ title: story.title, body: story.body, tellerName: story.tellerName, hasAudio: story.hasAudio }, { title: 'Worker text story', body: 'First local telling.', tellerName: 'Local teller', hasAudio: false })
  const storyCreateHistory = (await relationHistoryIds()).filter((id) => !beforeStoryHistory.has(id))
  assert.equal(storyCreateHistory.length, 1, 'creating a text story must add one undoable history entry')

  const oldUpdatedAt = story.updatedAt
  await page.evaluate(({ id, story: current }) => window.callWorker({ type: 'api', method: 'PATCH', path: `stories/${id}`, json: { title: 'Edited worker story', body: 'Second local telling.', tellerName: current.tellerName, toldOn: current.toldOn, tellerId: current.tellerId, about: current.about, baseUpdatedAt: current.updatedAt } }), { id: story.id, story })
  personStories = await page.evaluate((id) => window.callWorker({ type: 'api', method: 'GET', path: `persons/${id}/stories` }), storyPersonId)
  story = personStories.find((entry) => entry.id === createdStory.id)
  assert.deepEqual({ title: story.title, body: story.body }, { title: 'Edited worker story', body: 'Second local telling.' }, 'PATCH must update the shared story record')
  const beforeStaleStoryHistory = new Set(await relationHistoryIds())
  await assert.rejects(page.evaluate(({ id, current, seen }) => window.callWorker({ type: 'api', method: 'PATCH', path: `stories/${id}`, json: { title: 'Stale overwrite', body: 'Must not replace.', tellerName: current.tellerName, toldOn: current.toldOn, tellerId: current.tellerId, about: current.about, baseUpdatedAt: seen } }), { id: story.id, current: story, seen: oldUpdatedAt }), /story changed since this copy was read/)
  personStories = await page.evaluate((id) => window.callWorker({ type: 'api', method: 'GET', path: `persons/${id}/stories` }), storyPersonId)
  assert.equal(personStories.find((entry) => entry.id === createdStory.id).body, 'Second local telling.', 'a stale edit must preserve the latest story')
  assert.deepEqual(await relationHistoryIds(), [...beforeStaleStoryHistory], 'a stale edit must not add history')

  const beforeStoryDelete = new Set(await relationHistoryIds())
  await page.evaluate((id) => window.callWorker({ type: 'api', method: 'DELETE', path: `stories/${id}` }), story.id)
  personStories = await page.evaluate((id) => window.callWorker({ type: 'api', method: 'GET', path: `persons/${id}/stories` }), storyPersonId)
  assert.ok(!personStories.some((entry) => entry.id === createdStory.id), 'DELETE must remove a story from its person')
  const storyDeleteHistory = (await relationHistoryIds()).filter((id) => !beforeStoryDelete.has(id))
  assert.equal(storyDeleteHistory.length, 1, 'deleting a story must be undoable')
  await page.evaluate((id) => window.callWorker({ type: 'api', method: 'POST', path: `history/${id}/undo` }), storyDeleteHistory[0])
  personStories = await page.evaluate((id) => window.callWorker({ type: 'api', method: 'GET', path: `persons/${id}/stories` }), storyPersonId)
  assert.equal(personStories.find((entry) => entry.id === createdStory.id).body, 'Second local telling.', 'undo must restore the deleted story and its text')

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

  const incompatiblePage = await context.newPage()
  await incompatiblePage.goto(`http://localhost:${server.address().port}`)
  await incompatiblePage.evaluate(() => {
    window.worker = new Worker('/browser-demo/worker.js', { type: 'module' })
    window.callWorker = (command) => new Promise((resolve, reject) => {
      const id = Math.random()
      const handler = (event) => {
        if (event.data.id !== id) return
        window.worker.removeEventListener('message', handler)
        if (event.data.error) reject(Object.assign(new Error(event.data.error), { status: event.data.status }))
        else resolve(event.data.result)
      }
      window.worker.addEventListener('message', handler)
      window.worker.postMessage({ ...command, id })
    })
    window.tryWorker = async (command) => {
      try { return { result: await window.callWorker(command) } }
      catch (error) { return { error: error.message, status: error.status } }
    }
  })
  await incompatiblePage.evaluate(() => window.callWorker({ type: 'open', seed: 'en' }))
  const incompatibleGraph = await incompatiblePage.evaluate(() => window.callWorker({ type: 'graph' }))
  const incompatibleHistory = await incompatiblePage.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))
  const refusedProposal = await incompatiblePage.evaluate(() => window.tryWorker({ type: 'ai.proposal.propose', proposalId: 'proposal-unsupported-01', proposal: { type: 'create_person', firstName: 'NotWritten', lastName: 'UnsupportedStore' } }))
  assert.match(refusedProposal.error, /unsupported schema/, 'unknown AI proposal schema must fail closed only for AI operations')
  assert.deepEqual((await incompatiblePage.evaluate(() => window.callWorker({ type: 'graph' }))).persons.map((person) => person.id), incompatibleGraph.persons.map((person) => person.id), 'an incompatible AI store must not prevent ordinary graph reads or change the archive')
  assert.deepEqual((await incompatiblePage.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))).map((entry) => entry.id), incompatibleHistory.map((entry) => entry.id), 'an incompatible AI store must leave archive history untouched')
  await incompatiblePage.evaluate(() => window.worker.terminate())
  await incompatiblePage.close()

  await page.reload()
  await connect()
  const replayedProposal = await page.evaluate(({ proposalId, proposal }) => window.callWorker({ type: 'ai.proposal.confirm', proposalId, proposal }), { proposalId: confirmedProposalId, proposal })
  assert.equal(replayedProposal.personId, confirmedProposalPersonId, 'a restarted worker must return the same accepted person')
  assert.equal((await page.evaluate(() => window.callWorker({ type: 'graph' }))).persons.filter((person) => person.id === confirmedProposalPersonId).length, 1, 'worker restart and confirm replay must not duplicate the card')
  const restartedHistory = await page.evaluate(() => window.callWorker({ type: 'api', method: 'GET', path: 'history?limit=500' }))
  assert.deepEqual(restartedHistory.filter((entry) => entry.personIds.includes(confirmedProposalPersonId)).map((entry) => entry.id), confirmedProposalHistoryIds, 'worker restart and confirm replay must not add another history record')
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
  await rm(fixtureDirectory, { recursive: true, force: true })
}
