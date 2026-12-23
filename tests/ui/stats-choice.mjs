// The one question about the daily summary: a screen of its own before the app (on an archive set up before, and as the last
// step of setting one up), two buttons alike, the real message to read first, the answer kept, nobody but the owner asked,
// and nothing from the browser to anyone else. At the width of a phone, a tablet and a laptop (FG_SIZE).
import { browser, finish, ok, O, COOKIE, pressBar, shot, sleep } from './lib.mjs'
import { cookiesFor, startApp } from './serve.mjs'

const SIZES = { 'phone-390': { width: 390, height: 844 }, 'tablet-820': { width: 820, height: 1180 }, 'desktop-1440': { width: 1440, height: 900 } }
const name = process.env.FG_SIZE ?? 'desktop-1440'
const size = SIZES[name]
const touch = name !== 'desktop-1440'
const br = await browser()
const outside = [], errors = []

async function open(base, cookie) {
  const ctx = await br.newContext({ viewport: size, isMobile: name === 'phone-390', hasTouch: touch, deviceScaleFactor: touch ? 2 : 1, locale: 'en-GB' })
  if (cookie) await ctx.addCookies(cookiesFor(base, cookie))
  await ctx.addCookies([{ name: 'folkbranch-lang', value: 'en', url: base }])
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)))
  page.on('request', (r) => { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol) && !['127.0.0.1', 'localhost'].includes(u.hostname)) outside.push(u.hostname) })
  return { page, ctx }
}
const asked = (page) => page.locator('[data-test="stats-consent"]')
const app = (page) => page.locator('.pcard').first()
const press = (locator) => (touch ? locator.tap() : locator.click())

/** The screen as it must be, whichever way it was reached. */
async function looks(page, where) {
  const box = asked(page)
  await box.waitFor({ timeout: 60000 })
  const yes = box.getByRole('button', { name: 'Yes, I’ll help' }), no = box.getByRole('button', { name: 'No, thanks' })
  const [a, b] = [await yes.boundingBox(), await no.boundingBox()]
  ok(`the two answers are the same size, at least 44 px high and apart: ${where}`, Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1 && a.height >= 44 && b.x - (a.x + a.width) >= 8, JSON.stringify([a, b]))
  ok(`and look the same: ${where}`, await yes.getAttribute('class') === await no.getAttribute('class'))
  ok(`nothing is chosen or focused beforehand: ${where}`, await page.evaluate(() => document.activeElement === document.body) && await box.locator('[aria-pressed], [aria-checked], input').count() === 0)
  const over = await page.evaluate(() => { const m = document.querySelector('main'); return { y: m.scrollHeight - m.clientHeight, x: m.scrollWidth - m.clientWidth, page: document.documentElement.scrollHeight - innerHeight } })
  ok(`the screen does not scroll: ${where}`, over.y <= 1 && over.x <= 1 && over.page <= 1, JSON.stringify(over))
  const see = box.getByRole('button', { name: 'See what is sent' })
  ok(`"See what is sent" is a 44 px target: ${where}`, (await see.boundingBox()).height >= 44)
  return { yes, no, see }
}

/** The message as the screen shows it before any answer. */
async function preview(page, see, where) {
  await press(see)
  const dialog = page.getByRole('dialog')
  const pre = dialog.locator('pre')
  await pre.waitFor()
  await sleep(250)
  const json = JSON.parse(await pre.innerText())
  ok(`the real message is shown: ${where}`, json.v === 2 && Object.keys(json).sort().join() === 'active,age,arch,assistant,errors,features,id,lang,os,people,run,v,version' && Object.keys(json.features).length === 8, JSON.stringify(json))
  ok(`no id exists before a yes: ${where}`, !/^[0-9a-f-]{36}$/.test(json.id), json.id)
  const d = await dialog.boundingBox()
  ok(`the message fits the screen, scrolling in its own box: ${where}`, d.y >= 0 && d.y + d.height <= size.height && d.x >= 0 && d.x + d.width <= size.width, JSON.stringify(d))
  await shot(page, `stats-preview-${where}`)
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
}

// ── An archive that was set up before: asked once, on the owner's next visit ───────────────────────
{
  // Yes on the tablet and the laptop, no on the phone: both answers are walked.
  const agree = name !== 'phone-390'
  const { page, ctx } = await open(O, COOKIE)
  await page.goto(O + '/')
  const { yes, no, see } = await looks(page, name)
  ok(`the app waits behind the question: ${name}`, await page.locator('.pcard').count() === 0)
  await shot(page, `stats-consent-${name}`)
  await preview(page, see, name)

  // Nobody else is asked: an editor who was invited goes straight in.
  const post = (path, body, headers = {}) => fetch(O + path, { method: 'POST', headers: { origin: O, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
  const invite = await (await post('/api/v1/invites', { name: 'Ed', role: 'editor' }, { cookie: COOKIE })).json()
  const accepted = await post('/api/auth/family/accept', { token: invite.token })
  const editor = await open(O, accepted.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '))
  await editor.page.goto(O + '/')
  await app(editor.page).waitFor({ timeout: 60000 })
  ok(`an editor is not asked: ${name}`, await asked(editor.page).count() === 0)
  await editor.ctx.close()

  await press(agree ? yes : no)
  await app(page).waitFor({ timeout: 60000 })
  ok(`answering opens the app: ${name}`, await asked(page).count() === 0)
  await page.reload()
  await app(page).waitFor({ timeout: 60000 })
  ok(`it is not asked again: ${name}`, await asked(page).count() === 0)
  // The mark of the opening screen still lies over the app for a moment.
  await page.locator('.fb-loader-screen').waitFor({ state: 'detached', timeout: 60000 })

  await pressBar(page, /^Settings/)
  const dialog = page.getByRole('dialog')
  await dialog.waitFor({ timeout: 20000 })
  await press(dialog.locator('nav .settings-item[title="General settings"]'))
  const box = dialog.locator('[data-test="stats-settings"]')
  const toggle = box.getByRole('switch', { name: 'Send a short summary once a day' })
  await toggle.waitFor()
  ok(`Settings show the answer: ${name}`, await toggle.getAttribute('aria-checked') === String(agree))
  await press(box.getByRole('button', { name: 'See what is sent' }))
  const pre = dialog.locator('[data-test="stats-payload"] pre')
  const json = JSON.parse(await pre.innerText())
  ok(`an id is there only after a yes: ${name}`, /^[0-9a-f-]{36}$/.test(json.id) === agree, json.id)
  const over = await page.evaluate(() => { const col = document.querySelector('[data-settings-scroll]'); return { column: col.scrollWidth - col.clientWidth, page: document.documentElement.scrollWidth - innerWidth } })
  ok(`Settings do not scroll sideways: ${name}`, over.column <= 1 && over.page <= 1, JSON.stringify(over))
  await box.scrollIntoViewIfNeeded()
  await shot(page, `stats-settings-${name}`)
  ok(`a link to the privacy page is there: ${name}`, /PRIVACY\.md$/.test(await box.getByRole('link').getAttribute('href') ?? ''))
  await press(toggle)
  await page.waitForFunction((was) => document.querySelector('[data-test="stats-settings"] [role="switch"]')?.getAttribute('aria-checked') === was, String(!agree))
  ok(`the answer can be changed at any time: ${name}`, true)
  await ctx.close()
}

// ── A new archive: the question is the last step of setting it up ──────────────────────────────────
{
  const fresh = await startApp({ port: 3880 + Object.keys(SIZES).indexOf(name), claim: false, env: { FOLKBRANCH_STATS_URL: 'http://127.0.0.1:9/v1/ping', DO_NOT_TRACK: '0', CI: '', FOLKBRANCH_TELEMETRY: 'on' } })
  try {
    const { page, ctx } = await open(fresh.B, null)
    await page.goto(fresh.B + '/setup?code=ui-check')
    await page.getByLabel('Your name').fill('Ann')
    await page.getByLabel('Family name').fill('Woods')
    await press(page.getByRole('button', { name: 'Create archive' }))
    const { no } = await looks(page, `setup-${name}`)
    ok(`a new archive is not told of an older list: ${name}`, await page.locator('[data-test="stats-extended"]').count() === 0)
    await press(no)
    await asked(page).waitFor({ state: 'detached' })
    await page.locator('nav.main-bar').waitFor({ timeout: 60000 })
    ok(`after the answer the new archive opens: ${name}`, true)
    await ctx.close()
  } finally {
    await fresh.stop()
  }
}

ok(`the browser asked no one but this server: ${name}`, outside.length === 0, [...new Set(outside)].join(', '))
ok(`no page errors: ${name}`, errors.length === 0, errors.join(' | '))
await br.close()
finish()
