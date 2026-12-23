// Every export says what it is doing: progress within 300 ms of the press, a count that moves, Cancel that stops it, the
// file's name and size at the end, the reason and another try when it fails. Pictures and PDFs are drawn in a worker, or on
// the page when there is none to be had (no connection included). Run on the demo family and on about a thousand people.
import { browser, finish, ok, open, O, SHOTS, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'
import { FULL_OFFLINE } from '../../lib/offline-flags.ts'
import { mkdirSync, statSync } from 'node:fs'
import path from 'node:path'

const out = path.join(SHOTS, 'export-progress')
mkdirSync(out, { recursive: true })
const br = await browser()
const BIG = await (await fetch(`${O}/api/v1/graph`, { headers: { cookie: process.env.FG_COOKIE } })).json().then((g) => g.persons.length > 500)
const WORKER = /turbopack-worker/
const shot = (page, name) => page.screenshot({ path: path.join(out, `${BIG ? '1000-' : ''}${name}.png`) })

/** What the panel said after the next press: when it appeared, the counts it showed, and the longest wait between frames. */
const arm = (page) => page.evaluate(() => {
  const w = (window.__x = { pressed: 0, shown: 0, counts: [], now: [], gap: 0, over: 0, last: 0, stop: false })
  addEventListener('click', () => { w.pressed ||= performance.now() }, { capture: true, once: true })
  const read = () => {
    const el = document.querySelector('[data-export=running]')
    if (!el) return
    w.shown ||= performance.now()
    const count = el.querySelector('[data-export-count]')?.textContent, now = el.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')
    if (count && w.counts.at(-1) !== count) w.counts.push(count)
    if (now && w.now.at(-1) !== Number(now)) w.now.push(Number(now))
  }
  w.observer?.disconnect()
  w.observer = new MutationObserver(read)
  w.observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
  const frame = (t) => { if (document.querySelector('[data-export=running]')) { if (w.last) { w.gap = Math.max(w.gap, t - w.last); if (t - w.last > 50) w.over++ } w.last = t } else w.last = 0; if (!w.stop) requestAnimationFrame(frame) }
  requestAnimationFrame(frame)
})
const seen = (page) => page.evaluate(() => { const w = window.__x; w.stop = true; return { after: w.shown ? Math.round(w.shown - w.pressed) : null, counts: w.counts, now: w.now, gap: Math.round(w.gap), over: w.over } })
// A page of settings holds a panel for each download: `id` says which one is asked about.
const panel = (id, s) => `[data-export${s ? `=${s}` : ''}]${id ? `[data-export-for=${id}]` : ''}`
const state = (page, s, id, timeout = 90_000) => page.locator(panel(id, s)).waitFor({ timeout })
const said = (page, id) => page.locator(`${panel(id)} [data-export-say]`).innerText()
const downloads = (page) => { const list = []; page.on('download', (d) => list.push(d)); return list }
const noSideways = (page) => page.evaluate(() => [...document.querySelectorAll('[role=dialog], [data-export]')].every((el) => el.scrollWidth <= el.clientWidth + 1))

async function app(size) {
  const { page, ctx, errors } = await open(br, size, { lang: 'en' })
  await page.goto(O)
  await page.locator('.pcard').first().waitFor({ timeout: 120_000 })
  await sleep(1500)
  return { page, ctx, errors }
}
// By name: on a phone the "More" menu it is opened from is a dialog too, and may still be closing.
const dialog = (page) => page.getByRole('dialog', { name: /^(Print or picture|Settings)$/ })
const segment = async (page, group, name) => { await dialog(page).getByRole('radiogroup', { name: group, exact: true }).getByRole('radio', { name, exact: true }).click(); await sleep(200) }
async function printing(page, mode) {
  const launch = page.getByRole('button', { name: 'Print or picture' }).first()
  if (!(await launch.isVisible())) await page.getByRole('button', { name: 'More', exact: true }).click()
  await launch.click()
  await dialog(page).waitFor()
  await segment(page, 'How to save', mode)
  if (mode === 'One sheet') await segment(page, 'File type', 'PDF')
  if (mode === 'Picture') await segment(page, 'Image format', 'PNG')
  await sleep(500)
}
const button = (page, id) => page.locator(`[data-export-button=${id}]`)
async function settings(page, section) {
  const launch = page.getByRole('button', { name: 'Settings', exact: true }).first()
  if (!(await launch.isVisible())) await page.getByRole('button', { name: 'More', exact: true }).click()
  await launch.click()
  await dialog(page).getByRole('button', { name: section, exact: true }).click()
}
/** A line of `kbps` kilobytes a second for this page. */
async function line(ctx, page, kbps) {
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: kbps * 1024, uploadThroughput: 50 * 1024 })
  return () => cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
}
async function file(download, name) {
  const to = path.join(out, `${BIG ? '1000-' : ''}${name}`)
  await download.saveAs(to)
  return statSync(to).size
}
// The count of frames over 50 ms moves with the machine's load, so it is printed; what fails the check is a freeze.
const quick = (name, x) => ok(`${name}: progress within 300 ms of the press`, x.after !== null && x.after <= 300, `${x.after} ms`)
const smooth = (name, x) => ok(`${name}: the page keeps drawing while it works (longest wait ${x.gap} ms, ${x.over} over 50 ms)`, x.gap <= 250)

// --- PDF: progress, a moving count, success, then Cancel and again.
for (const [name, size] of BIG ? [['desktop', { width: 1440, height: 900 }]] : [['desktop', { width: 1440, height: 900 }], ['ipad', { width: 820, height: 1180 }], ['phone', { width: 390, height: 844 }]]) {
  const { page, ctx, errors } = await app(size)
  await printing(page, 'One sheet')
  const got = downloads(page)
  await arm(page)
  const wait = page.waitForEvent('download', { timeout: 120_000 })
  await button(page, 'file').click()
  const download = await wait
  await state(page, 'done')
  const x = await seen(page)
  quick(`pdf ${name}`, x)
  smooth(`pdf ${name}`, x)
  if (BIG) ok(`pdf ${name}: the count moves`, x.counts.length >= 5 && x.now.length >= 5, `${x.counts.length} counts`)
  const bytes = await file(download, `one-${name}.pdf`)
  ok(`pdf ${name}: ends with the file's name and size`, /File ready: .+\.pdf · [\d.,]+ (KB|MB)/.test(await said(page)) && bytes > 10_000, await said(page))
  ok(`pdf ${name}: no sideways scroll`, await noSideways(page))
  await shot(page, `pdf-done-${name}`)

  // Cancel: the drawing is held before it starts (its worker's code does not come), so the small family has something to stop.
  let held = true
  await page.route(WORKER, async (r) => { while (held) await sleep(100); await r.continue().catch(() => {}) })
  got.length = 0
  await button(page, 'file').focus()
  await page.keyboard.press('Enter')
  await state(page, 'running')
  ok(`pdf ${name}: the button says it is preparing, takes no second press and keeps the focus`, await button(page, 'file').evaluate((el) => el.getAttribute('aria-disabled') === 'true' && el === document.activeElement && /Preparing/.test(el.textContent)))
  await button(page, 'file').click({ force: true })
  await page.locator('[data-export-cancel]').waitFor()
  await shot(page, `pdf-running-${name}`)
  await page.locator('[data-export-cancel]').click()
  await state(page, 'cancelled')
  held = false
  await sleep(1500)
  ok(`pdf ${name}: Cancel stops it: no file, the focus back on the button`, got.length === 0 && (await button(page, 'file').evaluate((el) => el === document.activeElement && !el.hasAttribute('aria-disabled'))), `${got.length} files`)
  await page.unroute(WORKER)
  const again = page.waitForEvent('download', { timeout: 120_000 })
  await button(page, 'file').click()
  await again
  await sleep(500)
  ok(`pdf ${name}: and the next press makes one file`, got.length === 1, `${got.length}`)
  ok(`pdf ${name}: no page errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// --- Taped sheets and SVG.
{
  const { page, ctx } = await app({ width: 1440, height: 900 })
  await printing(page, 'Sheets')
  for (const [what, ext, prepare] of [['sheets', 'pdf', null], ['svg', 'svg', async () => { await segment(page, 'How to save', 'One sheet'); await segment(page, 'File type', 'SVG') }]]) {
    await prepare?.()
    await arm(page)
    const wait = page.waitForEvent('download', { timeout: 120_000 })
    await button(page, 'file').click()
    const download = await wait
    await state(page, 'done')
    const x = await seen(page)
    quick(what, x)
    smooth(what, x)
    ok(`${what}: a real file`, (await file(download, `${what}.${ext}`)) > 10_000 && download.suggestedFilename().endsWith(ext), download.suggestedFilename())
  }
  await ctx.close()
}

// --- The picture.
for (const [name, size] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const { page, ctx, errors } = await app(size)
  await printing(page, 'Picture')
  await arm(page)
  if (BIG) {
    // A thousand people side by side are past what any canvas holds: said at once, not after drawing them.
    const started = Date.now()
    await button(page, 'picture').click()
    await state(page, 'failed')
    ok(`picture ${name}: too large is said at once, with the reason and another try`, Date.now() - started < 5000 && /too large for one picture/.test(await said(page)) && (await page.locator('[data-export-retry]').isVisible()), `${Date.now() - started} ms`)
    await shot(page, `picture-refused-${name}`)
    // One branch is small enough.
    await segment(page, 'What to include', "A person's branch"); await segment(page, 'Which way', 'Ancestors')
    const wait = page.waitForEvent('download', { timeout: 120_000 })
    await button(page, 'picture').click()
    await file(await wait, `branch-${name}.png`)
    await state(page, 'done')
    ok(`picture ${name}: a branch is saved`, /File ready: .+\.png/.test(await said(page)), await said(page))
  } else {
    const wait = page.waitForEvent('download')
    await button(page, 'picture').click()
    const download = await wait
    await state(page, 'done')
    const x = await seen(page)
    quick(`picture ${name}`, x)
    smooth(`picture ${name}`, x)
    ok(`picture ${name}: a real PNG, named and sized`, (await file(download, `picture-${name}.png`)) > 100_000 && /File ready: .+\.png · [\d.,]+ (KB|MB)/.test(await said(page)), await said(page))
    ok(`picture ${name}: no sideways scroll`, await noSideways(page))
    await shot(page, `picture-done-${name}`)
  }
  ok(`picture ${name}: no page errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// --- Send: a share menu opens only soon after a tap, so after a long drawing the person is given the button again.
if (!BIG) {
  const { page, ctx } = await app({ width: 390, height: 844 })
  await ctx.addInitScript(() => {
    window.__shared = []
    navigator.canShare = () => true
    navigator.share = async ({ files }) => { window.__shared.push(files[0].name); if (window.__shared.length === 1) throw new DOMException('the tap was too long ago', 'NotAllowedError') }
  })
  await page.reload()
  await page.locator('.pcard').first().waitFor()
  await printing(page, 'Picture')
  await button(page, 'share').click()
  await state(page, 'done')
  await page.locator('[data-export-action]').click()
  const shared = await page.evaluate(() => window.__shared)
  ok('send: the picture is ready and one more tap shares it', shared.length === 2 && shared[1].endsWith('.png'), shared.join(' '))
  await shot(page, 'picture-send-phone')
  await ctx.close()
}

// --- Failure with the real reason, and another try. And a worker that will not come: the page draws it itself.
if (!BIG) {
  // Without the service worker's kept copy and without a worker, the font is asked of the server by the page itself.
  const ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', serviceWorkers: 'block' })
  await ctx.addCookies([...cookiesFor(O, process.env.FG_COOKIE), { name: 'folkbranch-lang', value: 'en', url: O }])
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage()
  await ctx.route(WORKER, (r) => r.abort('failed'))
  await ctx.route('**/fonts/GolosText-Regular.ttf', (r) => r.fulfill({ status: 500, body: '' }))
  await page.goto(O)
  await page.locator('.pcard').first().waitFor({ timeout: 120_000 })
  await printing(page, 'One sheet')
  await button(page, 'file').click()
  await state(page, 'failed')
  ok('pdf: a font the server does not give is named as the reason', /GolosText/.test(await said(page)), await said(page))
  await shot(page, 'pdf-failed')
  await ctx.unroute('**/fonts/GolosText-Regular.ttf')
  const wait = page.waitForEvent('download')
  await page.locator('[data-export-retry]').click()
  await wait
  await state(page, 'done')
  ok('pdf: Try again makes the file', true)
  await ctx.close()

  const bare = await app({ width: 1440, height: 900 })
  let refused = 0
  await bare.page.route(WORKER, (r) => { refused++; return r.abort('failed') })
  await printing(bare.page, 'Picture')
  const got = bare.page.waitForEvent('download')
  await button(bare.page, 'picture').click()
  const bytes = await file(await got, 'picture-no-worker.png')
  ok('no worker: the picture is drawn on the page', refused > 0 && bytes > 100_000, `${refused} refused, ${bytes} bytes`)
  await bare.ctx.close()
}

// --- Without a connection, once the app has prepared itself for that (part of FULL_OFFLINE, lib/offline-flags.ts).
if (!BIG && !FULL_OFFLINE) console.log('skipped: saving without a connection (FULL_OFFLINE is off)')
if (!BIG && FULL_OFFLINE) {
  const { page, ctx, errors } = await app({ width: 1440, height: 900 })
  // The service worker takes the page over, then preparation runs; it is done when the line has been quiet for a while.
  await page.reload()
  await page.locator('.pcard').first().waitFor()
  let last = Date.now()
  page.on('request', () => { last = Date.now() })
  await sleep(6000)
  for (let i = 0; i < 120 && Date.now() - last < 5000; i++) await sleep(500)
  await ctx.setOffline(true)
  await printing(page, 'One sheet')
  for (const [what, id, prepare] of [['pdf', 'file', null], ['picture', 'picture', async () => { await segment(page, 'How to save', 'Picture'); await segment(page, 'Image format', 'PNG') }]]) {
    await prepare?.()
    const wait = page.waitForEvent('download', { timeout: 60_000 }).catch(() => null)
    await button(page, id).click()
    const download = await wait
    ok(`offline: the ${what} is still made`, !!download && (await file(download, `offline-${what}`)) > 10_000, download ? download.suggestedFilename() : await said(page))
  }
  ok('offline: no page errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// --- Files the server makes: GEDCOM on a slow line, its failures; the full copy and Cancel; the file for relatives.
{
  const { page, ctx, errors } = await app({ width: 1440, height: 900 })
  await settings(page, 'Data and backups')
  const fast = await line(ctx, page, BIG ? 60 : 12)
  await arm(page)
  let wait = page.waitForEvent('download', { timeout: 120_000 })
  await button(page, 'gedcom').click()
  await page.locator('[data-export=running] [data-export-count]').waitFor({ timeout: 30_000 })
  await shot(page, 'gedcom-running')
  let download = await wait
  await state(page, 'done', 'gedcom')
  let x = await seen(page)
  quick('gedcom, slow line', x)
  ok('gedcom, slow line: the bytes that have come, of the size the server said, moving', x.now.length >= 3 && x.counts.some((c) => / of /.test(c)), `${x.counts.slice(0, 4).join(' | ')} …`)
  ok('gedcom: named and sized', /File ready: family-5\.5\.1\.ged · /.test(await said(page, 'gedcom')) && (await file(download, 'family.ged')) > 1000, await said(page, 'gedcom'))
  await fast()

  await page.route('**/api/v1/gedcom/export**', (r) => r.fulfill({ status: 507, json: { error: 'the server disk is full' } }))
  await button(page, 'gedcom').click()
  await state(page, 'failed', 'gedcom')
  ok('gedcom: the server\'s own reason', /the server disk is full/.test(await said(page, 'gedcom')), await said(page, 'gedcom'))
  await shot(page, 'gedcom-failed')
  await page.unroute('**/api/v1/gedcom/export**')
  wait = page.waitForEvent('download')
  await page.locator(`${panel('gedcom')} [data-export-retry]`).click()
  await wait
  await state(page, 'done', 'gedcom')
  ok('gedcom: Try again downloads it', true)

  await ctx.setOffline(true)
  await button(page, 'gedcom').click()
  await state(page, 'failed', 'gedcom')
  ok('gedcom offline: says there is no connection', /No connection to the server/.test(await said(page, 'gedcom')), await said(page, 'gedcom'))
  await ctx.setOffline(false)

  const slow = await line(ctx, page, 200)
  const got = downloads(page)
  await arm(page)
  await button(page, 'archive').click()
  await page.locator(`${panel('archive', 'running')} [data-export-count]`).waitFor({ timeout: 30_000 })
  await sleep(1200)
  await shot(page, 'archive-running')
  await page.locator(`${panel('archive', 'running')} [data-export-cancel]`).click()
  await state(page, 'cancelled', 'archive')
  x = await seen(page)
  quick('full copy, slow line', x)
  ok('full copy: the bytes move against "about" the size', x.counts.some((c) => /of about/.test(c)), x.counts.slice(-2).join(' | '))
  await sleep(1000)
  ok('full copy: Cancel: no file', got.length === 0, `${got.length}`)
  await slow()
  wait = page.waitForEvent('download', { timeout: 60_000 })
  await button(page, 'archive').click()
  download = await wait
  await state(page, 'done', 'archive')
  ok('full copy: and the next one is made at once, the server let the cancelled one go', /File ready: folkbranch-archive-.+\.zip/.test(await said(page, 'archive')) && (await file(download, 'archive.zip')) > 1000, await said(page, 'archive'))

  // Closing the settings does not stop a download; opened again, they show where it got to.
  const again = await line(ctx, page, 1000)
  wait = page.waitForEvent('download', { timeout: 60_000 })
  await button(page, 'archive').click()
  await page.locator(panel('archive', 'running')).waitFor()
  await page.keyboard.press('Escape')
  await dialog(page).waitFor({ state: 'detached' })
  download = await wait
  await settings(page, 'Data and backups')
  await state(page, 'done', 'archive')
  ok('full copy: goes on with the settings closed, and they show it when opened again', (await file(download, 'archive-closed.zip')) > 1000)
  await again()

  const copy = button(page, 'server-copy')
  if (await copy.count()) {
    await copy.click()
    await state(page, 'done', 'server-copy')
    ok('copy on the server: says it was made', /Copy made on the server/.test(await said(page, 'server-copy')), await said(page, 'server-copy'))
  }
  ok('files: no page errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

{
  const { page, ctx, errors } = await app({ width: 390, height: 844 })
  await settings(page, 'Users and access')
  await arm(page)
  const wait = page.waitForEvent('download', { timeout: 120_000 })
  await button(page, 'family-file').click()
  const download = await wait
  await state(page, 'done')
  quick('file for relatives, phone', await seen(page))
  ok('file for relatives: named, sized, and what is in it', /File ready: .+\.html/.test(await said(page)) && /People: \d+/.test(await page.locator('[data-export=done]').innerText()) && (await file(download, 'relatives.html')) > 10_000)
  ok('file for relatives: no sideways scroll', await noSideways(page))
  await shot(page, 'family-file-done-phone')
  ok('file for relatives: no page errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// --- A card's sheet: its window says it is working, not blank.
if (!BIG) {
  const { page, ctx } = await app({ width: 1440, height: 900 })
  await page.evaluate(() => [...document.querySelectorAll('.pcard .card-main')].find((c) => { const r = c.getBoundingClientRect(); return c.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }).click())
  await page.locator('aside.panel').waitFor()
  let held = true
  await ctx.route('**/api/v1/persons/*/stories', async (r) => { while (held) await sleep(100); await r.continue() })
  await page.locator('aside.panel header').getByRole('button', { name: 'More', exact: true }).click()
  const opened = ctx.waitForEvent('page')
  await page.getByRole('menuitem', { name: /print/i }).click()
  const sheet = await opened
  await sheet.getByRole('status').waitFor({ timeout: 10_000 })
  ok('card sheet: the new window says it is preparing, with Cancel', /Preparing the sheet|Loading pages/.test(await sheet.getByRole('status').innerText()) && (await sheet.getByRole('button', { name: 'Cancel' }).isVisible()))
  await shot(sheet, 'sheet-preparing')
  held = false
  await sheet.getByRole('button', { name: 'Print or save as PDF' }).waitFor({ timeout: 30_000 })
  ok('card sheet: then the sheet itself', true)
  await ctx.close()
}

// --- Loading a file: the same panel while the people go in.
if (!BIG) {
  const { page, ctx, errors } = await app({ width: 1440, height: 900 })
  await settings(page, 'Data and backups')
  await dialog(page).getByRole('button', { name: 'Choose a file' }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /Drop files here/ }).click()
  await (await chooser).setFiles({ name: 'two.ged', mimeType: 'text/plain', buffer: Buffer.from('0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME Ada /Progress/\n1 SEX F\n0 @I2@ INDI\n1 NAME Ben /Progress/\n1 SEX M\n0 TRLR') })
  await button(page, 'import').waitFor()
  let held = true
  await page.route('**/api/v1/gedcom/import**', async (r) => { while (held) await sleep(100); await r.continue() })
  await button(page, 'import').click()
  await state(page, 'running', 'import')
  ok('import: the panel says people are going in, and offers no Cancel it cannot keep', /Adding people/.test(await said(page, 'import')) && (await page.locator('[data-export-cancel]').count()) === 0)
  await shot(page, 'import-running')
  held = false
  await page.getByText('Import finished').waitFor({ timeout: 30_000 })
  ok('import: done', true)
  ok('import: no page errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

await br.close()
finish()
