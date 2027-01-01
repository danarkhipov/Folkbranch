// What happens to unsent text of a page when the archive under it is another one (docs/ARCHITECTURE-SYNC.md, "Restore and import"):
// a copy is really restored (Settings' own route, the server's own restart) while a page is open, open with unsent text, closed
// offline with unsent text, or not in the copy at all; and once with a browser that has no room for the recovery list. Also the
// last words of a page closed at once: an undo takes them back, a sign-out sends them. FG_ENGINE=webkit or firefox for another browser.
import * as playwright from 'playwright-core'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { markDevSeed, setupArchive } from '../../scripts/dev-seed.mjs'
import { onCleanup, releasePort, signalGroup, spawnGroup, stopGroup, takePort, waitHealthy } from '../../scripts/stand-lib.mjs'
import { browser, finish, ok, shot, sleep, textOf } from './lib.mjs'
import { cookiesFor } from './serve.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const engine = process.env.FG_ENGINE ?? 'chromium'
// A server of its own: a restore ends the process, and what starts it again is this check.
const port = await takePort(3978), B = `http://127.0.0.1:${port}`
const data = mkdtempSync(path.join(tmpdir(), 'folkbranch-ui-'))
const SECRET = 'u'.repeat(64)
let child
const start = async () => {
  child = spawnGroup(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', String(port)], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, NODE_OPTIONS: '', DATA_DIR: data, BETTER_AUTH_URL: B, SETUP_TOKEN: 'ui-check', BETTER_AUTH_SECRET: SECRET, NODE_ENV: 'production', FOLKBRANCH_TELEMETRY: 'off', FOLKBRANCH_DEV_LOGIN: '1', FOLKBRANCH_DEV_LOGIN_BOUND: '127.0.0.1', FOLKBRANCH_DEV_LOGIN_ALLOW_PRODUCT_BUILD: '1' } })
  await waitHealthy(B, { ms: 90000, child })
}
const gone = () => new Promise((r) => { if (child.exitCode !== null || child.signalCode) r(); else child.once('exit', r) })
onCleanup(() => { signalGroup(child?.pid, 'SIGKILL'); rmSync(data, { recursive: true, force: true }) })
await start()
let cookie = await setupArchive(B, { name: 'Ann', familyName: 'Woods', language: 'en', demo: true, code: 'ui-check' })
markDevSeed(data, SECRET)

const api = async (p, json, method) => {
  const r = await fetch(`${B}/api/v1/${p}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie, origin: B, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${p} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn().catch(() => false)) return true; await sleep(200) } return false }
let n = 0
const story = async (text) => {
  const person = await api('persons', { person: { givenName: `Kept${++n}`, surname: 'Testing', sex: 'F', living: false, birthDate: '1900', deathDate: '1980' } })
  return { person, page: await api('pages', { personId: person.id, title: `Page ${n}`, markdown: text }) }
}
const onServer = async (id) => textOf(JSON.parse((await api(`pages/${id}`)).content))

const br = engine === 'chromium' ? await browser() : await playwright[engine].launch()
const errors = []
const context = async () => {
  const ctx = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(B, cookie))
  await ctx.addInitScript(() => {
    try { localStorage.setItem('folkbranch-tour', '1') } catch {}
    // `no-room` in localStorage: the recovery list takes nothing, as on a full disk.
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) { if (this.name === 'recovery' && localStorage.getItem('no-room')) throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, args) }
    // In the page, not in Playwright's network: WebKit sends what a service worker passes on around it.
    const plain = window.fetch
    window.fetch = async (url, init) => {
      if (window.__line && init?.method === 'POST' && String(url).includes('/sync/doc/')) {
        if (window.__line === 'down') throw new TypeError('Failed to fetch')
        await new Promise((r) => setTimeout(r, window.__line))
      }
      return plain(url, init)
    }
    // Every editor that comes onto the screen is counted.
    window.__editors = 0
    new MutationObserver((list) => { for (const m of list) for (const node of m.addedNodes) if (node.nodeType === 1 && (node.matches?.('.page-editor') || node.querySelector?.('.page-editor'))) window.__editors++ }).observe(document, { childList: true, subtree: true })
  })
  return ctx
}
const tab = async (ctx) => { const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message.slice(0, 200))); page.on('dialog', (d) => d.accept().catch(() => {})); return page }
const editor = (page) => page.locator('aside.panel .bn-editor').first()
const openPage = async (page, s, has) => {
  await page.goto(`${B}/?p=${s.person.id}`)
  await page.getByRole('tab', { name: 'Biography' }).click({ timeout: 60000 })
  await editor(page).waitFor({ timeout: 30000 })
  await until(async () => (await editor(page).innerText()).includes(has))
  await sleep(500)
}
const END = process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End'
const add = async (page, text) => { await editor(page).click(); await page.keyboard.press(END); await page.keyboard.type(text) }
const closeCard = (page) => page.locator('aside.panel').getByRole('button', { name: 'Close' }).first().click()
/** The writes of page text do not reach the server ('down'), or set out so many ms late; everything else goes. Until the page is loaded anew. */
const line = (page, how) => page.evaluate((x) => { window.__line = x }, how)
/** What the recovery list of this browser holds, read from its own store. */
const kept = (page) => page.evaluate(async () => {
  const name = (await indexedDB.databases()).map((d) => d.name).find((x) => x?.startsWith('folkbranch-sync:'))
  if (!name) return []
  const db = await new Promise((done) => { const q = indexedDB.open(name); q.onsuccess = () => done(q.result) })
  const all = await new Promise((done) => { const q = db.transaction('recovery').objectStore('recovery').getAll(); q.onsuccess = () => done(q.result) })
  db.close()
  return all.map((v) => JSON.parse(v)).map((v) => ({ page: v.value?.pageId, text: v.value?.text, person: v.value?.personId }))
})
const keptOf = async (page, id) => (await kept(page)).filter((k) => k.page === id)
const copyHere = (page, id) => page.evaluate(async (x) => (await indexedDB.databases()).some((d) => d.name?.endsWith(`:${x}`)), id)
/** Signed in again in another tab, while the open one stays as it is: by the test archive's own door, or by the link a restore gives its owner. */
const signIn = async (ctx, link) => {
  const door = await tab(ctx)
  await door.goto(link ?? `${B}/dev-login`)
  if (link) await door.getByRole('button', { name: 'Accept invitation' }).click()
  await door.locator('.pcard').first().waitFor({ timeout: 60000 })
  cookie = (await ctx.cookies()).filter((c) => c.name.includes('session')).map((c) => `${c.name}=${c.value}`).join('; ')
  return door
}
const download = async () => Buffer.from(await (await fetch(`${B}/api/archive`, { headers: { cookie } })).arrayBuffer())
const restore = async (copy) => {
  const r = await fetch(`${B}/api/archive`, { method: 'POST', headers: { cookie, origin: B }, body: copy })
  if (!r.ok) throw new Error(`restore answered ${r.status}: ${await r.text()}`)
  const { login } = await r.json()
  await gone()
  await start()
  return login
}
const wake = (page) => page.evaluate(() => window.dispatchEvent(new Event('focus')))

// ---- Closed at once: undo, then sign-out ----------------------------------------------------------------------------------
{
  const s = await story('Before the last words.')
  const ctx = await context(), page = await tab(ctx)
  await openPage(page, s, 'Before the last words.')
  // A slow line: the words are still on their way when the card is gone and Undo is pressed.
  await line(page, 700)
  await add(page, ' Typed and closed.')
  await closeCard(page)
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z')
  ok('closed at once, then undone: the undo waits for the words and takes them back', await until(async () => (await api('history?limit=3'))[0].undoOf), JSON.stringify((await api('history?limit=2')).map((h) => h.summary)))
  await sleep(3000)
  ok('and nothing arrives after it', (await onServer(s.page.id)) === 'Before the last words.', await onServer(s.page.id))
  await openPage(page, s, 'Before the last words.')
  await line(page, 700)
  await add(page, ' Typed and signed out.')
  await closeCard(page)
  await page.getByRole('button', { name: 'Settings' }).first().click()
  await page.getByRole('button', { name: /My account/ }).first().click()
  const leave = page.getByRole('button', { name: 'Sign out on this device' })
  await leave.click()
  ok('signing out shows at once that it is under way', await until(async () => (await leave.getAttribute('aria-busy')) === 'true' && await leave.isDisabled()))
  // The one question left is about the way back in (this account has no e-mail), not about unsent text.
  const sure = page.getByRole('button', { name: 'Sign out anyway' })
  await sure.waitFor({ timeout: 15000 })
  ok('closed at once, then signed out: nothing is said to be unsent', (await page.getByText('has not reached the server yet').count()) === 0)
  await Promise.all([page.waitForResponse((r) => r.url().endsWith('/api/auth/sign-out') && r.ok(), { timeout: 30000 }), sure.click()])
  await signIn(ctx)
  ok('and the words are on the server at the next sign-in', (await onServer(s.page.id)).includes('Typed and signed out.'), await onServer(s.page.id))
  await ctx.close()
}

// ---- A copy is restored --------------------------------------------------------------------------------------------------
{
  const open = await story('Open and saved.'), unsent = await story('Open with unsent words.'), closed = await story('Closed offline.'), full = await story('No room.'), twice = await story('In two tabs.')
  const copy = await download()
  const late = await story('Made after the copy.'), lateSaved = await story('Made after the copy, all saved.')
  const contexts = await Promise.all(Array.from({ length: 7 }, context))
  const pages = await Promise.all(contexts.map(tab))
  const [a, b, c, d, e, f, g] = pages
  await openPage(a, open, 'Open and saved.')
  await add(a, ' Saved after the copy.')
  await until(async () => (await onServer(open.page.id)).includes('Saved after the copy.'))
  for (const [i, s, words] of [[1, unsent, 'Open with unsent words.'], [2, closed, 'Closed offline.'], [3, full, 'No room.'], [4, late, 'Made after the copy.']]) {
    await openPage(pages[i], s, words)
    await line(pages[i], 'down')
    await add(pages[i], ' Never sent.')
  }
  await openPage(f, lateSaved, 'Made after the copy, all saved.')
  // Two tabs of one browser: what the second wrote is on the device alone when it is closed, and the first knows nothing of it.
  const second = await tab(contexts[6])
  for (const p of [g, second]) { await openPage(p, twice, 'In two tabs.'); await line(p, 'down') }
  await add(second, ' Never sent.')
  await sleep(1000)
  await second.close()
  for (const [s, words] of [[unsent, 'Open with'], [closed, 'Closed'], [full, 'No room'], [late, 'Made after'], [twice, 'In two tabs']]) if ((await onServer(s.page.id)).includes('Never sent.')) ok(`${words}: the check holds the words back`, false)
  await c.close()
  await d.evaluate(() => localStorage.setItem('no-room', '1'))

  const link = await restore(copy)
  for (const p of [b, d, e, g]) await line(p, null)
  const doors = []
  for (const p of [a, b, d, e, f]) await p.evaluate(() => { window.__editors = 0 })
  await sleep(2500)
  ok('before anyone signs in again, nothing was moved and the text is still in the editor', (await kept(b)).length === 0 && (await editor(b).innerText()).includes('Never sent.'))
  // The link works once: the other browsers get the same session.
  doors.push(await signIn(contexts[0], link))
  for (const ctx of contexts.slice(1)) { await ctx.addCookies(cookiesFor(B, cookie)); const door = await tab(ctx); await door.goto(B); await door.locator('.pcard').first().waitFor({ timeout: 60000 }); doors.push(door) }
  for (const p of [a, b, d, e, f, g]) await wake(p)
  // The restore signed everyone out: the pages ask again within half a minute.
  const shows = (p, has, not) => until(async () => { await wake(p); const t = await editor(p).innerText(); return t.includes(has) && !t.includes(not) }, 60000)

  ok('open, all saved: the page shows the restored text', await shows(a, 'Open and saved.', 'Saved after the copy.'))
  ok('and what was written after the copy is in the recovery list', await until(async () => (await keptOf(a, open.page.id))[0]?.text.includes('Saved after the copy.')))
  ok('one editor came, on the new text, and none on the old document', (await a.evaluate(() => window.__editors)) === 1, String(await a.evaluate(() => window.__editors)))
  ok('open, unsent: the page shows the restored text', await shows(b, 'Open with unsent words.', 'Never sent.'))
  ok('and the unsent words are kept, once', (await keptOf(b, unsent.page.id)).length === 1 && (await keptOf(b, unsent.page.id))[0].text.includes('Never sent.'))
  ok('the person is told', await b.getByText('What you had not saved is kept in Settings, Recovery.').first().isVisible().catch(() => false))
  await shot(b, `page-restore-open-${engine}`)
  await add(b, ' Written on.')
  ok('writing goes on in the restored page', await until(async () => (await onServer(unsent.page.id)).replace(/\s+/g, ' ').trim() === 'Open with unsent words. Written on.'), await onServer(unsent.page.id))

  ok('closed offline: kept at the next start of the app, once', await until(async () => (await keptOf(doors[2], closed.page.id)).length === 1, 40000) && (await keptOf(doors[2], closed.page.id))[0].text.includes('Never sent.'))
  ok('and the restored page is as the copy has it', (await onServer(closed.page.id)) === 'Closed offline.')

  ok('two tabs: the one left open shows the restored text', await shows(g, 'In two tabs.', 'Never sent.'))
  ok('and what the closed one had not sent is in the list, once', await until(async () => (await keptOf(g, twice.page.id)).length === 1, 40000) && (await keptOf(g, twice.page.id))[0].text.includes('Never sent.'))

  ok('no room for the list: the page shows the restored text all the same', await shows(d, 'No room.', 'Never sent.'))
  ok('and the text stays on this device, in no list', (await kept(d)).length === 0 && await copyHere(d, full.page.id))
  await d.evaluate(() => localStorage.removeItem('no-room'))
  await d.reload()
  ok('with room again, the next visit puts it in the list, once', await until(async () => (await keptOf(d, full.page.id)).length === 1, 40000) && (await keptOf(d, full.page.id))[0].text.includes('Never sent.'))
  await sleep(1000)
  ok('and not a second time', (await keptOf(d, full.page.id)).length === 1)

  ok('a page the copy does not have: the unsent words are kept, with whose page it was', await until(async () => { await wake(e); return (await keptOf(e, late.page.id))[0]?.text.includes('Never sent.') }, 60000) && !!(await keptOf(e, late.page.id))[0].person)
  ok('a page the copy does not have, all saved: this copy is the last there is, and is kept', await until(async () => { await wake(f); return (await keptOf(f, lateSaved.page.id))[0]?.text.includes('Made after the copy, all saved.') }, 60000))
  let asked = 0
  e.on('request', (r) => { if (r.url().includes(`/sync/doc/${late.page.id}`)) asked++ })
  await sleep(4000)
  ok('and the page that is gone is not asked for again', asked === 0, String(asked))
  await shot(e, `page-restore-gone-${engine}`)
  for (const ctx of contexts) await ctx.close()
}

// ---- A page deleted by someone while its last words were unsent ----------------------------------------------------------
{
  const s = await story('Soon deleted.')
  const ctx = await context(), page = await tab(ctx)
  await openPage(page, s, 'Soon deleted.')
  await line(page, 'down')
  await add(page, ' Too late.')
  await sleep(600)
  await api(`pages/${s.page.id}`, undefined, 'DELETE')
  await line(page, null)
  ok('a page deleted by someone: the unsent words are kept', await until(async () => (await keptOf(page, s.page.id))[0]?.text.includes('Too late.'), 40000))
  ok('and the person is told so', await until(async () => page.getByText('A page was deleted while it had text you had not saved.').first().isVisible(), 5000))
  await shot(page, `page-restore-deleted-${engine}`)
  await ctx.close()
}

ok('nothing broke on the pages', errors.length === 0, [...new Set(errors)].slice(0, 3).join(' | '))
await br.close()
await stopGroup(child.pid)
releasePort(port)
rmSync(data, { recursive: true, force: true })
finish()
