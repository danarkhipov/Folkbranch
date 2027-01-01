// Photos on a bad line: lists never claim to be empty while they load or cannot; the viewer opens at the photo's size with
// a way out and a retry; an upload shows how far it is, can be stopped, and is not called "not saved" while there is a
// connection; portraits lost offline come back.
import sharp from 'sharp'
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const graph = await (await fetch(`${O}/api/v1/graph`, { headers: { cookie: COOKIE, origin: O } })).json()
const id = graph.persons.find((p) => !p.hidden).id
const photo = (n) => sharp({ create: { width: 1800, height: 1350, channels: 3, background: { r: 60 + n * 40, g: 90, b: 120 } } }).jpeg({ quality: 80 }).toBuffer()
for (let n = 0; n < 2; n++) {
  const form = new FormData()
  form.set('file', new Blob([await photo(n)], { type: 'image/jpeg' }), `bad-line-${n}.jpg`)
  form.set('personId', id)
  const r = await fetch(`${O}/api/v1/media`, { method: 'POST', headers: { cookie: COOKIE, origin: O }, body: form })
  if (!r.ok) throw new Error(`media ${r.status}`)
}

const br = await browser()
const card = async () => {
  const s = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  await s.ctx.route('**/sw.js', (r) => r.abort())
  await s.page.goto(`${O}/?p=${id}`)
  await s.page.locator('aside.panel').waitFor({ timeout: 30000 })
  return s
}
const tab = (page, name) => page.locator('aside.panel').getByRole('tab', { name, exact: true }).click()
const thumbs = (page) => page.locator('aside.panel button:has(img[data-thumb])')
/** The test's own large photos, not the small portraits the demo family has. */
const mine = (page, n) => page.locator(`aside.panel button[aria-label="bad-line-${n}.jpg"]`)
const names = (page) => thumbs(page).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))

// Lists: held back, then refused. Never "add the first photo".
{
  const { page, ctx } = await card()
  let mode = 'hold'
  let release
  const held = new Promise((r) => { release = r })
  await page.route(/\/api\/v1\/persons\/[^/]+\/(media|stories)$/, async (r) => { if (mode === 'hold') await held; return mode === 'cut' ? r.abort('connectionreset') : r.continue() })
  await tab(page, 'Photos')
  await sleep(800)
  const loading = await page.evaluate(() => ({ skeleton: !!document.querySelector('aside.panel [data-skeleton]'), empty: /Add the first photo/.test(document.querySelector('aside.panel').innerText) }))
  ok('photos loading: placeholders, not "add the first photo"', loading.skeleton && !loading.empty, JSON.stringify(loading))
  mode = 'pass'; release()
  await thumbs(page).first().waitFor()
  await ctx.setOffline(true)
  await tab(page, 'Stories')
  await page.locator('aside.panel [data-no-answer]').waitFor({ timeout: 15000 })
  const off = await page.evaluate(() => document.querySelector('aside.panel').innerText)
  ok('stories offline: says it did not load, not "no stories yet"', !/No stories yet/.test(off) && /did not load/.test(off))
  await shot(page, 'slow-media-stories-offline')
  await ctx.setOffline(false)
  await page.locator('aside.panel [data-no-answer]').waitFor({ state: 'detached', timeout: 15000 })
  ok('stories back online: they come by themselves', true)
  await ctx.close()
}

// The viewer: the frame keeps one size, a way out is always there, a lost photo can be asked for again.
{
  const { page, ctx, errors } = await card()
  await tab(page, 'Photos')
  await thumbs(page).first().waitFor()
  await sleep(800)
  let mode = 'hold'
  let release
  const held = new Promise((r) => { release = r })
  await page.route(/\/api\/v1\/media\/[^/]+\/file\?size=medium/, async (r) => { if (mode === 'hold') await held; return mode === 'cut' ? r.abort('connectionreset') : r.continue() })
  await mine(page, 0).click()
  const stage = page.locator('.photo-stage')
  await stage.waitFor()
  await sleep(700)
  const before = await stage.boundingBox()
  ok('viewer loading: a loader and a close button', await page.locator('.photo-stage [aria-busy=true]').count() > 0 && await page.getByRole('dialog').getByRole('button', { name: 'Close' }).isVisible())
  await shot(page, 'slow-media-viewer-loading')
  mode = 'pass'; release()
  await page.waitForFunction(() => document.querySelector('.photo-stage img')?.naturalWidth > 0 && document.querySelector('.photo-stage')?.getAttribute('aria-busy') === 'false')
  const after = await stage.boundingBox()
  ok('viewer: the frame does not resize when the photo comes', before.width > 300 && Math.abs(before.width - after.width) < 2 && Math.abs(before.height - after.height) < 2, JSON.stringify({ before, after }))
  await page.keyboard.press('Escape')
  mode = 'cut'
  await mine(page, 1).click()
  await page.locator('[data-photo-lost]').waitFor({ timeout: 15000 })
  ok('viewer lost: says so, with retry and close', await page.locator('[data-photo-lost] button').isVisible() && await page.getByRole('dialog').getByRole('button', { name: 'Close' }).isVisible())
  await shot(page, 'slow-media-viewer-lost')
  mode = 'pass'
  await page.locator('[data-photo-lost] button').click()
  await page.waitForFunction(() => document.querySelector('.photo-stage img')?.naturalWidth > 0)
  ok('viewer: retry brings the photo', await page.locator('[data-photo-lost]').count() === 0)
  ok('viewer: no page errors', !errors.length, errors.join(' | '))
  await ctx.close()
}

// Upload on a slow line: a row with progress and Cancel, no "Not saved"; with the card closed the notice carries it.
{
  const { page, ctx } = await card()
  await tab(page, 'Photos')
  await thumbs(page).first().waitFor()
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 100, downloadThroughput: 500_000, uploadThroughput: 40_000 })
  const file = { name: 'big.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([await photo(3), Buffer.alloc(600_000, 7)]) }
  await page.locator('aside.panel [role=tabpanel] input[type=file]').first().setInputFiles(file)
  await page.locator('[data-upload]').waitFor()
  await sleep(4000)
  const during = await page.evaluate(() => ({ now: Number(document.querySelector('[data-upload] [role=progressbar]')?.getAttribute('aria-valuenow')), body: document.body.innerText }))
  ok('upload: progress moves', during.now > 0 && during.now < 100, String(during.now))
  ok('upload: not called "not saved" while there is a connection', !/Not saved/.test(during.body))
  await shot(page, 'slow-media-upload')
  await page.locator('aside.panel button[aria-label="Close"]').first().click()
  await page.getByText(/Uploading photo/).first().waitFor({ timeout: 10000 })
  ok('upload: with the card closed the notice carries it, with Cancel', await page.locator('[data-toast] button', { hasText: 'Cancel' }).count() === 1)
  await ctx.close()
}

// Cancel: the request is held before it reaches the server and never let through, so the press must be what ends it.
{
  const { page, ctx } = await card()
  await tab(page, 'Photos')
  await thumbs(page).first().waitFor()
  await sleep(800)
  const had = await names(page)
  let aborted = false
  page.on('requestfailed', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/v1/media')) aborted = true })
  await page.route('**/api/v1/media', (r) => { if (r.request().method() !== 'POST') return r.continue() })
  await page.locator('aside.panel [role=tabpanel] input[type=file]').first().setInputFiles({ name: 'never.jpg', mimeType: 'image/jpeg', buffer: await photo(2) })
  await page.locator('[data-upload] button', { hasText: 'Cancel' }).click()
  await page.locator('[data-upload]').waitFor({ state: 'detached', timeout: 5000 })
  await sleep(1500)
  ok('upload cancelled: the request itself is stopped', aborted)
  const toast = await page.locator('[data-toast]').allInnerTexts()
  ok('upload cancelled: the row goes, with no error notice', !toast.some((x) => /did not work|Not saved/.test(x)), toast.join(' | '))
  await page.reload()
  await tab(page, 'Photos')
  await thumbs(page).first().waitFor()
  await sleep(800)
  const has = await names(page)
  ok('upload cancelled: nothing was added', has.length === had.length && !has.includes('never.jpg'), `${had.join()} → ${has.join()}`)
  await ctx.close()
}

// A background upload must not replace an open photo or consume its unsaved caption.
{
  const { page, ctx } = await card()
  await tab(page, 'Photos')
  const target = mine(page, 1)
  const mediaId = await target.locator('img').getAttribute('data-id')
  let release
  const held = new Promise((resolve) => { release = resolve })
  await page.route('**/api/v1/media', async (route) => {
    if (route.request().method() === 'POST') await held
    await route.continue()
  })
  await page.locator('aside.panel [role=tabpanel] input[type=file]').first().setInputFiles({ name: 'late.jpg', mimeType: 'image/jpeg', buffer: await photo(2) })
  await page.locator('[data-upload]').waitFor()
  await target.click()
  const dialog = page.getByRole('dialog')
  const caption = dialog.getByLabel('Caption', { exact: true })
  await caption.fill('A picnic in the park')
  release()
  await page.locator('[data-toast]').filter({ hasText: 'Saved: 1. No preview: 0. Rejected: 0.' }).waitFor()
  ok('upload: the open photo retains its unsaved caption', await caption.inputValue() === 'A picnic in the park' && await dialog.getByText('bad-line-1.jpg', { exact: true }).count() === 1)
  await dialog.getByRole('button', { name: 'Next photo' }).click()
  await dialog.getByText('bad-line-1.jpg', { exact: true }).waitFor({ state: 'hidden' })
  const saved = await (await fetch(`${O}/api/v1/media/${mediaId}`, { headers: { cookie: COOKIE, origin: O } })).json()
  ok('upload: stepping saves the caption on the original photo', saved.caption === 'A picnic in the park')
  await ctx.close()
}

// Search: a screenful of people at first, the rest as the list is scrolled.
{
  const { page, ctx } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  await page.goto(O)
  await page.locator('.pcard').first().waitFor({ timeout: 30000 })
  await page.locator('button[aria-label="Search"]:visible, button[aria-label="Search people"]:visible').first().click()
  const items = page.locator('[role=dialog] [cmdk-item]')
  await items.first().waitFor()
  await sleep(300)
  const first = await items.count()
  for (let i = 0; i < 6; i++) { await page.locator('[role=dialog] [cmdk-list]').evaluate((l) => l.scrollTo(0, l.scrollHeight)); await sleep(300) }
  const all = await items.count()
  const people = graph.persons.filter((p) => !p.hidden).length
  ok('search lists 50 first, everyone on scrolling', first === 50 && all === people, `${first} → ${all} of ${people}`)
  await ctx.setOffline(true)
  await page.keyboard.type('Zzz')
  await page.locator('[role=dialog] [data-no-answer]').waitFor({ timeout: 15000 })
  ok('search offline: says it did not load, not "nobody found"', !/Nobody found/.test(await page.locator('[role=dialog]').innerText()))
  await ctx.close()
}

// Portraits lost while offline come back with the connection, without a reload. Since 1.12 a face on the chart is put there by the
// chart's own keeper (lib/chart-faces.ts): the quiet silhouette stays where the photo should be, and the keeper asks again by itself.
{
  const { page, ctx } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  await ctx.route('**/sw.js', (r) => r.abort())
  let cut = true, refused = 0
  // One by one or several at once (GET avatars).
  await page.route(/\/api\/v1\/(persons\/[^/]+\/avatar|avatars\?)/, (r) => { if (cut) { refused++; return r.abort('connectionreset') } return r.continue() })
  await page.goto(O)
  await page.locator('.pcard img').first().waitFor({ timeout: 30000 })
  const until = async (fn, ms) => { for (let t = 0; t < ms; t += 250) { if (await fn()) return true; await sleep(250) } return false }
  const count = () => page.evaluate(() => ({ silhouettes: document.querySelectorAll('.pcard .portrait-wait').length, photos: document.querySelectorAll('.pcard img.portrait-photo').length, broken: [...document.querySelectorAll('.pcard img')].filter((i) => i.complete && !i.naturalWidth).length }))
  await until(() => refused > 0, 20000)
  await sleep(1500)
  const down = await count()
  ok('portraits lost: a stand-in, no broken pictures', refused > 0 && down.silhouettes > 0 && down.photos === 0 && down.broken === 0, JSON.stringify({ refused, ...down }))
  cut = false
  await ctx.setOffline(true); await sleep(200); await ctx.setOffline(false)
  await until(async () => (await count()).photos > 0, 30000)
  const up = await count()
  ok('portraits back after the connection', up.photos > 0 && up.broken === 0, JSON.stringify(up))
  await ctx.close()
}

await br.close()
finish()
