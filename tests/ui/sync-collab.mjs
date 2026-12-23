// Several people on one archive, through the sync engine (docs/ARCHITECTURE-SYNC.md): two people typing in one page at once lose no
// letter and see each other's cursors; one goes offline, types, comes back and both texts merge; a tab closed offline sends its
// text when the app is next opened; the server unreachable for a while; two people editing different fields of one card both
// keep theirs, and the same field says who changed it with Undo; the one indicator's states and the Recovery list in Settings.
import { browser, finish, ok, open, O, COOKIE, shot, sleep, textOf } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(200) } return false }
const END = process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End'
const START = process.platform === 'darwin' ? 'Meta+ArrowUp' : 'Control+Home'
const WIDE = { width: 914, height: 900 }
let n = 0
const scenario = async (text = 'Start of the story.') => {
  const person = await api('persons', { person: { givenName: `Shared${++n}`, surname: 'Testing', sex: 'F', living: false, birthDate: '1900', deathDate: '1980' } })
  const page = await api('pages', { personId: person.id, title: `Together ${n}`, markdown: text })
  return { person, page }
}
const serverText = async (id) => textOf(JSON.parse((await api(`pages/${id}`)).content))
const editor = (page) => page.locator('aside.panel .bn-editor').first()
const openPage = async (page, s) => {
  await page.goto(`${O}/?p=${s.person.id}`)
  await page.getByRole('tab', { name: 'Biography' }).click({ timeout: 60000 })
  await editor(page).waitFor({ timeout: 30000 })
  await until(async () => (await editor(page).innerText()).includes('Start'), 15000)
  await sleep(400)
}
const status = (page) => page.locator('[data-sync-status]').first().getAttribute('data-sync-status').catch(() => null)

const br = await browser()
// The second person: an editor, through an invitation.
const invite = await api('invites', { name: 'Edith Tabs', role: 'editor' })
const ed = await br.newContext({ viewport: WIDE, locale: 'en-GB' })
await ed.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
const b = await ed.newPage()
const bErrors = []
b.on('pageerror', (e) => bErrors.push(e.message.slice(0, 200)))
await b.goto(`${O}/invite/${invite.token}`)
await b.getByRole('button', { name: 'Accept invitation' }).click()
await b.locator('.pcard').first().waitFor({ timeout: 60000 })
const { page: a, ctx: actx, errors: aErrors } = await open(br, WIDE)

// ---- A. Two people typing in one page at the same moment ----------------------------------------------------------------
{
  const s = await scenario()
  await openPage(a, s)
  await openPage(b, s)
  ok('A: each sees the other is editing the page', await until(async () => (await a.locator('[data-collaborators]').count()) > 0 && (await b.locator('[data-collaborators]').count()) > 0, 15000))
  await editor(a).click(); await a.keyboard.press(END)
  await editor(b).click(); await b.keyboard.press(START)
  const alpha = ' Alpha one two three four five.'
  const beta = 'Beta six seven eight nine ten. '
  await Promise.all([a.keyboard.type(alpha, { delay: 25 }), b.keyboard.type(beta, { delay: 25 })])
  const both = (t) => t.includes(alpha.trim()) && t.includes(beta.trim()) && t.includes('Start of the story')
  ok('A: every letter typed by both is in both editors', await until(async () => both(await editor(a).innerText()) && both(await editor(b).innerText()), 20000))
  // The text alone: the other person's cursor label is drawn inside the text.
  const plain = (page) => editor(page).evaluate((el) => { const c = el.cloneNode(true); c.querySelectorAll('.bn-collaboration-cursor__base').forEach((x) => x.remove()); return c.textContent })
  ok('A: and the two copies are the same', await until(async () => (await plain(a)) === (await plain(b)), 5000), `${await plain(a)} | ${await plain(b)}`)
  ok('A: the other person’s cursor is drawn, with their colour', await until(async () => (await a.locator('.bn-collaboration-cursor__caret').count()) > 0, 10000))
  ok('A: the page on the server holds both, written within seconds', await until(async () => both(await serverText(s.page.id)), 20000))
  ok('A: the indicator says all is saved', await until(async () => (await status(a)) === 'idle' && (await status(b)) === 'idle', 15000))
  await b.mouse.move(400, 300)
  await shot(a, 'sync-collab-A-two-people-914')
  const history = await api('history?limit=20')
  ok('A: the burst is one history entry per writer at most', history.filter((h) => h.summary.includes(`«Together ${n}»`)).length <= 2, String(history.filter((h) => h.summary.includes(`«Together ${n}»`)).length))
}

// ---- B. One goes offline, types, comes back -------------------------------------------------------------------------------
{
  const s = await scenario()
  await openPage(a, s)
  await openPage(b, s)
  await ed.setOffline(true)
  await editor(b).click(); await b.keyboard.press(END)
  await b.keyboard.type(' Written offline by Edith.', { delay: 10 })
  ok('B: offline, the indicator says the change waits', await until(async () => (await status(b)) === 'offline', 10000), String(await status(b)))
  ok('B: the offline status is a status, not a button', (await b.locator('[data-sync-status]').first().evaluate((e) => e.tagName)) === 'SPAN')
  await sleep(300)
  await shot(b, 'sync-collab-B-offline-914')
  await editor(a).click(); await a.keyboard.press(START)
  await a.keyboard.type('Ann wrote meanwhile. ', { delay: 10 })
  ok('B: the server does not have the offline text yet', !(await serverText(s.page.id)).includes('Written offline'))
  await ed.setOffline(false)
  await b.evaluate(() => window.dispatchEvent(new Event('online')))
  const both = (t) => t.includes('Written offline by Edith.') && t.includes('Ann wrote meanwhile.')
  ok('B: back online, both texts merge in both editors', await until(async () => both(await editor(a).innerText()) && both(await editor(b).innerText()), 30000))
  ok('B: and on the server', await until(async () => both(await serverText(s.page.id)), 20000))
}

// ---- C. A tab closed offline: its text is sent when the app is next opened -------------------------------------------------
{
  const s = await scenario()
  await openPage(b, s)
  await ed.setOffline(true)
  await editor(b).click(); await b.keyboard.press(END)
  await b.keyboard.type(' Kept in the tab only.', { delay: 10 })
  await sleep(800)
  await b.close()
  await ed.setOffline(false)
  ok('C: the server lacks it while the tab is closed', !(await serverText(s.page.id)).includes('Kept in the tab only'))
  const again = await ed.newPage()
  again.on('pageerror', (e) => bErrors.push(e.message.slice(0, 200)))
  await again.goto(O)
  await again.locator('.pcard').first().waitFor({ timeout: 60000 })
  ok('C: opening the app (not the page) sends it', await until(async () => (await serverText(s.page.id)).includes('Kept in the tab only.'), 30000))
  await again.close()
}
const b2 = await ed.newPage()
b2.on('pageerror', (e) => bErrors.push(e.message.slice(0, 200)))

// ---- D. The server unreachable for a while (a restart, a deploy) ------------------------------------------------------------
{
  const s = await scenario()
  await openPage(a, s)
  await a.route('**/api/v1/sync/doc/**', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 503, headers: { 'retry-after': '1' }, body: '{"error":"restarting"}' }) : r.continue()))
  await editor(a).click(); await a.keyboard.press(END)
  await a.keyboard.type(' Typed while the server restarts.', { delay: 10 })
  ok('D: the indicator says it is not saved yet', await until(async () => ['saving', 'retrying', 'stalled', 'error'].includes(await status(a)), 8000), String(await status(a)))
  await sleep(2500)
  await a.unroute('**/api/v1/sync/doc/**')
  ok('D: once the server answers, the text is saved', await until(async () => (await serverText(s.page.id)).includes('Typed while the server restarts.'), 30000))
  ok('D: and the indicator says so', await until(async () => (await status(a)) === 'idle', 15000), String(await status(a)))
}

// ---- E. Two people, one card: different fields both stay; the same field says who changed it ------------------------------
{
  const s = await scenario()
  const card = async (page) => {
    await page.goto(`${O}/?p=${s.person.id}`)
    await page.getByRole('tab', { name: 'Details' }).click({ timeout: 60000 })
    await page.locator('[data-test=edit-basics]').click()
    await page.locator('#f-birth-place').waitFor({ timeout: 20000 })
  }
  await card(a); await card(b2)
  await a.locator('#f-birth-place').fill('Kostroma'); await a.keyboard.press('Tab')
  await b2.locator('#f-death-place').fill('Riga'); await b2.keyboard.press('Tab')
  const row = async () => (await api('graph')).persons.find((p) => p.id === s.person.id)
  ok('E: two fields by two people: both kept', await until(async () => { const p = await row(); return p.birthPlace === 'Kostroma' && p.deathPlace === 'Riga' }, 20000))
  // Edith edits the birth place offline, on the value she saw; Ann changes it meanwhile.
  await card(b2)
  await ed.setOffline(true)
  await b2.locator('#f-birth-place').fill('Yaroslavl'); await b2.keyboard.press('Tab')
  ok('E: offline, the card shows Edith’s value at once', (await b2.locator('#f-birth-place').inputValue()) === 'Yaroslavl')
  await sleep(300)
  await shot(b2, 'sync-collab-E-offline-card-914')
  await a.locator('#f-birth-place').fill('Vologda'); await a.keyboard.press('Tab')
  await until(async () => (await row()).birthPlace === 'Vologda', 10000)
  await ed.setOffline(false)
  await b2.evaluate(() => window.dispatchEvent(new Event('online')))
  ok('E: the later change wins on the server', await until(async () => (await row()).birthPlace === 'Yaroslavl', 20000))
  const notice = b2.getByText('Ann Woods changed this a moment earlier. Yours is kept.').or(b2.getByText(/changed this a moment earlier\. Yours is kept\./))
  ok('E: Edith is told whose value hers replaced, with Undo', await until(async () => (await notice.count()) > 0, 10000))
  await shot(b2, 'sync-collab-E-changed-by-914')
  await b2.getByRole('button', { name: 'Undo' }).last().click()
  ok('E: Undo brings Ann’s value back', await until(async () => (await row()).birthPlace === 'Vologda', 15000))
}

// ---- F. A change the server refuses: held, said, discarded into the Recovery list ------------------------------------------
// A phone's bar has no indicator: the same states there are badges on More (tests/ui/phone-bar.mjs).
for (const [label, size] of [['914', WIDE]]) {
  const s = await scenario()
  const { page, ctx } = await open(br, size)
  await page.goto(`${O}/?p=${s.person.id}`)
  await page.getByRole('tab', { name: 'Details' }).click({ timeout: 60000 })
  await page.locator('[data-test=edit-basics]').click()
  await page.locator('#f-birth-place').waitFor({ timeout: 20000 })
  ok(`F ${label}: all saved at the start`, await until(async () => (await status(page)) === 'idle', 10000))
  if (label === '914') await shot(page, `sync-status-idle-${label}`)
  // The server refuses every change in the batch (as for a card deleted meanwhile).
  await page.route('**/api/v1/sync/push', async (r) => {
    const body = JSON.parse(r.request().postData() ?? '{}')
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: body.mutations.map((m) => ({ id: m.id, status: 'rejected', httpStatus: 404, error: 'not found' })) }) })
  })
  await ctx.setOffline(true)
  await page.locator('#f-birth-place').fill('Nowhere'); await page.keyboard.press('Tab')
  await sleep(300)
  ok(`F ${label}: offline, one change waits`, await until(async () => (await status(page)) === 'offline', 8000), String(await status(page)))
  await shot(page, `sync-status-offline-${label}`)
  await ctx.setOffline(false)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  ok(`F ${label}: refused later, it is held and the indicator says so`, await until(async () => (await status(page)) === 'error', 15000), String(await status(page)))
  await page.locator('[data-sync-status]').first().click()
  await page.locator('[data-sync-panel]').waitFor({ timeout: 5000 })
  ok(`F ${label}: the panel names the change and offers Retry and Discard`, (await page.locator('[data-held-change]').count()) === 1)
  await sleep(300)
  await shot(page, `sync-status-error-${label}`)
  await page.getByRole('button', { name: 'Discard (keep a copy)' }).click()
  ok(`F ${label}: discarded, the indicator is quiet again`, await until(async () => (await status(page)) === 'idle', 8000))
  await page.keyboard.press('Escape')
  await page.unroute('**/api/v1/sync/push')
  // The Recovery list keeps it, with Export (the quiet indicator is not a button: Recovery is in Settings, Data and backups).
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: /Data and backups/ }).or(page.getByRole('tab', { name: /Data and backups/ })).first().click()
  await page.locator('[data-recovery]').waitFor({ timeout: 10000 })
  ok(`F ${label}: Settings lists the discarded change as kept aside`, await until(async () => (await page.locator('[data-kept]').count()) >= 1, 5000))
  await page.locator('[data-recovery]').scrollIntoViewIfNeeded()
  await sleep(300)
  await shot(page, `sync-recovery-${label}`)
  const download = page.waitForEvent('download', { timeout: 5000 }).catch(() => null)
  await page.getByRole('button', { name: 'Export as a file' }).click()
  ok(`F ${label}: Export gives a file`, !!(await download))
  await ctx.close()
}

ok('no errors on the page (Ann)', aErrors.length === 0, aErrors.join(' | '))
ok('no errors on the page (Edith)', bErrors.length === 0, bErrors.join(' | '))
await actx.close(); await ed.close(); await br.close()
finish()
