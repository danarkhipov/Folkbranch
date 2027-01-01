// The owner's page of access: who sees living relatives, what each link and key may do, and where each is changed, all on one page.
// Someone else is signed out everywhere, a key is trusted and no longer trusted from its line, the log says so. An editor and a
// reader have no such page, and a reader is told only what concerns them. Phone and laptop, long names, also by keyboard alone.
import { cookiesFor } from './serve.mjs'
import { browser, COOKIE, finish, ok, open, O, pressBar, shot, sleep, SIZES } from './lib.mjs'

const api = (path, init = {}, cookie = COOKIE) => fetch(`${O}/api/v1/${path}`, { ...init, headers: { origin: O, cookie, 'content-type': 'application/json' } })
const post = async (path, body) => (await api(path, { method: 'POST', body: JSON.stringify(body) })).json()
/** Signs somebody in on a device of theirs, by a fresh link. */
const signIn = async (invite) => {
  const { token } = await post('invites', invite)
  const r = await fetch(`${O}/api/auth/family/accept`, { method: 'POST', headers: { origin: O, 'content-type': 'application/json' }, body: JSON.stringify({ token }) })
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
}
const EDITOR = 'Wilhelmina Maximiliane Featherstonehaugh-Schwarzenberger', READER = 'Uncle Bob'
await signIn({ name: EDITOR, role: 'editor' })
const reader = await signIn({ name: READER, role: 'reader' })
await api('settings', { method: 'PATCH', body: JSON.stringify({ assistantEnabled: '1' }) })
const people = (await (await api('graph')).json()).persons
const dead = people.find((p) => !p.living), alive = people.find((p) => p.living)
await post('shares', { name: 'Neighbours' })
await post('story-requests', { personId: dead.id, tellerName: 'Aunt Nina', question: '' })
await post('tokens', { name: 'Robot', role: 'editor', review: false })
await post('tokens', { name: 'Calendar', role: 'reader' })

for (let i = 0; i < 5; i++) await post('invites', { name: `Pending ${i}`, role: 'reader' })
const br = await browser()
const opened = async (page) => { await page.goto(O + '/'); await page.locator('.pcard').first().waitFor({ timeout: 60000 }); await page.locator('.fb-loader').waitFor({ state: 'detached', timeout: 60000 }) }
const section = (page, name) => page.locator('[data-settings-scroll] section').filter({ has: page.getByRole('heading', { name, exact: true }) })
const row = (page, name) => page.locator('[data-card-row]').filter({ hasText: name }).first()

for (const size of ['phone-390', 'desktop-1440']) {
  const before = await signIn({ name: EDITOR, role: 'editor', userId: (await (await api('users')).json()).find((u) => u.name === EDITOR).id })
  const { page, ctx, errors } = await open(br, SIZES[size])
  await opened(page)
  await pressBar(page, /^Settings/)
  const extraSettings = (r) => r.method() === 'GET' && new URL(r.url()).pathname === '/api/v1/settings'
  const settingsReads = []
  page.on('request', (r) => { if (extraSettings(r)) settingsReads.push(r) })
  await page.getByRole('button', { name: /^Users and access/ }).first().click()
  const answer = page.locator('[data-test="sees-living"]')
  await answer.waitFor()
  await sleep(300)
  await shot(page, `access-overview-${size}`)
  const said = await answer.innerText()
  ok(`${size}: the page opens with who sees living relatives: people, keys and the assistant`, said.includes(EDITOR) && said.includes('Robot') && /assistant.*goes to/i.test(said) && !said.includes(READER) && !said.includes('Calendar'), said)
  const says = async (name) => (await row(page, name).innerText()).replace(/\s+/g, ' ')
  ok(`${size}: a reader's line and a link's say that the living are hidden`, /Living relatives are hidden/.test(await says(READER)) && /Living relatives are hidden/.test(await says('Neighbours')))
  ok(`${size}: a key's line says what it does by itself`, /Sees everyone.*Changes apply at once, deletions wait for review/.test(await says('Robot')) && /Read only/.test(await says('Calendar')))
  ok(`${size}: nothing is wider than the page`, await page.evaluate(() => { const s = document.querySelector('[data-settings-scroll]'); return s.scrollWidth <= s.clientWidth && document.documentElement.scrollWidth <= innerWidth }))
  const small = await page.locator('[data-settings-scroll]').evaluate((s, touch) => [...s.querySelectorAll('button, [role=combobox]')].filter((b) => b.checkVisibility() && b.getBoundingClientRect().height < (touch ? 40 : 24)).map((b) => b.textContent), size.startsWith('phone'))
  ok(`${size}: every control is big enough to press`, !small.length, small.join(' | '))

  const filter = page.getByRole('searchbox', { name: 'Search by name…' })
  await filter.fill('pending 3')
  const pending = section(page, 'Pending invitations')
  ok(`${size}: search keeps invitations separate from signed-in people`, await pending.getByText('Pending 3', { exact: true }).isVisible() && await pending.locator('[data-card-row]').count() === 1 && !(await section(page, 'People with access').locator('[data-card-row]').count()))
  await filter.fill('')
  const keys = section(page, 'Keys for programs')
  await keys.getByRole('button', { name: 'Make a key' }).click()
  const keyForm = keys.getByRole('group', { name: 'Make a key' })
  await keyForm.waitFor()
  ok(`${size}: key creation opens here and defaults to read-only`, await keyForm.getByRole('combobox', { name: 'What they can do' }).innerText() === 'Read only')
  const draft = keyForm.getByRole('textbox').first()
  await draft.fill('Notes')
  await page.getByRole('button', { name: 'Invite someone' }).click()
  const inviting = page.getByRole('group', { name: 'Invite someone' })
  const inviteName = inviting.getByRole('textbox').first()
  await inviteName.fill('Alex')
  const cardChoice = inviting.getByRole('button', { name: 'Their card on the chart (optional)' })
  await cardChoice.click()
  const cards = page.locator('[data-picker-list]')
  await cards.getByRole('option').first().click()
  await inviting.getByRole('button', { name: 'Unlink their card' }).click()
  ok(`${size}: clearing the draft card keeps the name and removes the living-person exception`,
    await inviteName.inputValue() === 'Alex' && (await cardChoice.innerText()).trim() === 'Choose a card' && !/one living person in full/.test(await inviting.innerText()))
  await inviteName.focus()
  await page.keyboard.press('Escape')
  ok(`${size}: Escape closes the focused invitation and keeps the key draft`, !await inviting.count() && await keyForm.isVisible() && await draft.inputValue() === 'Notes')
  await page.keyboard.press('Escape')
  await keyForm.waitFor({ state: 'detached' })
  const allow = page.getByRole('switch', { name: 'Allow readers' })
  await allow.waitFor()
  ok(`${size}: the access overview supplies the assistant switches without another settings request`, !settingsReads.length)
  for (const on of [true, false]) {
    const changed = page.waitForResponse((r) => r.url().endsWith('/api/v1/settings') && r.request().method() === 'PATCH')
    await allow.click()
    await changed
    await page.locator(`[role=switch][aria-label="Allow readers"][aria-checked="${on}"]`).waitFor()
    ok(`${size}: owner sets reader access to the assistant here (${on})`, (await (await api('access')).json()).assistant.readers === on)
  }

  // Trusting a key with deletions asks; taking the trust back does not.
  const question = page.getByRole('alertdialog')
  await row(page, 'Robot').getByRole('button', { name: 'Trust with deletions' }).click()
  await question.waitFor()
  ok(`${size}: trusting a key says what will skip review`, /skips review/.test(await question.innerText()))
  await question.getByRole('button', { name: 'Trust with deletions' }).click()
  await row(page, 'Robot').getByText('Changes and deletions apply at once').waitFor({ timeout: 10000 })
  await row(page, 'Robot').getByRole('button', { name: 'Stop trusting with deletions' }).click()
  await row(page, 'Robot').getByText('deletions wait for review').waitFor({ timeout: 10000 })
  ok(`${size}: a key given earlier is trusted and no longer trusted from its line`, true)

  // A new link leaves the old devices in, says so, and offers to sign them out.
  await page.getByRole('button', { name: `More: ${EDITOR}` }).click()
  await page.getByRole('menuitem', { name: 'New sign-in link' }).click()
  const list = section(page, 'People with access')
  await list.getByText(/stay signed in/).waitFor({ timeout: 10000 })
  ok(`${size}: a new link says that the old devices stay signed in`, true)
  await list.getByText(/stay signed in/).scrollIntoViewIfNeeded()
  await shot(page, `access-new-link-${size}`)
  ok(`${size}: the editor is in`, (await api('me', {}, before)).status === 200)
  await list.getByRole('button', { name: 'Sign out on all devices' }).click()
  await question.waitFor()
  ok(`${size}: signing out asks, with what stays`, /role and their edits stay/.test(await question.innerText()))
  await sleep(300)
  await shot(page, `access-sign-out-${size}`)
  await question.getByRole('button', { name: 'Sign out on all devices' }).click()
  await row(page, EDITOR).getByText('Not signed in on any device').waitFor({ timeout: 10000 })
  ok(`${size}: every device of theirs is out, and the reader's is not`, (await api('me', {}, before)).status === 401 && (await api('me', {}, reader)).status === 200)

  // Whose card it is: chosen on the line, asked about, and taken back from the menu.
  await row(page, READER).getByRole('button', { name: 'Link to their card' }).click()
  const picker = page.locator('[data-radix-popper-content-wrapper]').last()
  await picker.locator('input').fill(alive.givenName)
  await picker.locator('[cmdk-item], [role=option]').first().click()
  await question.waitFor()
  ok(`${size}: linking a reader's card says that they will see that living person`, /one living person in full/.test(await question.innerText()))
  await question.getByRole('button', { name: 'Link the card' }).click()
  await row(page, READER).getByText(/except their own card/).waitFor({ timeout: 10000 })
  await page.getByRole('button', { name: `More: ${READER}` }).click()
  await page.getByRole('menuitem', { name: 'Unlink their card' }).click()
  await row(page, READER).getByRole('button', { name: 'Link to their card' }).waitFor({ timeout: 10000 })
  ok(`${size}: and it is taken back from the menu`, true)

  // The log, folded until asked for.
  await page.getByText('Access log', { exact: true }).click()
  await page.getByText(`Signed out on all devices: ${EDITOR}`).last().waitFor({ timeout: 10000 })
  await page.getByText('Key no longer trusted with deletions: Robot').first().waitFor()
  ok(`${size}: the log has both, with who and when`, /Ann/.test(await row(page, `Signed out on all devices: ${EDITOR}`).innerText()))
  await page.getByText('Access log', { exact: true }).scrollIntoViewIfNeeded()
  await shot(page, `access-log-${size}`)

  // By keyboard: a form opens, takes the focus, Escape closes it and gives the focus back, and the settings stay open.
  const invite = page.getByRole('button', { name: 'Invite someone' })
  await invite.focus()
  await page.keyboard.press('Enter')
  const form = page.getByRole('group', { name: 'Invite someone' })
  await form.waitFor()
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab')
  ok(`${size}: the keyboard goes into the form that opened`, await form.evaluate((f) => f.contains(document.activeElement) && document.activeElement.tagName === 'INPUT'))
  await page.keyboard.press('Escape')
  await form.waitFor({ state: 'detached' })
  ok(`${size}: Escape closes the form alone`, await invite.evaluate((b) => b === document.activeElement) && await answer.isVisible())
  ok(`${size}: no script error`, !errors.length, errors.join(' | '))
  await ctx.close()
}

for (const [who, cookie] of [['editor', await signIn({ name: 'Second editor', role: 'editor' })], ['reader', reader]]) for (const size of ['phone-390', 'desktop-1440']) {
  const { page, ctx, errors } = await open(br, SIZES[size])
  await ctx.clearCookies()
  await ctx.addCookies(cookiesFor(O, cookie))
  await opened(page)
  await pressBar(page, /^Settings/)
  const nav = page.locator('.settings-window nav')
  await page.locator('.settings-window').waitFor()
  await sleep(600)
  const go = async (name) => { const back = page.locator('[data-settings-back]:visible'); if (await back.count()) { await back.click(); await sleep(200) } await nav.getByRole('button', { name }).click(); await sleep(500); return page.locator('[data-settings-scroll]').innerText() }
  ok(`${who} ${size}: has no page of access, and the server refuses it`, (await nav.getByRole('button', { name: 'Users and access' }).count()) === 0 && (await api('access', {}, cookie)).status === 403 && (await api('access/log', {}, cookie)).status === 403)
  const data = await go('Data and backups')
  ok(`${who} ${size}: hears whose server it is, not "your server"`, /server of whoever owns this archive/.test(data) && !/your server|keys encrypted/.test(data))
  const tips = await go('Features and tips')
  ok(`${who} ${size}: is not told of what only the owner can switch on`, !/Outside programs|Cloud transcription|your own key/.test(tips) && /Map of places/.test(tips))
  if (who === 'reader') ok(`${who} ${size}: nor of what only editors do`, !/Duplicates|Add a parent|Drop a tree file/i.test(tips) && !/Programs over MCP/.test(data))
  await shot(page, `access-${who}-${size}`)
  ok(`${who} ${size}: no script error`, !errors.length, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
