// Leaving a page, a card or the tab while text is unsaved; two windows; and undo. The text that failed to save comes back after a
// reload (offered, never put in silently), survives closing the card and switching pages (the queue goes on without the editor),
// a closing tab sends what it has, a conflict between two windows keeps both versions, Ctrl/Cmd+Z works across saves, one burst of
// typing is one history entry that can be taken back exactly, and a blank new page is not deleted once it has something in it.
import { showPageList, browser, faults, finish, ok, open, O, COOKIE, shot, sleep, textOf } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
let n = 100
const scenario = async (text = 'The first sentence.', { second } = {}) => {
  const person = await api('persons', { person: { givenName: `Leaver${++n}`, surname: 'Testing', sex: 'F', living: false, birthDate: '1900' } })
  const page = await api('pages', { personId: person.id, title: `Notes ${n}`, markdown: text })
  const other = second ? await api('pages', { personId: person.id, title: `Other ${n}`, markdown: second, parentPageId: page.id }) : null
  return { person, page, other, n }
}
const serverText = async (id) => textOf(JSON.parse((await api(`pages/${id}`)).content))
const br = await browser()
const view = async (size) => {
  const { page, ctx, errors } = await open(br, size)
  page.on('dialog', (d) => d.accept().catch(() => {}))
  return { page, ctx, errors }
}
const editor = (page) => page.locator('aside.panel .bn-editor').first()
const openPage = async (page, s) => {
  await page.goto(`${O}/?p=${s.person.id}`)
  await page.getByRole('tab', { name: 'Biography' }).click({ timeout: 60000 })
  await editor(page).waitFor({ timeout: 30000 })
  await sleep(500)
}
const typeEnd = async (page, text) => { await editor(page).click(); await page.keyboard.press(END); await page.keyboard.type(text) }
const editable = (page) => page.evaluate(() => { const e = document.querySelector('aside.panel .bn-editor'); return e.getAttribute('contenteditable') ?? e.querySelector('[contenteditable]')?.getAttribute('contenteditable') })
const shown = (page) => editor(page).innerText()
const kind = (page) => page.locator('[data-save-status]').first().getAttribute('data-save-status').catch(() => null)
const draftOf = (page, id) => page.evaluate((k) => { try { return JSON.parse(localStorage.getItem(`page-draft:${k}`)) } catch { return null } }, id)
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(150) } return false }
/** The editor's undo key: Cmd on a Mac, Ctrl elsewhere (the app's own undo takes either). */
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'
/** The key that takes the caret to the end of the text: Cmd+Down on a Mac, Ctrl+End elsewhere. */
const END = process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End'
/** "New page" lives in the list of pages: the way there is the "All pages" button of a page. */
const newPage = async (page) => {
  if (!(await page.getByRole('tree').isVisible())) { await showPageList(page); await sleep(500) }
  await page.getByRole('button', { name: 'New page' }).first().click({ timeout: 10000 })
}
const WIDE = { width: 914, height: 900 }, PHONE = { width: 390, height: 844 }
const pageEntries = async (id) => {
  const rows = await api('history?limit=100')
  const title = (await api(`pages/${id}`)).title
  return rows.filter((h) => h.summary.includes(`«${title}»`) && !h.undoOf)
}

// ---- A. Failure, then reload: the unsaved text is offered, never put in or thrown away silently -------------------------
for (const [label, size] of [['914', WIDE], ['390', PHONE]]) {
  const s = await scenario()
  const { page } = await view(size)
  const f = faults(page)
  await openPage(page, s)
  f.fallback = 'abort'
  await typeEnd(page, ' Text that never reached the server.')
  await until(async () => (await kind(page)) === 'retrying', 5000)
  await sleep(300)
  await page.reload()
  await editor(page).waitFor({ timeout: 30000 })
  await sleep(600)
  const offer = page.locator('[data-draft-offer]')
  ok(`A ${label}: after a reload the unsaved text is offered`, await offer.isVisible())
  ok(`A ${label}: the editor shows the server's text, read-only, until a choice is made`, (await shown(page)).includes('The first sentence.') && !(await shown(page)).includes('never reached') && (await editable(page)) === 'false')
  ok(`A ${label}: the server still has the old text`, !(await serverText(s.page.id)).includes('never reached'))
  await shot(page, `editor-save-A-offer-${label}`)
  await page.getByRole('button', { name: 'Compare' }).first().click()
  await page.locator('[data-compare]').waitFor({ timeout: 5000 })
  ok(`A ${label}: Compare shows the two texts`, (await page.locator('[data-compare]').innerText()).includes('never reached'))
  await sleep(500)
  await shot(page, `editor-save-A-compare-${label}`)
  await page.keyboard.press('Escape')
  await offer.getByRole('button', { name: /^Restore unsaved text/ }).click()
  ok(`A ${label}: Restore puts the text in the editor`, (await shown(page)).includes('never reached') && (await offer.count()) === 0)
  f.fallback = 'pass'
  ok(`A ${label}: and it is saved`, await until(async () => (await serverText(s.page.id)).includes('never reached'), 15000))
  ok(`A ${label}: the draft is gone after the server confirmed it`, await until(async () => (await draftOf(page, s.page.id)) === null, 4000))
  await page.context().close()
}
{
  const s = await scenario()
  const { page } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  f.fallback = 'abort'
  await typeEnd(page, ' To be discarded.')
  await until(async () => (await kind(page)) === 'retrying', 5000)
  await page.reload(); await editor(page).waitFor(); await sleep(600)
  await page.locator('[data-draft-offer]').getByRole('button', { name: 'Discard' }).click()
  ok('A: Discard keeps the server text, removes the draft and makes the page editable again', (await shown(page)).includes('The first sentence.') && !(await shown(page)).includes('discarded') && (await draftOf(page, s.page.id)) === null && (await editable(page)) === 'true')
  await page.context().close()
}
{
  // A draft typed on an older version of a page that was changed meanwhile: restoring it is a conflict to choose from, not an overwrite.
  const s = await scenario()
  const { page } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  f.fallback = 'abort'
  await typeEnd(page, ' Mine, from before.')
  await until(async () => (await kind(page)) === 'retrying', 5000)
  await api(`pages/${s.page.id}`, { content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Somebody else rewrote the page.', styles: {} }] }] }, 'PATCH')
  await page.reload(); await editor(page).waitFor(); await sleep(600)
  ok('A: when the page changed since the draft, the offer says so', (await page.locator('[data-draft-offer]').innerText()).includes('changed since then'))
  f.fallback = 'pass'
  await page.locator('[data-draft-offer]').getByRole('button', { name: /^Restore unsaved text/ }).click()
  ok('A: restoring it over a newer page is a conflict to choose from, and nothing is overwritten', await until(async () => (await kind(page)) === 'conflict', 8000) && (await serverText(s.page.id)).includes('Somebody else'))
  await page.context().close()
}

// ---- A2. The page is deleted by someone while its text is unsaved, or before this visit: the text is in Settings, Recovery ----
{
  const kept = (page) => page.evaluate(async () => {
    const name = (await indexedDB.databases()).map((d) => d.name).find((x) => x?.startsWith('folkbranch-sync:'))
    const db = await new Promise((done) => { const q = indexedDB.open(name); q.onsuccess = () => done(q.result) })
    const all = await new Promise((done) => { const q = db.transaction('recovery').objectStore('recovery').getAll(); q.onsuccess = () => done(q.result) })
    db.close()
    return all.map((v) => JSON.parse(v).value).map((v) => ({ id: v.pageId, text: v.text }))
  })
  const s = await scenario('The first sentence.', { second: 'A page inside.' })
  const { page } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  f.fallback = 'abort'
  await typeEnd(page, ' Unsaved when the page went.')
  await until(async () => (await kind(page)) === 'retrying', 5000)
  await sleep(300)
  await api(`pages/${s.page.id}`, undefined, 'DELETE').catch(async () => { await api(`pages/${s.other.id}`, undefined, 'DELETE'); await api(`pages/${s.page.id}`, undefined, 'DELETE') })
  ok('A2: while nothing gets through, the text stays a draft', (await draftOf(page, s.page.id)) !== null && !(await kept(page)).length)
  f.fallback = 'pass'
  ok('A2: a page deleted meanwhile: its text is in the recovery list', await until(async () => (await kept(page)).some((k) => k.id === s.page.id && k.text.includes('Unsaved when the page went.')), 40000), JSON.stringify(await kept(page)))
  ok('A2: and no longer a draft of a page nobody can open', await until(async () => (await draftOf(page, s.page.id)) === null, 5000))
  ok('A2: the person is told once', (await page.getByText('A page was deleted while it had text you had not saved.').count()) === 1)
  await sleep(300)
  await shot(page, 'editor-save-A2-gone-914')
  // A draft left by an earlier version, with no name in it, of a page deleted long ago.
  await page.evaluate(() => localStorage.setItem('page-draft:long-gone', JSON.stringify({ title: 'Old', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Typed in the last version.', styles: {} }] }], base: 1 })))
  await page.reload()
  ok('A2: a draft of an earlier version of a page long gone is there too', await until(async () => (await kept(page)).some((k) => k.text === 'Typed in the last version.'), 20000))
  await page.context().close()
}

// ---- B. Close the card with a failing save: the queue goes on alone; reopening finds the text ---------------------------
{
  const s = await scenario()
  const { page } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  f.fallback = 'abort'
  await typeEnd(page, ' Typed, then the card was closed.')
  await until(async () => (await kind(page)) === 'retrying', 5000)
  await page.locator('aside.panel').getByRole('button', { name: 'Close', exact: true }).first().click()
  await page.locator('aside.panel').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  const sentBefore = f.sent.length
  ok('B: the card is closed', (await page.locator('aside.panel').count()) === 0)
  // Reopen the same card inside the app (no reload): the same unsent text is there, and its queue is still working.
  await page.locator(`.pcard[data-person="${s.person.id}"]`).first().click()
  await page.getByRole('tab', { name: 'Biography' }).click({ timeout: 10000 })
  await editor(page).waitFor({ timeout: 20000 })
  ok('B: reopened, the unsaved text is in the editor, with no question asked', (await shown(page)).includes('the card was closed') && (await page.locator('[data-draft-offer]').count()) === 0)
  ok('B: and the status shows it is still being tried', await until(async () => ['retrying', 'saving'].includes(await kind(page)) || (await page.locator('[data-save-line]').innerText()).length > 0, 3000))
  await page.locator('aside.panel').getByRole('button', { name: 'Close', exact: true }).first().click()
  await sleep(500)
  f.fallback = 'pass'
  ok('B: with the card closed, the background retry saves it once the server is back', await until(async () => (await serverText(s.page.id)).includes('the card was closed'), 20000), `${sentBefore} tries before`)
  await page.context().close()
}

// ---- C. Switch to another page and back with a failing save -------------------------------------------------------------
{
  const s = await scenario('Parent text.', { second: 'Child text.' })
  const { page } = await view(WIDE)
  const f = faults(page, { match: /\/api\/v1\/pages\/[^/?]+$/ })
  await openPage(page, s)
  f.fallback = 'abort'
  await typeEnd(page, ' Unsaved on the parent.')
  await until(async () => (await kind(page)) === 'retrying', 5000)
  const goTo = async (title) => {
    if (!(await page.getByRole('tree').isVisible())) { await showPageList(page); await sleep(500) }
    await page.getByRole('treeitem', { name: new RegExp(title) }).first().click()
    await sleep(900)
  }
  await goTo(`Other ${s.n}`)
  ok('C: on the other page, its own text', (await shown(page)).includes('Child text.'))
  await goTo(`Notes ${s.n}`)
  ok('C: back on the first page, the unsaved text is still there', (await shown(page)).includes('Unsaved on the parent.'))
  f.fallback = 'pass'
  ok('C: and it gets saved', await until(async () => (await serverText(s.page.id)).includes('Unsaved on the parent.'), 20000))
  await page.context().close()
}

// ---- D. Leaving the tab flushes at once --------------------------------------------------------------------------------
for (const how of ['pagehide', 'hidden', 'blur']) {
  const s = await scenario()
  const { page } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  await typeEnd(page, ` Sent on ${how}.`)
  const t0 = Date.now()
  if (how === 'pagehide') await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  else if (how === 'hidden') await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')) })
  else await page.getByRole('tab', { name: 'Biography' }).click()
  const sent = await until(() => f.sent.length >= 1, 600)
  ok(`D ${how}: the request goes at once, not after the 0.7 s pause`, sent && f.sent[0].at - t0 < 500, `${f.sent[0] ? f.sent[0].at - t0 : '-'} ms`)
  ok(`D ${how}: and the server has the text`, await until(async () => (await serverText(s.page.id)).includes(`Sent on ${how}`), 4000))
  await page.context().close()
}
{
  // The warning before closing is only for text that could not be sent.
  const s = await scenario()
  const { page } = await view(WIDE)
  const f = faults(page)
  await openPage(page, s)
  const warned = () => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented })
  ok('D: nothing unsaved, no warning', !(await warned()))
  f.fallback = 'abort'
  await typeEnd(page, ' Cannot be sent.')
  await until(async () => (await kind(page)) === 'retrying', 5000)
  ok('D: text a failure is holding warns before the tab closes', await warned())
  await page.context().close()
}

// ---- E. Ctrl/Cmd+Z across saves; one burst is one history entry that can be taken back exactly -------------------------------
{
  const s = await scenario()
  const { page } = await view(WIDE)
  await openPage(page, s)
  const before = (await pageEntries(s.page.id)).length
  await typeEnd(page, ' Alpha.')
  await until(async () => (await serverText(s.page.id)).includes('Alpha.'), 6000)
  await sleep(700)
  await page.keyboard.type(' Beta.')
  await until(async () => (await serverText(s.page.id)).includes('Beta.'), 6000)
  await sleep(1000)
  await page.keyboard.press(`${MOD}+z`)
  ok('E: Ctrl+Z in the editor takes back the last typing, after it was saved', (await shown(page)).includes('Alpha.') && !(await shown(page)).includes('Beta.'))
  ok('E: and the undone text is saved too', await until(async () => !(await serverText(s.page.id)).includes('Beta.'), 6000))
  await page.keyboard.press(`${MOD}+Shift+z`)
  ok('E: Ctrl+Shift+Z brings it back', (await shown(page)).includes('Beta.'))
  ok('E: and that is saved', await until(async () => (await serverText(s.page.id)).includes('Beta.'), 6000))
  ok('E: a whole burst of typing and undoing is one history entry', (await pageEntries(s.page.id)).length === before + 1, `${before} -> ${(await pageEntries(s.page.id)).length}`)
  ok('E: Ctrl+Z in the editor did not undo anything else in the archive', (await api('history?limit=5')).every((h) => !h.undoOf))
  // Now with focus outside the editor, Ctrl+Z is the app's own undo: it takes back the page edit exactly, and the open editor shows it.
  await page.getByRole('tab', { name: 'Biography' }).click()
  await sleep(400)
  await page.keyboard.press('Control+z')
  ok('E: the app-level undo takes back the page edit exactly', await until(async () => (await serverText(s.page.id)) === 'The first sentence.', 6000), await serverText(s.page.id))
  ok('E: and the open editor shows the restored text, without being rebuilt by hand', await until(async () => (await shown(page)).trim() === 'The first sentence.', 6000), (await shown(page)).trim())
  await shot(page, 'editor-save-E-after-undo')
  // Typing again after that is a normal edit on top of the restored version: no conflict.
  await typeEnd(page, ' After the undo.')
  ok('E: typing after an undo saves without a conflict', await until(async () => (await serverText(s.page.id)).includes('After the undo.'), 8000) && (await page.locator('[data-save-status=conflict]').count()) === 0)
  await page.context().close()
}

// ---- F. Two windows: a conflict keeps both versions -------------------------------------------------------------------------
for (const choice of ['keep', 'theirs']) {
  const s = await scenario('Shared start.')
  const ctx = (await view(WIDE)).ctx
  const a = await ctx.newPage()
  const b = await ctx.newPage()
  for (const p of [a, b]) p.on('dialog', (d) => d.accept().catch(() => {}))
  await a.goto(`${O}/?p=${s.person.id}`); await a.getByRole('tab', { name: 'Biography' }).click({ timeout: 60000 }); await editor(a).waitFor()
  await b.goto(`${O}/?p=${s.person.id}`); await b.getByRole('tab', { name: 'Biography' }).click({ timeout: 60000 })
  await editor(b).waitFor({ timeout: 30000 })
  await sleep(500)
  // Window B never learns of the change in time: its reads fail from here on, as on a bad line.
  await b.route(/\/api\/v1\/pages\/[^/?]+$/, (r) => (r.request().method() === 'GET' ? r.abort() : r.fallback()))
  await typeEnd(a, ' Window A wrote this.')
  await until(async () => (await serverText(s.page.id)).includes('Window A'), 6000)
  await typeEnd(b, ' Window B wrote that.')
  ok(`F ${choice}: the second window is stopped with a choice, not a silent overwrite`, await until(async () => (await kind(b)) === 'conflict', 8000))
  ok(`F ${choice}: the server still has window A's text`, (await serverText(s.page.id)).includes('Window A') && !(await serverText(s.page.id)).includes('Window B'))
  ok(`F ${choice}: window B's text is still on its screen`, (await shown(b)).includes('Window B wrote that.'))
  await shot(b, `editor-save-F-conflict-${choice === 'keep' ? '914' : '914b'}`)
  // The line comes back; the first reading of the other version failed on the bad line, and Compare reads it again.
  await b.unroute(/\/api\/v1\/pages\/[^/?]+$/)
  await b.getByRole('button', { name: 'Compare' }).click()
  await b.locator('[data-compare]').waitFor({ timeout: 8000 })
  const text = await b.locator('[data-compare]').innerText()
  ok(`F ${choice}: Compare shows both versions`, text.includes('Window A wrote this.') && text.includes('Window B wrote that.'))
  await sleep(500)
  await shot(b, 'editor-save-F-compare-914')
  await b.keyboard.press('Escape')
  if (choice === 'keep') {
    await b.getByRole('button', { name: 'Keep mine', exact: true }).click()
    ok('F keep: mine is saved', await until(async () => (await serverText(s.page.id)).includes('Window B wrote that.'), 8000))
    // The replaced version is in the history: one undo brings window A's text back.
    const top = (await api('history?limit=5')).find((h) => !h.undoOf && h.summary.includes('Notes'))
    await api(`history/${top.id}/undo`, {})
    ok('F keep: the replaced version is one Undo away in the history', (await serverText(s.page.id)).includes('Window A wrote this.'))
  } else {
    await b.getByRole('button', { name: /^Use theirs/ }).click()
    ok('F theirs: window B now shows window A\'s text', await until(async () => (await shown(b)).includes('Window A wrote this.') && !(await shown(b)).includes('Window B wrote that.'), 8000))
    const all = await api(`persons/${s.person.id}/pages`)
    const copy = all.find((p) => p.title.includes('my version'))
    ok('F theirs: and mine is kept as a new page beside it', !!copy && (await serverText(copy.id)).includes('Window B wrote that.'), JSON.stringify(all.map((p) => p.title)))
    ok('F theirs: the original page is unchanged', !(await serverText(s.page.id)).includes('Window B'))
  }
  await ctx.close()
}

// ---- G. A blank new page is not kept - unless it has something in it ----------------------------------------------------------
{
  const s = await scenario('Root page.', { second: 'Child text.' })
  const { page } = await view(WIDE)
  await openPage(page, s)
  await newPage(page)
  await sleep(1200)
  const made = (await api(`persons/${s.person.id}/pages`)).find((p) => p.title === '' && p.id !== s.page.id)
  ok('G: a new page was made', !!made)
  // Text arrives in it from another window; this window never typed in it.
  await api(`pages/${made.id}`, { content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Written elsewhere meanwhile.', styles: {} }] }] }, 'PATCH')
  await page.locator('aside.panel').getByRole('button', { name: 'Close', exact: true }).first().click()
  await sleep(1500)
  ok('G: closing the card did not delete a page that has text', (await api(`persons/${s.person.id}/pages`)).some((p) => p.id === made.id) && (await serverText(made.id)).includes('Written elsewhere'))
  await page.context().close()
}
{
  const s = await scenario('Root page.', { second: 'Child text.' })
  const { page } = await view(WIDE)
  await openPage(page, s)
  await newPage(page)
  await sleep(1200)
  const made = (await api(`persons/${s.person.id}/pages`)).find((p) => p.title === '' && p.id !== s.page.id)
  await page.locator('aside.panel').getByRole('button', { name: 'Close', exact: true }).first().click()
  await sleep(1500)
  ok('G: a page that stayed blank is dropped when the card closes', !!made && !(await api(`persons/${s.person.id}/pages`)).some((p) => p.id === made.id))
  await page.context().close()
}

// ---- H. The History panel takes back a page edit exactly, also after a reload -----------------------------------------------
{
  const s = await scenario('Original text of the page.')
  const { page } = await view(WIDE)
  await openPage(page, s)
  // Edit the original paragraph. Document End lands on the trailing empty block, which only adds a paragraph.
  await editor(page).getByText('Original text of the page.', { exact: true }).first().click()
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End')
  await page.keyboard.type(' First burst.')
  await until(async () => (await serverText(s.page.id)).includes('First burst.'), 6000)
  await sleep(800)
  await page.keyboard.type(' Still the same burst.')
  await until(async () => (await serverText(s.page.id)).includes('Still the same'), 6000)
  await page.reload()
  await editor(page).waitFor({ timeout: 30000 })
  ok('H: after a reload the saved text is there, no draft is offered', (await shown(page)).includes('Still the same burst.') && (await page.locator('[data-draft-offer]').count()) === 0)
  await page.locator('aside.panel').getByRole('button', { name: 'Person actions', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Change history' }).first().click({ timeout: 8000 })
  const row = page.locator('aside.panel [class~="group/row"]').first()
  const undo = row.getByRole('button', { name: 'Roll back this change', exact: true })
  await undo.click({ timeout: 10000 })
  const question = page.getByRole('alertdialog', { name: 'Undo this change?' })
  await question.waitFor()
  ok('H: confirmation shows both the saved text and what undo will restore', (await question.locator('del').innerText()).includes('Still the same burst.') && (await question.locator('ins').innerText()) === 'Original text of the page.')
  await question.getByRole('button', { name: 'Keep it' }).click()
  ok('H: cancelling leaves the saved text in place', (await serverText(s.page.id)).includes('Still the same burst.'))
  await undo.click()
  await question.getByRole('button', { name: 'Roll back', exact: true }).click()
  ok('H: the History panel brings back the text from before the burst, exactly', await until(async () => (await serverText(s.page.id)) === 'Original text of the page.', 8000), await serverText(s.page.id))
  await page.getByRole('tab', { name: 'Biography' }).click()
  await editor(page).waitFor({ timeout: 10000 })
  ok('H: and the page shows it', await until(async () => (await shown(page)).trim() === 'Original text of the page.', 6000), (await shown(page)).trim())
  await page.context().close()
}

await br.close()
finish()
