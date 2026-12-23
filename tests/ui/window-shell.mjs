// A window pressed before its file is here stands at once where it will be, at its final size and with its name; the mark
// comes only when the wait is long; nothing jumps when the window takes over. A hover or a press asks for the file before
// the click, and after the first screen the files follow by themselves: the windows open with the line cut.
import { browser, finish, ok, open, O, sleep, shot, SIZES } from './lib.mjs'

const br = await browser()
const CODE = '**/_next/static/**/*.js*'

/** Data Saver: nothing is fetched ahead, so a window's file is asked for only when it is pressed. */
const saveData = () => Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true, addEventListener() {}, removeEventListener() {} } })

async function fresh(size, { init } = {}) {
  const s = await open(br, size, { lang: 'en' })
  // Without the service worker: what is seen here is the page's own fetching.
  await s.ctx.route('**/sw.js', (r) => r.abort())
  if (init) await s.ctx.addInitScript(init)
  await s.page.goto(O)
  await s.page.locator('.pcard').first().waitFor({ timeout: 30000 })
  await sleep(1500)
  return s
}
/** Holds every file of code asked for from now on; `release` lets them through. */
async function hold(page) {
  const held = [], asked = []
  let open = false
  await page.route(CODE, (r) => { asked.push(r.request().url()); return open ? r.fallback() : void held.push(r) })
  return { asked, release: async () => { open = true; await Promise.all(held.splice(0).map((r) => r.fallback().catch(() => {}))) } }
}
/** The box as laid out (an entry animation's scale or slide is not a jump), and whether a person can see it. */
const boxOf = (page, selector) => page.locator(selector).last().evaluate((e) => ({ x: e.offsetLeft, y: e.offsetTop, w: e.offsetWidth, h: e.offsetHeight, seen: e.checkVisibility({ visibilityProperty: true }) }))
// On a phone Settings is a row of More (two taps), the rest of these are places of the bar or are checked on a wider screen.
const press = async (page, name) => {
  const b = page.locator(`button[aria-label="${name}"]:visible`).first()
  if (await b.count()) return b.click()
  await page.locator('nav.main-bar').getByRole('button', { name: /^More/ }).click()
  await page.locator(`.mobile-actions button[aria-label="${name}"]`).first().click()
}
const cardClick = (page) => page.evaluate(() => [...document.querySelectorAll('.pcard .card-main')].find((c) => { const r = c.getBoundingClientRect(); return c.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }).click())

const DIALOG = '[data-slot=dialog-content]'
// name, how it is opened, the finished window, how far its height may differ (a window as tall as what is in it)
const WINDOWS = [
  ['search', (p) => press(p, 'Search people'), DIALOG, 8],
  ['settings', (p) => press(p, 'Settings'), DIALOG, 2],
  ['print', (p) => press(p, 'Print or picture'), DIALOG, 24],
  ['overview', (p) => press(p, 'Family overview'), DIALOG, 24],
  ['history', (p) => press(p, 'History'), 'aside.side-sheet', 2],
  ['review', (p) => press(p, 'Review'), 'aside.side-sheet', 2],
  ['assistant', (p) => press(p, 'AI assistant'), 'aside.assistant', 2],
  ['the card', cardClick, 'aside.panel', 2],
]

for (const size of ['desktop-1440', 'tablet-768', 'phone-390']) {
  for (const [name, openIt, selector, slack] of WINDOWS) {
    const { page, ctx, errors } = await fresh(SIZES[size], { init: saveData })
    // On a small screen some buttons are under "More": those windows are checked where their button is.
    if (size === 'phone-390' && !['search', 'settings', 'assistant', 'the card', 'review'].includes(name)) { await ctx.close(); continue }
    const files = await hold(page)
    await openIt(page)
    await page.locator('[data-window-frame]').waitFor({ timeout: 5000 })
    const early = await page.locator('[data-lazy-loading]').count()
    const stand = await boxOf(page, '[data-window-frame]')
    const named = await page.locator('[data-window-frame]').last().evaluate((e) => (e.getAttribute('aria-label') ?? '') !== '' && e.querySelectorAll('button').length > 0)
    await sleep(600)
    const late = await page.locator('[data-lazy-loading]').count()
    await files.release()
    await page.locator('[data-window-frame]').waitFor({ state: 'detached', timeout: 30000 })
    await page.locator(selector).last().waitFor()
    await sleep(700)
    const real = await boxOf(page, selector)
    const off = { x: Math.abs(real.x - stand.x), y: Math.abs(real.y - stand.y), w: Math.abs(real.w - stand.w), h: Math.abs(real.h - stand.h) }
    ok(`${size} ${name}: the frame is named, seen, and waits before showing the mark`, named && stand.seen && !early && late === 1, `seen ${stand.seen}, mark at once ${early}, later ${late}`)
    // A window in the middle moves up or down by half of what its height differs by.
    ok(`${size} ${name}: the window takes its frame's place and size`, off.x <= 2 && off.w <= 2 && off.h <= slack && off.y <= Math.max(2, slack / 2 + 1), `${JSON.stringify(stand)} -> ${JSON.stringify(real)}`)
    ok(`${size} ${name}: no page errors`, !errors.length, errors.join(' | '))
    await ctx.close()
  }
}

// Escape and the close button work on a frame, and nothing is left behind.
{
  const { page, ctx } = await fresh(SIZES['desktop-1440'], { init: saveData })
  const files = await hold(page)
  await press(page, 'Settings')
  await page.locator('[data-window-frame]').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('[data-window-frame]').waitFor({ state: 'detached', timeout: 3000 })
  await press(page, 'Settings')
  await page.locator('[data-window-frame] button').click()
  await page.locator('[data-window-frame]').waitFor({ state: 'detached', timeout: 3000 })
  await files.release()
  await sleep(1000)
  ok('a closed frame stays closed when the file comes', (await page.locator(DIALOG).count()) === 0 && (await page.evaluate(() => getComputedStyle(document.body).pointerEvents)) !== 'none')
  await ctx.close()
}

// The focus: in the frame while it stands, then in the window, and back on the button when it is closed.
{
  const { page, ctx } = await fresh(SIZES['desktop-1440'], { init: saveData })
  const where = () => page.evaluate(() => { const a = document.activeElement; return { frame: !!a?.closest('[data-window-frame]'), window: !!a?.closest('[data-slot=dialog-content]'), name: a?.getAttribute('aria-label') } })
  for (const button of ['Search people', 'Settings']) {
    const files = await hold(page)
    await press(page, button)
    await page.locator('[data-window-frame]').waitFor()
    const standing = await where()
    await files.release()
    await page.locator('[data-window-frame]').waitFor({ state: 'detached' })
    await sleep(800)
    const open = await where()
    await page.keyboard.press('Escape')
    await page.locator(DIALOG).waitFor({ state: 'detached' })
    await sleep(300)
    const after = await where()
    // Search remembers who opened it and gives the focus back; the other dialogs have no trigger of Radix's to return to.
    ok(`${button}: the focus is in the frame, then in the window${button === 'Search people' ? ', then on its button again' : ''}`, standing.frame && open.window && (button !== 'Search people' || after.name === button), JSON.stringify({ standing, open, after }))
    await page.unroute(CODE)
    // The next window must still be missing, to stand on a frame again: each file is asked for once a page.
  }
  await ctx.close()
}

// On a phone a window opened from "More" closes that menu, frame or not.
{
  const { page, ctx } = await fresh(SIZES['phone-390'], { init: saveData })
  const files = await hold(page)
  await press(page, 'More')
  await page.getByRole('dialog', { name: 'More' }).locator('button[aria-label="Settings"], button[aria-label="Family overview"], button[aria-label="Print or picture"]').first().click()
  await page.locator('[data-window-frame]').waitFor()
  await sleep(500)
  ok('phone: the menu closes as the frame opens', (await page.getByRole('dialog', { name: 'More' }).count()) === 0)
  await files.release()
  await ctx.close()
}

// A press asks for the file before the click; a pointer passing over does too, unless data is being saved.
for (const [how, init, event] of [['a press', saveData, 'pointerdown'], ['a hover', () => Object.defineProperty(document, 'hidden', { get: () => true }), 'pointerover']]) {
  // (A page that says it is hidden keeps the background queue waiting, so only the pointer can have asked.)
  const { page, ctx } = await fresh(SIZES['desktop-1440'], { init })
  const files = await hold(page)
  await sleep(500)
  const before = files.asked.length
  await page.locator('button[aria-label="Settings"]:visible').first().dispatchEvent(event, { bubbles: true, pointerType: 'mouse' })
  await sleep(500)
  ok(`${how} on the button asks for the window's file, with no click`, files.asked.length > before && (await page.locator(DIALOG + ', [data-window-frame]').count()) === 0, `${files.asked.length - before} asked`)
  await files.release()
  await sleep(1500)
  const then = files.asked.length
  await press(page, 'Settings')
  await page.getByRole('dialog', { name: 'Settings' }).locator('nav button:visible').first().waitFor({ timeout: 15000 })
  ok(`${how}: the click then needs nothing more`, files.asked.length === then, `${files.asked.length - then} asked`)
  await ctx.close()
}

// Nothing is pressed: the files come by themselves, and the windows open with the line cut.
{
  const { page, ctx, errors } = await fresh(SIZES['desktop-1440'])
  let last = Date.now()
  page.on('requestfinished', (r) => { if (r.url().includes('/_next/static/')) last = Date.now() })
  // Longer than the queue may wait for a service worker before it starts.
  while (Date.now() - last < 6000) await sleep(250)
  await page.route(CODE, (r) => r.abort('connectionreset'))
  await page.evaluate(() => { window.__framed = 0; new MutationObserver(() => { if (document.querySelector('[data-window-frame], [data-lazy-failed]')) window.__framed++ }).observe(document.body, { childList: true, subtree: true }) })
  for (const [name, openIt, selector] of WINDOWS) {
    await openIt(page)
    await page.locator(selector).last().waitFor({ timeout: 10000 })
    await sleep(600)
    await shot(page, `window-shell-ahead-${name.replace(' ', '-')}`)
    ok(`fetched ahead: ${name} opens with the line cut, with no frame`, (await page.evaluate(() => window.__framed)) === 0 && (await page.locator('[data-lazy-failed]').count()) === 0)
    await page.keyboard.press('Escape')
    await page.locator(selector).last().waitFor({ state: 'hidden', timeout: 3000 }).catch(async () => { await page.locator(`${selector} button[aria-label="Close"]:visible`).first().click() })
    await sleep(400)
  }
  ok('fetched ahead: no page errors', !errors.length, errors.join(' | '))
  await ctx.close()
}

// The line drops while the files are still coming: the queue takes up again when it returns, without a press or a reload.
{
  const s = await open(br, SIZES['desktop-1440'], { lang: 'en' })
  await s.ctx.route('**/sw.js', (r) => r.abort())
  let cut = false, lost = 0
  await s.page.route(CODE, (r) => (cut ? (lost++, r.abort('connectionreset')) : r.fallback()))
  await s.page.goto(O)
  await s.page.locator('.pcard').first().waitFor({ timeout: 30000 })
  cut = true
  await sleep(9000)
  cut = false
  await s.page.evaluate(() => window.dispatchEvent(new Event('online')))
  await sleep(6000)
  cut = true
  await press(s.page, 'Settings')
  await s.page.getByRole('dialog', { name: 'Settings' }).locator('nav button:visible').first().waitFor({ timeout: 10000 })
  ok('after a dropped line the queue fetches again: Settings opens with the line cut once more', lost > 0 && (await s.page.locator('[data-lazy-failed]').count()) === 0, `${lost} lost`)
  ok('a dropped line: no page errors', !s.errors.length, s.errors.join(' | '))
  await s.ctx.close()
}

await br.close()
finish()
