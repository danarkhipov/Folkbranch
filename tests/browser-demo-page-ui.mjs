// Create and save a biography in the built static demo, including its offline network boundary.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { createStaticPreviewServer } from './static-preview-server.mjs'

const apiRequests = []
const externalRequests = []
const body = 'Localbrowserpagepersistedcontent'
const host = createStaticPreviewServer(process.env.BROWSER_DEMO_STATIC_ROOT ?? 'public', { allowPath: (pathname) => pathname.startsWith('/browser-demo/') || pathname.startsWith('/atlas/') })
const { unexpected } = host
const origin = await host.listen()
await mkdir('.local', { recursive: true })
const profile = await mkdtemp(path.resolve('.local', 'browser-page-profile-'))
let browser
let page
let stage = 'launch'
let pageWritesAtSave = []
try {
  browser = await chromium.launchPersistentContext(profile, { locale: 'en-US', headless: true, args: ['--use-mock-keychain', '--password-store=basic'] })
  const context = browser
  page = await context.newPage()
  await page.addInitScript((expectedBody) => {
    const NativeWorker = window.Worker
    window.__demoPageWrites = []
    window.__demoPageReads = []
    window.__demoStoryWrites = []
    window.__demoMediaUploads = []
    window.__demoFailUploadName = null
    window.__demoMediaReads = []
    window.__demoWorkerOpens = []
    window.__demoGraph = null
    window.__demoPersonMedia = null
    const pending = new Map()
    window.Worker = class extends NativeWorker {
      constructor(url, options) {
        super(url, options)
        if (new URL(url, location.href).pathname !== '/browser-demo/worker.js') return
        this.addEventListener('message', (event) => {
          const observation = pending.get(event.data.id)
          if (!observation) return
          pending.delete(event.data.id)
          if (observation.pageRead) { window.__demoPageReads.push({ path: observation.path, result: event.data.result, error: event.data.error }); return }
          if (observation.graph) {
            if (!event.data.error) window.__demoGraph = event.data.result
            return
          }
          if (observation.photoList) {
            if (!event.data.error) window.__demoPersonMedia = event.data.result
            return
          }
          if (observation.mediaRead) {
            observation.bytes = event.data.result?.byteLength ?? null
            observation.error = event.data.error ?? null
          }
          observation.responded = true
          observation.failed = !!event.data.error
          observation.status = event.data.status ?? null
          observation.error = event.data.error ?? null
          if (observation.story) {
            observation.result = event.data.result
            observation.error = event.data.error ?? null
          }
          if (observation.mediaUpload) {
            observation.result = event.data.result ?? null
            observation.error = event.data.error ?? null
          }
        })
        const post = this.postMessage.bind(this)
        this.postMessage = (command, transfer) => {
          if (command?.type === 'open') {
            const observation = { responded: false, failed: false, status: null }
            pending.set(command.id, observation)
            window.__demoWorkerOpens.push(observation)
          }
          if (command?.type === 'graph' || command?.type === 'api' && command.method === 'GET' && command.path === 'graph') pending.set(command.id, { graph: true })
          if (command?.type === 'api' && command.method === 'GET' && /^persons\/[^/]+\/media$/.test(command.path)) pending.set(command.id, { photoList: true })
          if (command?.type === 'api' && command.method === 'GET' && /^pages\/[^/]+$/.test(command.path)) pending.set(command.id, { pageRead: true, path: command.path })
          if (command?.type === 'api' && command.method === 'PATCH' && command.path.startsWith('pages/')) {
            const write = {
              path: command.path,
              contentIncluded: Array.isArray(command.json?.content),
              bodyIncluded: JSON.stringify(command.json?.content ?? '').includes(expectedBody),
              responded: false,
              failed: false,
              status: null,
            }
            pending.set(command.id, write)
            window.__demoPageWrites.push(write)
          }
          if (command?.type === 'api' && (
            command.method === 'POST' && command.path === 'stories'
            || command.path.startsWith('stories/')
            || command.method === 'GET' && /^persons\/[^/]+\/stories$/.test(command.path)
          )) {
            const observation = { story: true, method: command.method, path: command.path, json: command.json ?? null, responded: false, failed: false, status: null, error: null, result: null }
            pending.set(command.id, observation)
            window.__demoStoryWrites.push(observation)
          }
          if (command?.type === 'media.upload') {
            const observation = { mediaUpload: true, name: command.file?.name ?? '', responded: false, failed: false, status: null, result: null, error: null }
            pending.set(command.id, observation)
            window.__demoMediaUploads.push(observation)
            if (command.file?.name === window.__demoFailUploadName) {
              window.__demoFailUploadName = null
              queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data: { id: command.id, error: 'unknown result', status: 503 } })))
              return
            }
          }
          if (command?.type === 'media.read') {
            const observation = { mediaRead: true, filename: command.filename, responded: false, failed: false, status: null, bytes: null, error: null }
            pending.set(command.id, observation)
            window.__demoMediaReads.push(observation)
          }
          return transfer === undefined ? post(command) : post(command, transfer)
        }
      }
    }
  }, body)
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) {
      externalRequests.push(`${url.origin}${url.pathname}`)
      unexpected.push(`external request: ${url.origin}${url.pathname}`)
      return route.abort()
    }
    if (/^\/api(?:\/|$)/.test(url.pathname)) {
      apiRequests.push(url.pathname)
      unexpected.push(`server API request: ${url.pathname}`)
      return route.abort()
    }
    return route.continue()
  })
  page.on('pageerror', (error) => unexpected.push(`page error: ${error.message}`))

  stage = 'load the static demo'
  await page.goto(`${origin}/browser-demo/`)
  await page.locator('.pcard').first().waitFor({ timeout: 20000 })
  // The chart is transformed and some cards are outside its viewport or under the toolbar.
  const visible = await page.waitForFunction(() => Array.from(document.querySelectorAll('.pcard')).find((card) => {
    const box = card.getBoundingClientRect()
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    return x > 0 && y > 0 && x < innerWidth && y < innerHeight && card.contains(document.elementFromPoint(x, y))
  })?.getAttribute('data-person'))
  const personId = await visible.jsonValue()
  assert.ok(personId, 'an accessible person must be visible in the chart')
  await page.locator(`[data-person="${personId}"]`).click()

  stage = 'create a biography in the person panel'
  await page.getByRole('tab', { name: 'Biography' }).click()
  await page.waitForTimeout(1000)
  const startBiography = page.getByRole('button', { name: 'Start a biography' })
  if (await startBiography.isVisible()) {
    await startBiography.click()
  } else {
    await page.getByRole('button', { name: 'New subpage', exact: true }).click({ timeout: 5000 })
    await page.getByRole('button', { name: /^Previous page:/ }).waitFor({ timeout: 10000 })
  }
  const title = page.getByRole('textbox', { name: 'Title' })
  await title.waitFor()
  await title.fill('Local browser biography')
  const editor = page.locator('.bn-editor[contenteditable="true"]').first()
  await editor.click()
  await page.keyboard.type(body)

  stage = 'verify typed text before reload'
  await page.waitForFunction((text) => document.querySelector('.bn-editor[contenteditable="true"]')?.innerText.includes(text), body, { timeout: 10000 })
  assert.ok((await editor.innerText()).includes(body), 'typed biography text must be visible before reload')

  stage = 'observe the body PATCH and worker response'
  await page.waitForFunction((text) => document.querySelector('.bn-editor[contenteditable="true"]')?.innerText.includes(text) && window.__demoPageWrites.some((write) => write.bodyIncluded && write.responded), body, { timeout: 10000 })
  pageWritesAtSave = await page.evaluate(() => window.__demoPageWrites.map(({ path, contentIncluded, bodyIncluded, responded, failed, status, error }) => ({ path, contentIncluded, bodyIncluded, responded, failed, status, error })))
  assert.ok(pageWritesAtSave.some((write) => write.contentIncluded && write.bodyIncluded), 'a local page PATCH must include the typed body in its content')
  assert.ok(pageWritesAtSave.some((write) => write.bodyIncluded && write.responded && !write.failed), `the local page PATCH with the typed body must succeed: ${JSON.stringify(pageWritesAtSave)}`)

  stage = 'reload and verify saved biography'
  await page.reload()
  const startup = await page.waitForFunction(() => {
    if (document.querySelector('.pcard')) return 'chart'
    const text = document.querySelector('#app')?.textContent?.toLowerCase() ?? ''
    if (text.includes('another tab')) return 'locked'
    return null
  }, null, { timeout: 15000 })
  const startupState = await startup.jsonValue()
  if (startupState !== 'chart') {
    const openDiagnostics = await page.evaluate(() => ({
      opens: window.__demoWorkerOpens?.map(({ responded, failed, status }) => ({ responded, failed, status })) ?? [],
      lockMessage: (document.querySelector('#app')?.textContent?.toLowerCase() ?? '').includes('another tab'),
    }))
    assert.equal(startupState, 'chart', `the demo must reopen after reload: ${JSON.stringify(openDiagnostics)}`)
  }
  await page.locator(`[data-person="${personId}"]`).click()
  await page.getByRole('tab', { name: 'Biography' }).click()
  const restoredTitle = page.getByRole('textbox', { name: 'Title' })
  await restoredTitle.waitFor()
  if (await restoredTitle.inputValue() !== 'Local browser biography') {
    const savedPageRow = page.getByRole('button', { name: /^(Previous|Next) page: Local browser biography$/ })
    await savedPageRow.waitFor({ timeout: 10000 })
    await savedPageRow.click()
  }
  assert.equal(await restoredTitle.inputValue(), 'Local browser biography', 'the biography title must survive reload')
  const restoredEditor = page.locator('.bn-editor[contenteditable="true"]').first()
  await restoredEditor.waitFor()
  await page.waitForFunction((text) => document.querySelector('.bn-editor[contenteditable="true"]')?.innerText.includes(text), body, { timeout: 10000 })
  assert.ok((await restoredEditor.innerText()).includes(body), 'the saved biography text must remain visible after reload')

  stage = 'create and edit a text-only story locally'
  await page.getByRole('tab', { name: 'Stories' }).click()
  await page.getByRole('button', { name: 'Add a story' }).click()
  const storyDialog = page.getByRole('dialog')
  await storyDialog.waitFor()
  assert.equal(await storyDialog.getByRole('button', { name: 'Record a voice' }).count(), 0, 'the preview must not offer microphone recording')
  assert.equal(await storyDialog.locator('input[type="file"]').count(), 0, 'the preview must not offer audio upload')
  assert.equal(await storyDialog.locator('audio').count(), 0, 'the text story dialog must not render an audio player')
  assert.equal(await storyDialog.getByRole('button', { name: 'Or ask someone to tell it by a link' }).count(), 0, 'the preview must not offer share links')
  const storyTitle = 'Local browser story'
  const storyBody = 'The first saved telling.'
  await storyDialog.getByRole('textbox', { name: 'Title' }).fill(storyTitle)
  await storyDialog.getByRole('textbox', { name: 'Text or transcript' }).fill(storyBody)
  await storyDialog.getByRole('button', { name: 'Save' }).click()
  await page.waitForFunction(() => window.__demoStoryWrites.some((write) => write.method === 'POST' && write.path === 'stories' && write.responded))
  const createdStoryRequest = await page.evaluate(() => window.__demoStoryWrites.find((write) => write.method === 'POST' && write.path === 'stories'))
  assert.ok(createdStoryRequest && !createdStoryRequest.failed, `text creation must use the local JSON worker route: ${JSON.stringify(createdStoryRequest)}`)
  assert.deepEqual({ title: createdStoryRequest.json.title, body: createdStoryRequest.json.body, about: createdStoryRequest.json.about }, { title: storyTitle, body: storyBody, about: [personId] })
  let storyArticle = page.locator('article').filter({ hasText: storyTitle })
  await storyArticle.getByText(storyBody).waitFor()
  assert.equal(await storyArticle.getByRole('button', { name: 'Make it a fact' }).count(), 1, 'the preview may offer fact creation because person PATCH supports facts')

  await storyArticle.getByRole('button', { name: 'Edit the story' }).click()
  const editStoryDialog = page.getByRole('dialog')
  const editedBody = 'The revised local telling.'
  await editStoryDialog.getByRole('textbox', { name: 'Text or transcript' }).fill(editedBody)
  await editStoryDialog.getByRole('button', { name: 'Save' }).click()
  await page.waitForFunction(() => window.__demoStoryWrites.some((write) => write.method === 'PATCH' && write.path.startsWith('stories/') && write.responded))
  storyArticle = page.locator('article').filter({ hasText: storyTitle })
  await storyArticle.getByText(editedBody).waitFor()
  assert.equal(await storyArticle.locator('audio[src^="/api/"]').count(), 0, 'preview stories must never attach a server audio src')

  await page.reload()
  await page.locator('.pcard').first().waitFor({ timeout: 20000 })
  await page.locator(`[data-person="${personId}"]`).click()
  await page.getByRole('tab', { name: 'Stories' }).click()
  storyArticle = page.locator('article').filter({ hasText: storyTitle })
  await storyArticle.getByText(editedBody).waitFor()
  assert.equal(await page.locator('audio[src^="/api/"]').count(), 0, 'reloaded preview stories must not cause direct audio API requests')

  stage = 'select a seed person and show their local photo'
  await page.waitForFunction(() => window.__demoGraph?.persons?.length > 0, null, { timeout: 10000 })
  const photoPersonId = await page.evaluate(() => window.__demoGraph.persons.find((person) => person.givenName === 'Alex' && person.surname === 'Whitlock')?.id)
  assert.ok(photoPersonId, 'the English seed must include the known person with multiple photos')
  await page.goto(`${origin}/browser-demo/?p=${encodeURIComponent(photoPersonId)}`)
  await page.locator('.pcard').first().waitFor({ timeout: 20000 })
  await page.getByRole('tab', { name: 'Photos' }).click()
  await page.getByRole('button', { name: 'Upload photo' }).waitFor({ timeout: 10000 })
  assert.equal(await page.getByRole('button', { name: 'Upload photo' }).count(), 1, 'an editor may upload a local photo in the preview')
  await page.waitForFunction(() => window.__demoPersonMedia?.length > 1, null, { timeout: 10000 })
  const photos = await page.evaluate(() => window.__demoPersonMedia.filter((entry) => entry.kind === 'image'))
  assert.ok(photos.length > 1, 'Alex must have multiple seed photos for the fullscreen regression')
  const selectedPhoto = photos[1]
  assert.ok(selectedPhoto.originalName, 'the second seed photo must have a filename to target its thumbnail')
  const photoGrid = page.locator('div.grid.grid-cols-3')
  assert.equal(await photoGrid.locator('button').count(), photos.length, 'the photo grid must preserve the worker list order')
  const photoButton = photoGrid.locator('button').nth(1)
  const photo = photoButton.locator('img')
  await photo.waitFor({ timeout: 10000 })
  await page.waitForFunction(() => {
    const image = document.querySelector('div.grid.grid-cols-3 button:nth-child(2) img')
    return image instanceof HTMLImageElement && image.src.startsWith('blob:') && image.naturalWidth > 0 && image.naturalHeight > 0
  }, null, { timeout: 10000 })
  const photoDimensions = await photo.evaluate((image) => ({ width: image.naturalWidth, height: image.naturalHeight }))
  assert.ok(photoDimensions.width > 0 && photoDimensions.height > 0, 'the local seed thumbnail must decode as an image')

  stage = 'open the read-only photo dialog from its thumbnail'
  await photoButton.click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor({ timeout: 10000 })
  const photoDialog = page.locator('[data-slot="dialog-content"]')
  const enlarged = photoDialog.locator('img[src^="blob:"]').first()
  await enlarged.waitFor({ timeout: 10000 })
  await page.waitForFunction(() => {
    const image = document.querySelector('[role="dialog"] img[src^="blob:"]')
    return image instanceof HTMLImageElement && image.naturalWidth > 0 && image.naturalHeight > 0
  }, null, { timeout: 10000 })
  const enlargedPhoto = await enlarged.evaluate((image) => ({ src: image.getAttribute('src'), width: image.naturalWidth, height: image.naturalHeight }))
  assert.match(enlargedPhoto.src ?? '', /^blob:/, 'the dialog image must use a local blob URL')
  assert.ok(enlargedPhoto.width > 0 && enlargedPhoto.height > 0, 'the enlarged seed photo must decode locally')
  const captionField = photoDialog.locator('input[aria-label="Caption"]')
  const selectedCaption = await captionField.inputValue()
  assert.equal(selectedCaption, selectedPhoto.caption, 'the second selected photo must open in the dialog')
  await photoDialog.locator('button[title="Full screen"]').click()
  const fullscreenImage = page.locator('.yarl__portal_open .yarl__slide_image[src^="blob:"]')
  await fullscreenImage.waitFor({ timeout: 10000 })
  await page.waitForFunction(() => {
    const image = document.querySelector('.yarl__portal_open .yarl__slide_image[src^="blob:"]')
    return image instanceof HTMLImageElement && image.naturalWidth > 0 && image.naturalHeight > 0
  }, null, { timeout: 10000 })
  assert.equal(await captionField.inputValue(), selectedPhoto.caption, 'opening fullscreen must not reset the selected photo to the first item')
  await page.locator('.yarl__portal_open button[aria-label="Close"]').click()
  await page.waitForFunction(() => !document.querySelector('.yarl__portal_open'))
  assert.equal(await captionField.inputValue(), selectedPhoto.caption, 'closing fullscreen must keep the selected photo open in the dialog')
  assert.equal(await photoDialog.locator('button[title="Delete"]').count(), 0, 'the read-only preview must not offer photo or tag deletion')
  assert.equal(await photoDialog.locator('input:not([readonly])').count(), 0, 'the read-only preview must not offer photo metadata editing')
  await photoDialog.locator('button[title="Close"]').click()
  await dialog.waitFor({ state: 'hidden', timeout: 10000 })

  stage = 'reject the same invalid photo twice and reset the input'
  const fileInput = page.locator('input[type="file"]').last()
  const invalidFile = { name: 'not-a-photo.png', mimeType: 'image/png', buffer: Buffer.from([1, 2, 3, 4]) }
  let priorUploads = await page.evaluate(() => window.__demoMediaUploads.length)
  await fileInput.setInputFiles(invalidFile)
  await page.waitForFunction((length) => window.__demoMediaUploads.length === length + 1 && window.__demoMediaUploads.at(-1).responded, priorUploads, { timeout: 10000 })
  let invalidObservation = await page.evaluate(() => window.__demoMediaUploads.at(-1))
  assert.ok(invalidObservation.failed && invalidObservation.status === 400, 'a fully invalid upload must fail through the local worker')
  assert.equal(await fileInput.inputValue(), '', 'the input must clear after a complete refusal')
  await page.getByRole('alert').filter({ hasText: 'That did not work. Check the connection and try again.' }).waitFor({ timeout: 10000 })
  priorUploads++
  await fileInput.setInputFiles(invalidFile)
  await page.waitForFunction((length) => window.__demoMediaUploads.length === length + 1 && window.__demoMediaUploads.at(-1).responded, priorUploads, { timeout: 10000 })
  invalidObservation = await page.evaluate(() => window.__demoMediaUploads.at(-1))
  assert.ok(invalidObservation.failed && invalidObservation.status === 400, 'choosing the same refused file again must submit and fail again')
  assert.equal(await fileInput.inputValue(), '', 'the input must clear after the repeated refusal')
  assert.deepEqual((await page.evaluate(() => window.__demoPersonMedia.map((entry) => entry.id))).sort(), photos.map((entry) => entry.id).sort(), 'complete upload failures must add no media rows')
  assert.equal(unexpected.some((entry) => entry.startsWith('page error:')), false, 'failed uploads must not produce unhandled page errors')

  stage = 'upload a valid photo before an invalid one and report the partial save'
  const uploadPng = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(11, 7)
    const context = canvas.getContext('2d')
    context.fillStyle = '#743c9b'
    context.fillRect(0, 0, 11, 7)
    return Array.from(new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()))
  })
  priorUploads = await page.evaluate(() => window.__demoMediaUploads.length)
  await fileInput.setInputFiles([
    { name: 'browser-upload.png', mimeType: 'image/png', buffer: Buffer.from(uploadPng) },
    { name: 'not-a-photo.png', mimeType: 'image/png', buffer: Buffer.from([1, 2, 3, 4]) },
  ])
  await page.waitForFunction((length) => window.__demoMediaUploads.length === length + 2 && window.__demoMediaUploads.slice(length).every((entry) => entry.responded), priorUploads, { timeout: 15000 })
  const uploadResults = await page.evaluate((length) => window.__demoMediaUploads.slice(length), priorUploads)
  const uploadResult = uploadResults.find((entry) => entry.name === 'browser-upload.png')
  const invalidResult = uploadResults.find((entry) => entry.name === 'not-a-photo.png')
  assert.ok(uploadResult && !uploadResult.failed && uploadResult.result?.kind === 'image', `photo upload must commit through the worker: ${JSON.stringify(uploadResults)}`)
  assert.ok(invalidResult?.failed && invalidResult.status === 400, 'the invalid second file must fail without undoing the saved first file')
  await page.waitForFunction((id) => window.__demoPersonMedia?.some((entry) => entry.id === id), uploadResult.result.id, { timeout: 10000 })
  const afterPartialSave = await page.evaluate(() => window.__demoPersonMedia.map((entry) => entry.id))
  assert.deepEqual(afterPartialSave.filter((id) => !photos.some((photo) => photo.id === id)), [uploadResult.result.id], 'the valid file must be saved exactly once and the invalid file must add no row')
  await page.getByRole('alert').filter({ hasText: 'Some photos were saved, but one or more selected files could not be uploaded.' }).waitFor({ timeout: 10000 })
  assert.equal(await page.locator('input[type="file"]').last().inputValue(), '', 'the input must reset after a partial upload so the same selection can be retried')
  assert.equal(await page.getByRole('dialog').count(), 0, 'partial success must leave the gallery and warning visible instead of covering them with a photo dialog')
  await page.waitForFunction(() => {
    const image = Array.from(document.querySelectorAll('div.grid.grid-cols-3 img[src^="blob:"]')).find((item) => item.getAttribute('alt') === 'browser-upload.png')
    return image instanceof HTMLImageElement && image.naturalWidth === 11 && image.naturalHeight === 7
  }, null, { timeout: 10000 })
  assert.equal((await page.evaluate((length) => window.__demoMediaUploads.length, priorUploads)), priorUploads + 2, 'the already-saved photo must not be submitted again')

  stage = 'stop a batch on an unknown result, refresh the first save, and skip the sentinel'
  await page.evaluate(() => { window.__demoFailUploadName = 'simulated-unknown.png' })
  const beforeUnknownBatch = await page.evaluate(() => window.__demoMediaUploads.length)
  await fileInput.setInputFiles([
    { name: 'before-unknown.png', mimeType: 'image/png', buffer: Buffer.from(uploadPng) },
    { name: 'simulated-unknown.png', mimeType: 'image/png', buffer: Buffer.from(uploadPng) },
    { name: 'must-not-send.png', mimeType: 'image/png', buffer: Buffer.from(uploadPng) },
  ])
  await page.waitForFunction((length) => window.__demoMediaUploads.length === length + 2 && window.__demoMediaUploads.slice(length).every((entry) => entry.responded), beforeUnknownBatch, { timeout: 15000 })
  const unknownBatch = await page.evaluate((length) => window.__demoMediaUploads.slice(length), beforeUnknownBatch)
  assert.equal(unknownBatch[0].name, 'before-unknown.png')
  assert.ok(!unknownBatch[0].failed && unknownBatch[0].result?.kind === 'image', 'the first photo must commit before the injected unknown result')
  assert.equal(unknownBatch[1].name, 'simulated-unknown.png')
  assert.ok(unknownBatch[1].failed && unknownBatch[1].status === 503, 'the injected unknown result must reach the UI as a 503')
  assert.ok(!unknownBatch.some((entry) => entry.name === 'must-not-send.png'), 'the batch must stop without submitting the sentinel file')
  await page.getByRole('alert').filter({ hasText: 'A photo may have been saved, but confirmation failed. Check the gallery before trying again.' }).waitFor({ timeout: 10000 })
  assert.equal(await fileInput.inputValue(), '', 'the input must clear after an unknown result')
  await page.waitForFunction((id) => window.__demoPersonMedia?.some((entry) => entry.id === id), unknownBatch[0].result.id, { timeout: 10000 })
  const afterUnknown = await page.evaluate(() => window.__demoPersonMedia.map((entry) => entry.id))
  assert.equal(afterUnknown.filter((id) => id === unknownBatch[0].result.id).length, 1, 'query refresh must show the first committed photo exactly once')
  assert.equal((await page.evaluate((length) => window.__demoMediaUploads.length, beforeUnknownBatch)), beforeUnknownBatch + 2, 'no upload is automatically retried after the unknown result')

  stage = 'reload and verify the uploaded photo is still local'
  await page.reload()
  await page.locator('.pcard').first().waitFor({ timeout: 20000 })
  await page.getByRole('tab', { name: 'Photos' }).click()
  await page.waitForFunction((id) => window.__demoPersonMedia?.some((entry) => entry.id === id), uploadResult.result.id, { timeout: 10000 })
  const reloadedPhoto = page.getByRole('img', { name: 'browser-upload.png' }).first()
  await reloadedPhoto.waitFor({ timeout: 10000 })
  await page.waitForFunction(() => {
    const image = Array.from(document.querySelectorAll('img[src^="blob:"]')).find((item) => item.getAttribute('alt') === 'browser-upload.png')
    return image instanceof HTMLImageElement && image.naturalWidth === 11 && image.naturalHeight === 7
  }, null, { timeout: 10000 })

  stage = 'verify offline network boundary'
  assert.deepEqual(apiRequests, [], 'the static preview must not request a server API')
  assert.deepEqual(externalRequests, [], 'the static preview must not request an external origin')
  assert.deepEqual(unexpected, [], 'the static preview must not call the server API or miss assets')
  console.log('PASS: static demo saves a biography and uploaded photo across reloads without API or external requests')
} catch (error) {
  if (page && !pageWritesAtSave.length) {
    pageWritesAtSave = await page.evaluate(() => window.__demoPageWrites?.map(({ path, contentIncluded, bodyIncluded, responded, failed, status, error }) => ({ path, contentIncluded, bodyIncluded, responded, failed, status, error })) ?? []).catch(() => [])
  }
  const mediaReads = await page?.evaluate(() => window.__demoMediaReads?.map(({ filename, responded, failed, status, bytes, error }) => ({ filename, responded, failed, status, bytes, error })) ?? []).catch(() => [])
  const uiDiagnostics = await page?.evaluate(() => ({
    uploads: window.__demoMediaUploads?.map(({ name, responded, failed, status, result, error }) => ({ name, responded, failed, status, id: result?.id ?? null, error })) ?? [],
    messages: Array.from(document.querySelectorAll('[role="alert"], [role="status"]')).map((element) => element.textContent),
    reads: window.__demoPageReads, editor: document.querySelector('.bn-editor')?.innerText,
    buttons: Array.from(document.querySelectorAll('button')).map(el => el.getAttribute('aria-label') || el.textContent?.trim()).filter(Boolean),
  })).catch(() => null)
  console.error(`FAIL at ${stage}; page writes: ${JSON.stringify(pageWritesAtSave)}; media reads: ${JSON.stringify(mediaReads)}; ui: ${JSON.stringify(uiDiagnostics)}; server API requests: ${apiRequests.length}; external requests: ${externalRequests.length}; other unexpected requests/errors: ${unexpected.length}`)
  throw error
} finally {
  await browser?.close()
  await host.close()
  await rm(profile, { recursive: true, force: true })
}
