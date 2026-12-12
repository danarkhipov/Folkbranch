// Saving in the page editor under failure. Each scenario has its own person and page; the saves of the page pass through a
// fault-injecting layer (tests/ui/lib.mjs: faults) that fails the Nth save with an aborted connection, a 500, a 503 with
// Retry-After, 401, 403, 404, 409, 413, 422, a hang, a lost answer, or an offline browser. What is checked each time: the text
// stays in the editor and in the local draft, the status says so, retries come by themselves and later, the newest text is what
// the server finally has, and permanent refusals stop retrying but keep the text.
import { browser, faults, finish, ok, open, O, COOKIE, shot, sleep, textOf } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
let n = 0
/** A person with one page holding `text`. */
const scenario = async (text = 'The first sentence.') => {
  const person = await api('persons', { person: { givenName: `Saver${++n}`, surname: 'Testing', sex: 'F', living: false, birthDate: '1900' } })
  const page = await api('pages', { personId: person.id, title: `Notes ${n}`, markdown: text })
  return { person, page, n }
}
const serverText = async (id) => textOf(JSON.parse((await api(`pages/${id}`)).content))
const br = await browser()
const view = async (size) => {
  const { page, ctx, errors } = await open(br, size)
  page.on('dialog', (d) => d.accept().catch(() => {}))
  return { page, ctx, errors }
}
const openPage = async (page, s) => {
  await page.goto(`${O}/?p=${s.person.id}`)
  await page.getByRole('tab', { name: 'Biography' }).click({ timeout: 60000 })
  await page.locator('aside.panel .bn-editor').first().waitFor({ timeout: 30000 })
  await sleep(500)
}
const editor = (page) => page.locator('aside.panel .bn-editor').first()
const typeEnd = async (page, text) => { await editor(page).click(); await page.keyboard.press(END); await page.keyboard.type(text) }
const shown = (page) => editor(page).innerText()
const status = (page) => page.locator('[data-save-status]').first()
const statusKind = (page) => page.locator('[data-save-status]').first().getAttribute('data-save-status').catch(() => null)
const draftOf = (page, id) => page.evaluate((k) => { try { return JSON.parse(localStorage.getItem(`page-draft:${k}`)) } catch { return null } }, id)
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(150) } return false }
/** The key that takes the caret to the end of the text: Cmd+Down on a Mac, Ctrl+End elsewhere. */
const END = process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End'
const WIDE = { width: 914, height: 900 }, PHONE = { width: 390, height: 844 }

// ---- 1. Failures keep the text, say so, retry with growing pauses, and the latest text lands once -----------------------
{
  const s = await scenario()
  const { page, errors } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  f.plan = ['abort', 500, 503]
  await typeEnd(page, ' Typed before the failure.')
  ok('1 a failed save: the text is still in the editor', (await shown(page)).includes('Typed before the failure.'))
  ok('1 the status says it is not saved yet, and retrying', await until(async () => (await statusKind(page)) === 'retrying', 5000), String(await statusKind(page)))
  ok('1 the retry has a button', await page.getByRole('button', { name: 'Retry now' }).isVisible())
  ok('1 the text is mirrored to a local draft', (await draftOf(page, s.page.id))?.content != null)
  await shot(page, 'editor-save-1-retrying-914')
  await typeEnd(page, ' And more, typed while it fails.')
  ok('1 it retries by itself and ends saved', await until(async () => (await serverText(s.page.id)).includes('And more, typed while it fails.'), 15000))
  const gaps = f.sent.slice(1, 4).map((x, i) => x.at - f.sent[i].at)
  ok('1 the pauses between tries grow (about 1 s, then 2 s)', gaps.length >= 2 && gaps[1] > gaps[0] * 1.3 && gaps[0] >= 700 && gaps[0] < 2500, JSON.stringify(gaps))
  ok('1 the draft is gone once the server has the text', await until(async () => (await draftOf(page, s.page.id)) === null, 4000))
  const last = f.texts().at(-1)
  ok('1 the last request carried the newest text', last.includes('And more, typed while it fails.') && last.includes('Typed before the failure'), JSON.stringify(f.texts()))
  ok('1 no page error', errors.length === 0, errors.join(' | '))
  await page.context().close()
}

// ---- 2. A save in flight: typing meanwhile is never lost nor overwritten by the older answer ---------------------------
{
  const s = await scenario()
  const { page } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  f.plan = [{ delay: 2000 }]
  await typeEnd(page, ' First part.')
  await until(() => f.sent.length >= 1, 4000)
  await typeEnd(page, ' Second part, typed while the first request is out.')
  await sleep(2600)
  ok('2 the editor still shows both parts after the older answer arrived', (await shown(page)).includes('First part.') && (await shown(page)).includes('Second part, typed while'))
  ok('2 the newest text is saved exactly after it', await until(async () => (await serverText(s.page.id)).includes('Second part'), 8000))
  ok('2 two requests, the second built on the first answer', f.sent.length === 2 && f.sent[1].body.baseUpdatedAt > f.sent[0].body.baseUpdatedAt, JSON.stringify(f.sent.map((x) => x.body.baseUpdatedAt)))
  await page.context().close()
}

// ---- 3. A lost answer: the retry is no false conflict -----------------------------------------------------------------
{
  const s = await scenario()
  const { page } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  f.plan = ['lost']
  await typeEnd(page, ' Saved, but the answer was lost.')
  ok('3 after a lost answer the retry ends saved, not in a conflict', await until(async () => (await page.locator('[data-save-status=conflict]').count()) === 0 && f.sent.length >= 2 && (await page.locator('[data-save-line]').innerText()).includes('Saved'), 12000), String(await statusKind(page)))
  ok('3 one history entry for it, not two', (await api('history?limit=20')).filter((h) => h.summary.includes(`Notes ${s.n}`)).length === 1)
  await page.context().close()
}

// ---- 4. Offline, then online: it resumes at once ---------------------------------------------------------------------
{
  const s = await scenario()
  const { page, ctx } = await view(WIDE)
  await openPage(page, s)
  await ctx.setOffline(true)
  await typeEnd(page, ' Written with no network.')
  ok('4 offline: the status is shown and the text stays', await until(async () => (await statusKind(page)) === 'retrying', 6000) && (await shown(page)).includes('no network'))
  await sleep(1500)
  await ctx.setOffline(false)
  const t0 = Date.now()
  ok('4 online again: saved without waiting out the pause', await until(async () => (await serverText(s.page.id)).includes('no network'), 3000), `${Date.now() - t0} ms`)
  await page.context().close()
}

// ---- 5. Permanent refusals stop retrying and keep the text ------------------------------------------------------------
for (const [code, words] of [[403, 'no longer edit'], [404, 'was deleted'], [413, 'too large'], [422, 'did not accept']]) {
  const s = await scenario()
  const { page } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  f.fallback = code
  await typeEnd(page, ` Kept after a ${code}.`)
  ok(`5 ${code}: the person is told why`, await until(async () => (await statusKind(page)) === 'rejected', 5000) && (await status(page).innerText()).includes(words), (await status(page).innerText().catch(() => '')).slice(0, 80))
  const count = f.sent.length
  await sleep(6000)
  ok(`5 ${code}: it does not retry by itself`, f.sent.length === count, `${count} -> ${f.sent.length}`)
  ok(`5 ${code}: the text stays in the editor and in the draft`, (await shown(page)).includes(`Kept after a ${code}`) && JSON.stringify(await draftOf(page, s.page.id)).includes(`Kept after a ${code}`))
  ok(`5 ${code}: there is a way to copy the text out`, await page.getByRole('button', { name: 'Copy text' }).isVisible() && await page.getByRole('button', { name: 'Markdown' }).isVisible() && await page.getByRole('button', { name: 'JSON' }).isVisible())
  if (code === 413) { await shot(page, 'editor-save-5-rejected-914'); await page.setViewportSize(PHONE); await sleep(400); await shot(page, 'editor-save-5-rejected-390') }
  await page.context().close()
}

// ---- 6. 401: sign in again without leaving; the draft is kept; saved when back -----------------------------------------
{
  const s = await scenario()
  const { page } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  f.fallback = 401
  await typeEnd(page, ' Written when the session ended.')
  ok('6 401: asks to sign in again, in place', await until(async () => (await statusKind(page)) === 'auth', 5000) && await page.getByRole('button', { name: 'Sign in again' }).isVisible())
  ok('6 401: the text and the draft are kept, and the page was not left', (await shown(page)).includes('session ended') && !!(await draftOf(page, s.page.id)) && page.url().includes(`p=${s.person.id}`))
  f.fallback = 'pass'
  await page.getByRole('button', { name: 'Retry now' }).click()
  ok('6 401: pressing Retry after signing in saves it', await until(async () => (await serverText(s.page.id)).includes('session ended'), 6000))
  await page.context().close()
}

// ---- 7. A 429 with Retry-After is honoured ---------------------------------------------------------------------------
{
  const s = await scenario()
  const { page } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  f.plan = [{ status: 429, retryAfter: 4 }]
  await typeEnd(page, ' Told to wait.')
  await until(() => f.sent.length >= 2, 9000)
  const gap = f.sent[1] ? f.sent[1].at - f.sent[0].at : 0
  ok('7 429 with Retry-After 4: the next try waits at least that long', gap >= 3900 && gap < 7000, `${gap} ms`)
  ok('7 and then it saves', await until(async () => (await serverText(s.page.id)).includes('Told to wait'), 6000))
  await page.context().close()
}

// ---- 8. The tab shown again retries at once ---------------------------------------------------------------------------
{
  const s = await scenario()
  const { page } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  f.fallback = 503
  await typeEnd(page, ' Typed before the laptop slept.')
  await until(() => f.sent.length >= 2, 6000)
  f.fallback = 'pass'
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')) })
  ok('8 waking up: saved within a second, without waiting for the pause', await until(async () => (await serverText(s.page.id)).includes('laptop slept'), 1500))
  await page.context().close()
}

// ---- 9. A hang: the request is given up after the timeout and tried again; then the text lands ------------------------------
{
  const s = await scenario()
  const { page } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  f.plan = ['hang']
  await typeEnd(page, ' Sent into a hang.')
  ok('9 a request with no answer: still "saving" first, then a retry after the timeout', await until(() => f.sent.length >= 2, 45000))
  ok('9 and the text lands', await until(async () => (await serverText(s.page.id)).includes('Sent into a hang'), 8000))
  await f.stop()
  await page.context().close()
}

// ---- 10. Planned tries used up: "Couldn't save", copy out, still trying ------------------------------------------------
{
  const s = await scenario()
  const { page } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  f.fallback = 'abort'
  await typeEnd(page, ' Typed while the server was away for a long time.')
  ok('10 after the planned tries the status offers copying the text', await until(async () => (await statusKind(page)) === 'stalled', 45000))
  const alert = page.locator('[data-save-status=stalled]')
  ok('10 it is an alert, and the quiet states are in a polite live region', (await alert.getAttribute('role')) === 'alert' && (await page.locator('[data-save-line]').getAttribute('aria-live')) === 'polite')
  await shot(page, 'editor-save-10-stalled-914')
  await page.setViewportSize(PHONE); await sleep(400)
  await shot(page, 'editor-save-10-stalled-390')
  await page.setViewportSize(WIDE)
  // Copy: the text goes to the clipboard in three forms (or is shown for selecting).
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: O }).catch(() => {})
  await page.getByRole('button', { name: 'Copy text' }).click()
  await sleep(300)
  const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => null))
  ok('10 "Copy text" puts the title and the text on the clipboard', typeof clip === 'string' && clip.includes('Typed while the server was away') && clip.startsWith(`Notes ${s.n}`), String(clip).slice(0, 60))
  await page.getByRole('button', { name: 'JSON' }).click(); await sleep(300)
  const json = await page.evaluate(() => navigator.clipboard.readText().catch(() => null))
  ok('10 "JSON" gives the document', (() => { try { return JSON.parse(json).title === `Notes ${s.n}` } catch { return false } })())
  f.fallback = 'pass'
  await page.getByRole('button', { name: 'Retry now' }).click()
  ok('10 and Retry now saves when the server is back', await until(async () => (await serverText(s.page.id)).includes('away for a long time'), 6000))
  await f.stop()
  await page.context().close()
}

await br.close()
finish()
