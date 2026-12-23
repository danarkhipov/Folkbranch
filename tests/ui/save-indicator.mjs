// The save indicator in the main bar: a status that moves, not a button. At rest it is a faint cloud with a check that cannot be
// focused or pressed; saving shows a rising arrow (only for a save that lasts), saved draws a check with "Saved" and then rests;
// offline shows a crossed cloud; only a state with something to do (a refused change) is a real button. Nothing in the bar moves
// when the state changes. Reduced motion: the same icons, no animation. Driven by delaying, aborting and refusing the sync push.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(100) } return false }
// A phone's bar has no indicator (its states are badges on the More button: tests/ui/phone-bar.mjs).
const SIZES = [['1440', { width: 1440, height: 900 }], ['914', { width: 914, height: 900 }]]
const PUSH = '**/api/v1/sync/push'
const br = await browser()
let n = 0

for (const [label, size] of SIZES) {
  const person = await api('persons', { person: { givenName: `Indicator${++n}`, surname: 'Testing', sex: 'F', living: false, birthDate: '1900', deathDate: '1980' } })
  const { page, ctx, errors } = await open(br, size)
  await page.goto(`${O}/?p=${person.id}`)
  await page.getByRole('tab', { name: 'Details' }).click({ timeout: 60000 })
  if (size.width <= 1024) await page.locator('[data-test=edit-basics]').click()
  await page.locator('#f-birth-place').waitFor({ timeout: 20000 })
  const ind = page.locator('[data-sync-status]').first()
  const view = () => ind.getAttribute('data-sync-view').catch(() => null)
  const anchor = async () => { // what stands left of the slot: the family name, or the logo where the name is folded away
    const box = await page.locator('.main-bar .family-name:visible, .main-bar .bar-logo:visible').first().boundingBox()
    const ico = await page.locator('.sync-ico').first().boundingBox().catch(() => null)
    return { x: Math.round(box?.x ?? -1), icoW: ico ? Math.round(ico.width) : 0, icoH: ico ? Math.round(ico.height) : 0 }
  }
  const snap = async (name) => { await until(async () => (await page.locator('.fb-loader').count()) === 0, 8000); await shot(page, name) }
  const edit = async (v) => { await page.locator('#f-birth-place').fill(v); await page.keyboard.press('Tab') }

  // ---- 1. At rest: quiet, and not a button ------------------------------------------------------------------------------
  ok(`${label} rest: quiet cloud with a check`, await until(async () => (await view()) === 'resting', 10000), String(await view()))
  ok(`${label} rest: the one tooltip says all is saved`, (await ind.getAttribute('title')) === 'All changes saved')
  const tag = await ind.evaluate((e) => ({ tag: e.tagName, role: e.getAttribute('role'), tabindex: e.getAttribute('tabindex'), cursor: getComputedStyle(e).cursor, inside: !!e.closest('button, a, [role=button]') }))
  ok(`${label} rest: not a button, link or focus stop`, tag.tag === 'SPAN' && tag.role !== 'button' && tag.tabindex === null && !tag.inside, JSON.stringify(tag))
  ok(`${label} rest: the default cursor`, tag.cursor === 'default', tag.cursor)
  ok(`${label} rest: nothing named as a button in the slot`, (await page.getByRole('button', { name: /All changes saved|Saved/ }).count()) === 0)
  await ind.evaluate((e) => e.focus?.())
  ok(`${label} rest: cannot take focus`, !(await ind.evaluate((e) => e === document.activeElement)))
  ok(`${label} rest: inside a polite status for screen readers`, (await page.locator('[role="status"][aria-live="polite"] [data-sync-status]').count()) === 1)
  ok(`${label} rest: the cloud-check icon`, (await ind.locator('svg.lucide-cloud-check').count()) === 1)
  const base = await anchor()
  ok(`${label} rest: the icon box has a fixed size`, base.icoW === 20 && base.icoH === 20, JSON.stringify(base))
  if (label === '914') await shot(page, 'save-indicator-rest-914')

  // ---- 2. Saving: a delayed save shows the moving icon, then the drawn check, then rest ---------------------------------
  let release
  const gate = new Promise((r) => { release = r })
  await page.route(PUSH, async (route) => { await gate; await route.continue() })
  await edit(`Slow ${label}`)
  ok(`${label} saving: not at once (a quick save shows no spinner)`, (await view()) === 'resting', String(await view()))
  ok(`${label} saving: after the guard the cloud-upload icon shows`, await until(async () => (await view()) === 'saving', 3000), String(await view()))
  const anim = await ind.locator('svg.sync-up > path').first().evaluate((e) => getComputedStyle(e).animationName).catch(() => 'missing')
  ok(`${label} saving: the arrow is animated`, anim !== 'none' && anim !== 'missing', anim)
  ok(`${label} saving: still not a button`, (await ind.evaluate((e) => e.tagName)) === 'SPAN')
  if (label === '1440') ok(`${label} saving: the words say Saving…`, (await ind.innerText()).includes('Saving'), await ind.innerText())
  ok(`${label} saving: the slot has not moved`, JSON.stringify(await anchor()) === JSON.stringify(base), JSON.stringify(await anchor()))
  await snap(`save-indicator-saving-${label}`)
  release()
  ok(`${label} saved: the check shows`, await until(async () => (await view()) === 'saved', 8000), String(await view()))
  await sleep(700)
  const draw = await ind.locator('svg.sync-check > path').first().evaluate((e) => getComputedStyle(e).animationName).catch(() => 'missing')
  ok(`${label} saved: the check path is drawn on (animation ran)`, draw.includes('sync-draw') || (await view()) !== 'saved', draw)
  if (label === '1440') ok(`${label} saved: the word Saved`, (await ind.innerText()).includes('Saved'), await ind.innerText())
  ok(`${label} saved: the slot has not moved`, JSON.stringify(await anchor()) === JSON.stringify(base), JSON.stringify(await anchor()))
  await shot(page, `save-indicator-saved-${label}`)
  ok(`${label} saved: it settles to rest after about 2.5 s`, await until(async () => (await view()) === 'resting', 5000), String(await view()))
  const resting = Date.now()
  await page.unroute(PUSH)
  ok(`${label} saved: the server has the value`, (await api('graph')).persons.find((p) => p.id === person.id).birthPlace === `Slow ${label}`)

  // ---- 3. A quick save: no spinner, straight to the check ---------------------------------------------------------------
  await edit(`Quick ${label}`)
  ok(`${label} quick: saved without a spinner`, await until(async () => (await view()) === 'saved', 5000))
  ok(`${label} quick: then rests`, await until(async () => (await view()) === 'resting', 5000))

  // ---- 4. Reduced motion: the same icons, no animation -------------------------------------------------------------------
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route(PUSH, async (route) => { await sleep(1200); await route.continue() })
  await edit(`Calm ${label}`)
  ok(`${label} reduced motion: still shows it is saving`, await until(async () => (await view()) === 'saving', 3000))
  const still = await ind.locator('svg.sync-up > path').first().evaluate((e) => getComputedStyle(e).animationName).catch(() => 'missing')
  ok(`${label} reduced motion: no animation on the arrow`, still === 'none', still)
  ok(`${label} reduced motion: the check is not animated either`, await until(async () => (await view()) === 'saved', 8000) && (await ind.locator('svg.sync-check > path').first().evaluate((e) => getComputedStyle(e).animationName)) === 'none')
  await page.unroute(PUSH)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await until(async () => (await view()) === 'resting', 5000)

  // ---- 5. Offline: a crossed cloud, still not a button ----------------------------------------------------------------------
  await ctx.setOffline(true)
  await edit(`Offline ${label}`)
  ok(`${label} offline: the crossed cloud`, await until(async () => (await view()) === 'offline', 8000), String(await view()))
  ok(`${label} offline: cloud-off icon, not a button`, (await ind.locator('svg.lucide-cloud-off').count()) === 1 && (await ind.evaluate((e) => e.tagName)) === 'SPAN')
  ok(`${label} offline: the tooltip says how many changes wait`, /Offline: 1 changes? will be saved when you reconnect/.test((await ind.getAttribute('title')) ?? ''), String(await ind.getAttribute('title')))
  ok(`${label} offline: the slot has not moved`, (await anchor()).x === base.x)
  await shot(page, `save-indicator-offline-${label}`)
  await ctx.setOffline(false)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  ok(`${label} online again: saved, then rest`, await until(async () => (await view()) === 'saved' || (await view()) === 'resting', 15000))
  await until(async () => (await view()) === 'resting', 6000)

  // ---- 6. A refused change is the one state that is a button ---------------------------------------------------------------------
  await page.route(PUSH, async (r) => {
    const body = JSON.parse(r.request().postData() ?? '{}')
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: body.mutations.map((m) => ({ id: m.id, status: 'rejected', httpStatus: 404, error: 'not found' })) }) })
  })
  await ctx.setOffline(true)
  await edit(`Refused ${label}`)
  await until(async () => (await view()) === 'offline', 8000)
  await ctx.setOffline(false)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  ok(`${label} refused: the indicator needs attention`, await until(async () => (await view()) === 'error', 15000), String(await view()))
  const btn = page.locator('button[data-sync-status]')
  ok(`${label} refused: it is a real button with an accessible name`, (await btn.count()) === 1 && /Couldn.t save/.test((await btn.getAttribute('aria-label')) ?? ''), String(await btn.getAttribute('aria-label')))
  ok(`${label} refused: the slot has not moved`, (await anchor()).x === base.x)
  if (label === '1440') ok(`${label} refused: the button says Resolve`, (await btn.innerText()).includes('Resolve'), await btn.innerText())
  await shot(page, `save-indicator-error-${label}`)
  await btn.click()
  await page.locator('[data-sync-panel]').waitFor({ timeout: 5000 })
  await page.getByRole('button', { name: 'Discard (keep a copy)' }).click()
  ok(`${label} refused: discarded, back to a quiet status`, await until(async () => (await page.locator('span[data-sync-status]').count()) === 1, 8000))
  await page.unroute(PUSH)
  ok(`${label}: no page errors`, errors.length === 0, errors.join(' | '))
  void resting
  await ctx.close()
}
await br.close()
finish()
