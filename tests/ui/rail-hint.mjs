// The right rail's hints are for a pointer that hovers. A tap on a control that goes away from under the finger, over the
// rail's map button, must not leave the map button's hint or its pressed look behind.
// A mouse still gets the hint, inside the window, and a keyboard's focus still gets it.
import { browser, finish, ok, open, O, shot, sleep } from './lib.mjs'

const HINT = 'Who lived where, year by year.'
const br = await browser()

// The card's close button used to lie over the map button once the card was expanded; the card's header has moved since,
// so the check puts a control of its own over the map button, one that goes away on the tap the way the close button did.
// The browser then moves its hover to what is under the finger now, reported as a mouse (played here as a mouse move to the
// same point): no hint and no hover look must follow.
async function vanishingTap(page, label, tap) {
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(1200)
  const map = page.locator('.view-tools').getByRole('radio', { name: 'Map', exact: true })
  const b = await map.boundingBox()
  const x = b.x + b.width / 2, y = b.y + b.height / 2
  await page.evaluate((r) => {
    const el = document.createElement('button')
    el.id = 'vanish'; el.title = 'Close'; el.textContent = '×'
    Object.assign(el.style, { position: 'fixed', left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px`, zIndex: '1000' })
    el.addEventListener('click', () => el.remove())
    document.body.append(el)
  }, b)
  const before = await map.evaluate((el) => getComputedStyle(el).backgroundColor)
  await tap(x, y)
  await sleep(50)
  await page.mouse.move(x, y)
  await sleep(800)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  ok(`${label}: the control under the finger went away`, await page.evaluate(() => !document.getElementById('vanish')))
  ok(`${label}: the map button is what lies under the finger now`, await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.view-tools'), [x, y]))
  const hints = await page.locator('#hint-box').count()
  ok(`${label}: after the tap, no hint stays on the rail`, hints === 0, hints ? await page.locator('#hint-box').innerText() : '')
  const bg = await map.evaluate((el) => getComputedStyle(el).backgroundColor)
  ok(`${label}: after the tap, the map button does not look pressed`, bg === before, `${bg} (before the tap ${before})`)
  return { map, x, y, before }
}

{
  const { page, ctx, errors } = await open(br, { width: 390, height: 844 }, { lang: 'en' })
  await vanishingTap(page, 'phone', (x, y) => page.touchscreen.tap(x, y))
  await shot(page, 'rail-hint-after-tap-390')
  ok('no script error at phone size', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// A laptop with a touch screen hovers with its mouse and taps with a finger: only the guard after a tap keeps the hint away.
{
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  const cdp = await ctx.newCDPSession(page)
  const finger = async (x, y) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  ok('touch laptop: the window hovers with a fine pointer', await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches))
  const { map, x, y, before } = await vanishingTap(page, 'touch laptop', finger)
  // The same mouse a moment later is a mouse again: the hint comes, so it was the tap that kept it away.
  await page.mouse.move(x, y + 60)
  await sleep(200)
  await map.hover()
  await sleep(500)
  ok('touch laptop: moving the mouse later highlights the map button', await map.evaluate((el) => getComputedStyle(el).backgroundColor) !== before)
  ok('touch laptop: a mouse that comes later still gets the hint', (await page.locator('#hint-box').count()) === 1)
  ok('no script error on a touch laptop', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// A mouse: the hint comes up and stays on the screen.
{
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(1200)
  const map = page.locator('.view-tools').getByRole('radio', { name: 'Map', exact: true })
  await map.hover()
  await sleep(500)
  const box = page.locator('#hint-box')
  ok('with a mouse, the map button shows its hint', (await box.count()) === 1 && (await box.innerText()).includes(HINT), await box.count() ? await box.innerText() : 'none')
  const r = await box.boundingBox()
  ok('the hint stays inside the window', !!r && r.x >= 0 && r.y >= 0 && r.x + r.width <= 1440 && r.y + r.height <= 900, JSON.stringify(r))
  await page.mouse.move(700, 450)
  await sleep(300)
  ok('when the mouse leaves, the hint goes', (await box.count()) === 0)
  ok('no script error at desktop size', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

// The keyboard: focus on the map button shows its hint.
{
  const { page, ctx, errors } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await sleep(1200)
  await page.locator('.view-tools').getByRole('radio', { name: 'Map', exact: true }).focus()
  await sleep(500)
  const box = page.locator('#hint-box')
  ok('with the keyboard, focus on the map button shows its hint', (await box.count()) === 1 && (await box.innerText()).includes(HINT), await box.count() ? await box.innerText() : 'none')
  ok('no script error with the keyboard', errors.length === 0, errors.join(' | '))
  await ctx.close()
}

await br.close()
finish()
