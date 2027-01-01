// A deploy under open pages (docs/UPDATE-SAFETY.md), faked by rewriting what the server answers: a new build is announced
// calmly; a page too old to write keeps what is typed and replays it after a reload; a rollback makes the page wait and send
// later; files of the old build gone after a deploy give an offer to reload, never a white screen; typing in a page through a
// restart window loses nothing; deletes made offline across an update are applied once, and one that meets a change made
// meanwhile asks the person instead of deleting. Every update notice is tidy on a 320 to 430 px phone, and a server that is
// restarting is told apart from being offline.
import { readFile } from 'node:fs/promises'
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn().catch(() => false)) return true; await sleep(200) } return false }
const WIDE = { width: 914, height: 900 }, PHONE = { width: 390, height: 844 }
let n = 0
const person = async (extra = {}) => api('persons', { person: { givenName: `Update${++n}`, surname: 'Testing', sex: 'M', living: false, birthDate: '1900', deathDate: '1970', ...extra } })
const row = async (id) => (await api('graph')).persons.find((p) => p.id === id)
/** A screenshot once the opening mark has gone (it finishes its turn before fading). */
const snap = async (page, name) => { await until(async () => (await page.locator('.fb-loader').count()) === 0, 8000); await sleep(300); await shot(page, name) }
const status = (page) => page.locator('[data-sync-status]').first().getAttribute('data-sync-status').catch(() => null)
const openCard = async (page, p, tab = 'Details') => {
  await page.goto(`${O}/?p=${p.id}`)
  await page.getByRole('tab', { name: tab }).click({ timeout: 60000 })
}
/** Every answer from /api says it comes from another build of the server (a deploy), or answers some writes with a status. */
async function fakeServer(page, { build, protocol = 3, refuse } = {}) {
  await page.route('**/api/**', async (route) => {
    const req = route.request()
    if (refuse && req.method() !== 'GET' && refuse.match.test(req.url())) {
      return route.fulfill({ status: refuse.status, contentType: 'application/json', headers: { 'retry-after': '1', 'x-folkbranch-server': `${build ?? 'fake'}/${protocol}/1/${protocol}` }, body: JSON.stringify(refuse.body ?? {}) })
    }
    // A request still on its way when its page closes has nobody left to answer.
    try {
      const res = await route.fetch()
      const headers = { ...res.headers() }
      if (build) headers['x-folkbranch-server'] = `${build}/${protocol}/1/${protocol}`
      return await route.fulfill({ response: res, headers })
    } catch {}
  })
}

const br = await browser()

// Closing a tab discards paused HTTP calls. Both edits must reach the server through a new tab.
{
  const a = await person({ living: true, deathDate: '', birthDate: '1985' }), b = await person({ sex: 'F' })
  await api('relations', { type: 'spouse', to: a.id, other: b.id })
  const union = async () => (await api('graph')).unions.find(u => [u.aId, u.bId].includes(a.id))
  const { page, ctx } = await open(br, PHONE)
  await openCard(page, a)
  const phone = page.getByLabel('Phone', { exact: true })
  await phone.waitFor()
  await ctx.setOffline(true)
  await phone.fill('555 123')
  await phone.blur()
  await page.getByRole('tab', { name: 'Family', exact: true }).click()
  const place = page.getByLabel('Place', { exact: true }).first()
  await place.fill('Test town')
  await place.blur()
  await sleep(450)
  ok('Offline: both writes still wait on this device', (await union()).place === '' && !(await api(`persons/${a.id}/contacts`)).phone)
  await page.close()
  await ctx.setOffline(false)
  const again = await ctx.newPage()
  await again.goto(O)
  ok('New tab: relationship and phone reach their own records', await until(async () =>
    (await union()).place === 'Test town' && (await api(`persons/${a.id}/contacts`)).phone === '555 123'))
  await ctx.close()
}

// Leaving the cursor in a phone field must keep a private copy without submitting unfinished text.
{
  const a = await person({ living: true, deathDate: '', birthDate: '1984' })
  const { page, ctx } = await open(br, WIDE)
  await openCard(page, a)
  const phone = page.getByLabel('Phone', { exact: true })
  await phone.waitFor()
  await ctx.setOffline(true)
  await phone.fill('555 789')
  await sleep(350)
  await page.close()
  await ctx.setOffline(false)
  const next = await ctx.newPage()
  await next.goto(O)
  await next.getByRole('button', { name: 'Settings' }).click()
  await next.getByRole('button', { name: /Data and backups/ }).or(next.getByRole('tab', { name: /Data and backups/ })).first().click()
  const copy = next.locator('[data-kept]').filter({ hasText: '555 789' })
  await copy.waitFor({ timeout: 10000 })
  ok('The unfinished phone is in Recovery, not submitted', !(await api(`persons/${a.id}/contacts`)).phone)
  const download = next.waitForEvent('download', { timeout: 6000 })
  await next.getByRole('button', { name: 'Export as a file' }).click()
  const exported = await readFile(await (await download).path(), 'utf8')
  ok('Recovery file omits private phone numbers', Array.isArray(JSON.parse(exported).keptAside) && !exported.includes('555 789'))
  await ctx.close()
}

// Reload while the first write is still on the wire. Both edits must already be on this device.
{
  const p = await person({ sex: 'F' })
  const { page, ctx } = await open(br, WIDE)
  await openCard(page, p)
  let release
  const pending = new Promise(resolve => { release = resolve })
  const firstPush = page.waitForRequest('**/sync/push')
  await page.route('**/sync/push', async route => {
    await pending
    await route.abort().catch(() => {})
  }, { times: 1 })
  await page.locator('#f-birth-place').fill('First place')
  const maiden = page.locator('#f-maiden')
  await maiden.fill('Second name')
  await maiden.blur()
  await firstPush
  await sleep(450)
  try { await page.reload() } finally { release() }
  ok('Reload during push keeps both edits on the server', await until(async () => {
    const saved = await row(p.id)
    return saved.birthPlace === 'First place' && saved.maidenName === 'Second name'
  }))
  await ctx.close()
}

// ---- A. A new build is out: a calm notice, Reload and Later ------------------------------------------------------------------
for (const [label, size] of [['914', WIDE], ['390', PHONE]]) {
  const p = await person()
  const { page, ctx, errors } = await open(br, size)
  await openCard(page, p)
  await fakeServer(page, { build: 'next-build' })
  await page.evaluate(() => fetch('/api/v1/graph'))
  ok(`A ${label}: the page says a new version is ready`, await until(async () => (await page.getByText('A new version of Folkbranch is ready.').count()) > 0, 10000))
  ok(`A ${label}: with Reload and Later`, (await page.getByRole('button', { name: 'Reload' }).count()) > 0 && (await page.getByRole('button', { name: 'Later' }).count()) > 0)
  await snap(page, `update-available-${label}`)
  await page.getByRole('button', { name: 'Later' }).click({ timeout: 10000 })
  ok(`A ${label}: Later puts it away`, await until(async () => (await page.getByText('A new version of Folkbranch is ready.').count()) === 0, 5000))
  ok(`A ${label}: no errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// ---- B. This page is too old to write: kept, said, replayed once after the reload -------------------------------------------
{
  const p = await person()
  const { page, ctx, errors } = await open(br, WIDE)
  await openCard(page, p)
  await fakeServer(page, { build: 'much-newer', protocol: 5, refuse: { match: /\/api\/v1\//, status: 426, body: { reason: 'client-too-old', error: 'reload', reloadHint: true } } })
  await page.locator('#f-birth-place').fill('Typed before the update'); await page.keyboard.press('Tab')
  ok('B: the page says it must be reloaded, and that the change is kept', await until(async () => (await page.getByText(/This page is from an older version of Folkbranch/).count()) > 0, 10000))
  ok('B: the indicator says it waits', await until(async () => (await status(page)) === 'paused', 10000), String(await status(page)))
  ok('B: the field still shows what was typed', (await page.locator('#f-birth-place').inputValue()) === 'Typed before the update')
  ok('B: the server has nothing of it', (await row(p.id)).birthPlace === '')
  await snap(page, 'update-required-914')
  // The person reloads: the new page finds the change in IndexedDB and sends it.
  await page.unroute('**/api/**')
  await page.getByRole('button', { name: 'Reload' }).click()
  await page.waitForLoadState('load')
  ok('B: after the reload the change is applied', await until(async () => (await row(p.id)).birthPlace === 'Typed before the update', 30000))
  const history = (await api(`persons/${p.id}/history`)).filter((h) => !h.undoOf)
  ok('B: once', history.filter((h) => JSON.stringify(h).includes('Typed before the update')).length === 1, String(history.length))
  ok('B: no errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// ---- C. The server was rolled back: the page waits, then sends when it is updated again -------------------------------------
for (const [label, size] of [['914', WIDE], ['390', PHONE]]) {
  const p = await person()
  const { page, ctx } = await open(br, size)
  await openCard(page, p)
  await fakeServer(page, { build: 'older', protocol: 1, refuse: { match: /\/api\/v1\/sync\//, status: 426, body: { reason: 'server-too-old' } } })
  await page.locator('#f-birth-place').fill(`Kept during the rollback ${label}`); await page.keyboard.press('Tab')
  ok(`C ${label}: the page says the server was rolled back and the changes are safe`, await until(async () => (await page.getByText(/The server was rolled back/).count()) > 0, 10000))
  await snap(page, `update-rollback-${label}`)
  ok(`C ${label}: nothing reached the server`, (await row(p.id)).birthPlace === '')
  // The server is updated again: the next answer says so, and what waited goes.
  await page.unroute('**/api/**')
  await page.evaluate(() => { window.dispatchEvent(new Event('focus')); return fetch('/api/v1/graph') })
  ok(`C ${label}: once updated again, the change is sent`, await until(async () => (await row(p.id)).birthPlace === `Kept during the rollback ${label}`, 30000))
  ok(`C ${label}: and the notice goes`, await until(async () => (await page.getByText(/The server was rolled back/).count()) === 0, 10000))
  await ctx.close()
}

// ---- D. Files of the old build are gone: an offer to reload, never a white screen -------------------------------------------
{
  const { page, ctx } = await open(br, WIDE)
  await page.goto(O)
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  // From now on, any file of this build not yet loaded is gone, and the server says it runs another build. (A file lost on
  // the same build is a bad line, not an update: tests/ui/lost-files.mjs.)
  await page.route('**/_next/static/**', (route) => route.fulfill({ status: 404, body: 'not found' }))
  await page.route('**/api/version', (route) => route.fulfill({ json: { build: 'just-deployed', protocol: 3, minClientProtocol: 1, maxClientProtocol: 3 } }))
  // A part of the app that loads only when used asks for its file of the old build (the service worker had not kept it).
  await page.evaluate(() => { void import(/* webpackIgnore: true */ `/_next/static/chunks/old-build-${Date.now()}.js`) })
  ok('D: a file that cannot load offers a reload', await until(async () => (await page.getByText(/Folkbranch was updated\. Reload to continue\./).count()) > 0 || (await page.getByText(/updating or unreachable/).count()) > 0, 15000))
  ok('D: the page is not white', ((await page.locator('body').innerText()).trim().length) > 20)
  await snap(page, 'update-stale-files-914')
  await page.unroute('**/_next/static/**')
  await page.unroute('**/api/version')
  await page.reload()
  ok('D: after the reload the app works', await until(async () => (await page.locator('.pcard').count()) > 0, 60000))
  await ctx.close()
}

// ---- E. Typing in a page while the server restarts and comes back as a new build --------------------------------------------
{
  const p = await person()
  const pg = await api('pages', { personId: p.id, title: 'During the deploy', markdown: 'Before.' })
  const { page, ctx, errors } = await open(br, WIDE)
  await openCard(page, p, 'Biography')
  const editor = page.locator('aside.panel .bn-editor').first()
  await editor.waitFor({ timeout: 30000 })
  await until(async () => (await editor.innerText()).includes('Before.'), 15000)
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, headers: { 'retry-after': '1' }, body: '{"error":"restarting"}' }))
  await editor.click(); await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End')
  await page.keyboard.type(' Typed while the new version starts.', { delay: 15 })
  await sleep(2500)
  await page.unroute('**/api/**')
  await fakeServer(page, { build: 'just-deployed' })
  const saved = async () => (JSON.stringify((await api(`pages/${pg.id}`)).content)).includes('Typed while the new version starts.')
  ok('E: the text typed during the restart is saved once the server is back', await until(saved, 30000))
  ok('E: and the page says a new version is ready', await until(async () => (await page.getByText('A new version of Folkbranch is ready.').count()) > 0, 10000))
  ok('E: no errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// ---- F. Deletes made offline, across an update ------------------------------------------------------------------------------
{
  // A card deleted offline, then the server is updated: applied once when back.
  const p = await person()
  const { page, ctx, errors } = await open(br, WIDE)
  await openCard(page, p)
  await ctx.setOffline(true)
  await page.locator('aside.panel').getByRole('button', { name: 'Person actions', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Delete person' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click()
  ok('F: offline, the card is gone from the chart at once', await until(async () => (await page.locator(`[data-person="${p.id}"], [data-id="${p.id}"]`).count()) === 0, 5000))
  ok('F: and kept to be sent', await until(async () => (await status(page)) === 'offline', 5000), String(await status(page)))
  await fakeServer(page, { build: 'after-update' })
  await ctx.setOffline(false)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  ok('F: back online after the update, the delete is applied', await until(async () => !(await row(p.id)), 20000))
  const entries = (await api('history?limit=30')).filter((h) => h.summary.includes(p.givenName))
  ok('F: once, as a history entry that can be undone', entries.filter((h) => /Delete/i.test(h.summary)).length === 1, entries.map((h) => h.summary).join(' | '))
  await page.unroute('**/api/**')

  // A card deleted offline that someone changed meanwhile: a question, not a delete.
  const q = await person()
  await openCard(page, q)
  await ctx.setOffline(true)
  await page.locator('aside.panel').getByRole('button', { name: 'Person actions', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Delete person' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await sleep(300)
  await api(`persons/${q.id}`, { otherNames: 'Changed by someone else' }, 'PATCH')
  await ctx.setOffline(false)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  ok('F: the delete meets the change and asks instead', await until(async () => (await status(page)) === 'conflict', 20000), String(await status(page)))
  ok('F: the card is still there', !!(await row(q.id)))
  await page.locator('[data-sync-status]').first().click()
  await page.locator('[data-delete-decision]').waitFor({ timeout: 5000 })
  await snap(page, 'update-delete-question-914')
  await page.getByRole('button', { name: 'Keep it' }).click()
  ok('F: Keep it leaves the card and quiets the indicator', await until(async () => (await status(page)) === 'idle', 8000) && !!(await row(q.id)))
  ok('F: no errors', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// ---- G. Every update notice is tidy on a phone: no empty row, 44 px buttons, clear of the bottom bar and of other notices -------
/** The geometry of the update notice, measured in the page. */
const measure = (page, pattern) => page.evaluate((src) => {
  const re = new RegExp(src)
  const r = (e) => e.getBoundingClientRect()
  const all = [...document.querySelectorAll('[data-toast]:not([data-leaving])')]
  const t = all.find((e) => re.test(e.textContent ?? ''))
  if (!t) return null
  const box = r(t)
  const kids = [...t.children].filter((c) => !c.classList.contains('toast-clock'))
  const rows = kids.map((c) => ({ cls: c.className, left: r(c).left, right: r(c).right, h: r(c).height, w: r(c).width, top: r(c).top, bottom: r(c).bottom, text: (c.textContent ?? '').trim().length, buttons: c.querySelectorAll('button').length }))
  const buttons = [...t.querySelectorAll('button')].map((b) => ({ label: b.textContent.trim() || b.getAttribute('aria-label'), w: r(b).width, h: r(b).height }))
  const bar = [...document.querySelectorAll('.bottom-row')].flatMap((row) => [row, ...row.querySelectorAll('button')]).map(r).filter((x) => x.width > 0 && x.height > 0)
  const hitsBar = bar.some((x) => box.left < x.right && box.right > x.left && box.top < x.bottom && box.bottom > x.top)
  const others = all.filter((e) => e !== t).map(r)
  const hitsOther = others.some((x) => box.left < x.right && box.right > x.left && box.top < x.bottom && box.bottom > x.top)
  return { h: box.height, left: box.left, right: box.right, bottom: box.bottom, vw: innerWidth, vh: innerHeight, rows, buttons, hitsBar, hitsOther, others: others.length, barTop: bar.length ? Math.min(...bar.map((x) => x.top)) : null }
}, pattern.source)

async function tidy(page, label, pattern) {
  await page.waitForFunction((src) => [...document.querySelectorAll('[data-toast]:not([data-leaving])')].some((e) => new RegExp(src).test(e.textContent ?? '')), pattern.source, { timeout: 10000 })
  await page.waitForFunction(() => !!window.folkbranchToast)
  await page.evaluate(() => window.folkbranchToast.show({ text: 'Another notice at the same time', variant: 'info', duration: null }))
  await sleep(500)
  const g = await measure(page, pattern)
  ok(`${label}: the notice is there`, !!g)
  if (!g) return
  const note = JSON.stringify({ h: Math.round(g.h), rows: g.rows.map((x) => `${x.cls.split(' ')[0]}:${Math.round(x.h)}`), buttons: g.buttons })
  ok(`${label}: no empty row (every part has height, the text has words, the actions hold a button)`, g.rows.every((x) => x.h > 0 && (!/toast-text/.test(x.cls) || x.text > 0) && (!/toast-actions/.test(x.cls) || x.buttons > 0)), note)
  const text = g.rows.find((x) => /toast-text/.test(x.cls)), acts = g.rows.find((x) => /toast-actions/.test(x.cls))
  // A single action shares a row with the message and Dismiss. Two actions get their own row.
  const stacked = g.buttons.length > 2
  const beside = acts.left >= text.right && Math.abs(acts.top + acts.bottom - text.top - text.bottom) < 2
  ok(`${label}: ${stacked ? 'the buttons are one row under the text' : 'the controls sit beside the text without overlap'}`, (stacked ? acts.top >= text.bottom - 1 : beside) && acts.h <= 45, note)
  ok(`${label}: a sensible height`, g.h >= 48 && g.h <= 190, `${Math.round(g.h)} px`)
  ok(`${label}: buttons are 44 px`, g.buttons.length > 0 && g.buttons.every((b) => b.h >= 43.5 && b.w >= 43.5), note)
  ok(`${label}: inside the screen`, g.left >= 0 && g.right <= g.vw, `${g.left}..${g.right} of ${g.vw}`)
  ok(`${label}: clear of the bottom bar`, !g.hitsBar && (g.barTop === null || g.bottom <= g.barTop + 1), `bottom ${g.bottom}, bar ${g.barTop}`)
  ok(`${label}: clear of another notice`, g.others >= 1 && !g.hitsOther)
}
for (const width of [320, 390, 430]) {
  const size = { width, height: 740 }
  const label = String(width)
  // A new build is out.
  {
    const p = await person()
    const { page, ctx } = await open(br, size)
    await openCard(page, p)
    await fakeServer(page, { build: 'next-build' })
    await page.evaluate(() => fetch('/api/v1/graph'))
    await tidy(page, `G ${label} update-available`, /A new version of Folkbranch is ready/)
    await snap(page, `update-available-${label}`)
    await ctx.close()
  }
  // This page is too old to write.
  {
    const p = await person()
    const { page, ctx } = await open(br, size)
    await openCard(page, p)
    await fakeServer(page, { build: 'much-newer', protocol: 5, refuse: { match: /\/api\/v1\//, status: 426, body: { reason: 'client-too-old', error: 'reload', reloadHint: true } } })
    await page.locator('#f-birth-place').fill('Typed before the update'); await page.keyboard.press('Tab')
    await tidy(page, `G ${label} update-required`, /older version of Folkbranch/)
    await snap(page, `update-required-${label}`)
    await ctx.close()
  }
  // The server was rolled back: no buttons but the close one.
  {
    const p = await person()
    const { page, ctx } = await open(br, size)
    await openCard(page, p)
    await fakeServer(page, { build: 'older', protocol: 1, refuse: { match: /\/api\/v1\/sync\//, status: 426, body: { reason: 'server-too-old' } } })
    await page.locator('#f-birth-place').fill(`Kept during the rollback ${label}`); await page.keyboard.press('Tab')
    await tidy(page, `G ${label} rollback`, /The server was rolled back/)
    await snap(page, `update-rollback-${label}`)
    await ctx.close()
  }
  // A file of this build is gone.
  {
    const { page, ctx } = await open(br, size)
    await page.goto(O)
    await page.locator('.pcard').first().waitFor({ timeout: 60000 })
    await page.route('**/_next/static/**', (route) => route.fulfill({ status: 404, body: 'not found' }))
    await page.route('**/api/version', (route) => route.fulfill({ json: { build: 'just-deployed', protocol: 3, minClientProtocol: 1, maxClientProtocol: 3 } }))
    await page.evaluate(() => { void import(/* webpackIgnore: true */ `/_next/static/chunks/old-build-${Date.now()}.js`) })
    await tidy(page, `G ${label} stale`, /Folkbranch was updated\. Reload to continue\./)
    await snap(page, `update-stale-${label}`)
    await ctx.close()
  }
}

// ---- H. The server restarts (it listens only after its migrations): a calm message, told apart from offline ------------------
for (const [how, handler] of [
  ['connection refused', (route) => route.abort('connectionrefused')],
  ['503 migrating', (route) => route.fulfill({ status: 503, headers: { 'retry-after': '1' }, contentType: 'application/json', body: JSON.stringify(route.request().url().includes('/api/version') ? { state: 'migrating' } : { error: 'restarting' }) })],
]) {
  const p = await person()
  const { page, ctx, errors } = await open(br, WIDE)
  await openCard(page, p)
  const MESSAGE = /updating or restarting/
  const said = () => page.locator('[role="status"][aria-live="polite"]').filter({ hasText: MESSAGE }).count()
  await sleep(1500)
  ok(`H ${how}: a healthy server says nothing`, (await status(page)) !== 'restarting' && (await said()) === 0)
  await page.route('**/api/**', handler)
  await page.evaluate(() => fetch('/api/v1/graph').catch(() => {}))
  await sleep(1500)
  ok(`H ${how}: not at once (a hiccup is not a restart)`, (await status(page)) !== 'restarting')
  await page.locator('#f-birth-place').fill(`Typed during the restart ${how}`); await page.keyboard.press('Tab')
  ok(`H ${how}: after a few seconds the indicator says the server is restarting`, await until(async () => (await status(page)) === 'restarting', 15000), String(await status(page)))
  ok(`H ${how}: said to a screen reader as a status`, await until(async () => (await said()) > 0, 5000))
  ok(`H ${how}: with the words, and that the changes are kept`, /Your changes are saved on this device and will be sent when it is back/.test((await page.locator('[data-sync-status]').first().getAttribute('title')) ?? ''))
  ok(`H ${how}: no spinner in it`, (await page.locator('[data-sync-status] .animate-spin').count()) === 0)
  ok(`H ${how}: the field still shows what was typed`, (await page.locator('#f-birth-place').inputValue()) === `Typed during the restart ${how}`)
  ok(`H ${how}: the server has nothing of it yet`, (await row(p.id)).birthPlace === '')
  if (how === 'connection refused') await snap(page, 'update-restarting-914')
  await page.unroute('**/api/**', handler)
  ok(`H ${how}: when the server is back the message goes by itself`, await until(async () => (await status(page)) !== 'restarting', 20000), String(await status(page)))
  ok(`H ${how}: and what was typed is sent`, await until(async () => (await row(p.id)).birthPlace === `Typed during the restart ${how}`, 30000))
  const history = (await api(`persons/${p.id}/history`)).filter((h) => !h.undoOf)
  ok(`H ${how}: once`, history.filter((h) => JSON.stringify(h).includes(`Typed during the restart ${how}`)).length === 1, String(history.length))
  ok(`H ${how}: all saved`, await until(async () => (await status(page)) === 'idle', 15000), String(await status(page)))
  ok(`H ${how}: no errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
// A browser that is offline keeps the offline words, not the restart ones.
{
  const p = await person()
  const { page, ctx } = await open(br, WIDE)
  await openCard(page, p)
  await page.route('**/api/**', (route) => route.abort('connectionrefused'))
  await ctx.setOffline(true)
  await page.locator('#f-birth-place').fill('Typed offline'); await page.keyboard.press('Tab')
  ok('H offline: the indicator says offline', await until(async () => (await status(page)) === 'offline', 8000), String(await status(page)))
  await sleep(6000)
  ok('H offline: and still not that the server restarts', (await status(page)) === 'offline')
  await page.unroute('**/api/**')
  await ctx.setOffline(false)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  ok('H offline: back online, what was typed is sent', await until(async () => (await row(p.id)).birthPlace === 'Typed offline', 30000))
  await ctx.close()
}

await br.close()
finish()
