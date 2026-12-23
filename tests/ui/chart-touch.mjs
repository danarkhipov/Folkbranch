// Run against the invented demo family. CDP supplies native touch, pointer and compatibility events.
import { chromium, webkit } from 'playwright-core'
import { O, COOKIE, finish, ok, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'

const engine = process.env.FG_WEBKIT ? webkit : chromium
const br = await engine.launch({ headless: true, args: engine === chromium ? ['--use-mock-keychain', '--password-store=basic'] : [] })
try {
  for (const [width, height] of [[360, 800], [390, 844], [820, 1180]]) {
    const tag = engine.name() + '-' + width
    const ctx = await br.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true })
    await ctx.addCookies(cookiesFor(O, COOKIE))
    await ctx.addInitScript(() => localStorage.setItem('folkbranch-tour', '1'))
    const page = await ctx.newPage()
    page.setDefaultTimeout(8000)
    page.on('pageerror', e => ok(tag + ' script error', false, e.message))
    await page.goto(O)
    await page.locator('.pcard').first().waitFor({ timeout: 30000 })
    const graph = await (await ctx.request.get(O + '/api/v1/graph')).json()
    const person = graph.persons.find(p => ['Василий', 'Basil'].includes(p.givenName))
    // The demo has a short list. Give this person enough entries to exercise scrolling at both heights.
    if (width < 640 && !person.markers.some(m => m.id === 'touch-0')) {
      const kinds = ['breadwinner', 'many-children', 'profession-dynasty', 'peacemaker', 'ww2-participant', 'family-historian', 'kinkeeper', 'refugee', 'caregiver']
      const markers = [...person.markers, ...kinds.map((kind, i) => ({ id: 'touch-' + i, kind, note: 'A memory from the family archive' }))]
      const saved = await ctx.request.patch(O + '/api/v1/persons/' + person.id, { headers: { origin: O }, data: { markers } })
      if (!saved.ok()) throw new Error('Could not prepare the marker list: ' + saved.status())
    }
    await page.goto(O + '/?p=' + person.id)
    await page.locator('.panel header button:is([aria-label="Close"],[aria-label="Закрыть"])').first().tap()
    await sleep(1100)
    const card = page.locator('.pcard[data-person="' + person.id + '"]')
    const cap = card.locator('.movable')
    const point = async () => {
      const b = await cap.boundingBox()
      return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }
    }
    const moving = () => card.evaluate(el => el.classList.contains('moving'))
    const toast = page.locator('[data-toast][data-variant=undo]')
    if (engine === chromium) {
      const cdp = await ctx.newCDPSession(page)
      const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type: 'touch' + type, touchPoints })
      let p = await point()
      await send('Start', p)
      await send('Move', { ...p, x: p.x + 18 })
      await sleep(420)
      await send('Move', { ...p, x: p.x + 50 })
      await send('End')
      await sleep(300)
      ok(tag + ' swipe pans without pinning', (await point()).x - p.x > 35 && !await toast.count() && !await page.locator('.panel').count())
      p = await point()
      await send('Start', p)
      await sleep(460)
      ok(tag + ' hold lifts', await moving())
      await shot(page, tag + '-hold')
      await send('End')
      await sleep(300)
      ok(tag + ' release without moving', !await moving() && !await toast.count() && !await page.locator('.panel').count())
      await send('Start', p)
      await sleep(430)
      await send('Move', { ...p, x: p.x - 56 })
      await sleep(160) // Release at rest so Chromium does not suppress the next tap after a fling.
      await send('End')
      await toast.locator('.toast-action').waitFor()
      await sleep(450)
      ok(tag + ' hold moves person', (await point()).x < p.x - 30)
      await toast.locator('.toast-action').tap()
      await sleep(700)
      ok(tag + ' undo restores position', Math.abs((await point()).x - p.x) < 3)
      await send('Start', p)
      await send('Start', p, { x: p.x - 60, y: p.y })
      await sleep(450)
      await send('Move', p, { x: p.x - 85, y: p.y })
      await send('End')
      await sleep(400)
      ok(tag + ' pinch never pins', !await moving() && !await toast.count())
    }
    await card.locator('.geno-mark').tap()
    const list = page.locator('.geno-list')
    await list.waitFor()
    await sleep(350)
    await shot(page, tag + '-markers')
    if (width < 640) {
      const box = await list.boundingBox()
      ok(tag + ' long list grows over the bars', box.height > height / 2 && box.y + box.height <= height && box.y + box.height > height - 16)
      await page.setViewportSize({ width, height: 500 })
      await sleep(350)
      const small = await list.boundingBox()
      ok(tag + ' list fits smaller viewport', small.y >= 0 && small.height > 470 && small.y + small.height <= 500)
      await shot(page, tag + '-short-viewport')
      await page.setViewportSize({ width, height })
      await sleep(300)
      await page.goBack()
      await list.waitFor({ state: 'detached' })
    } else await list.locator('.geno-list-close').tap()
    await sleep(350)
    if (width < 640) {
      await page.locator('.more-trigger:visible').first().tap()
      const menu = page.locator('.mobile-actions:visible').first()
      await menu.locator('.list-header').waitFor()
      await sleep(250)
      await shot(page, tag + '-menu')
      if (engine === chromium) {
        const cdp = await ctx.newCDPSession(page)
        const box = await menu.locator('.list-header').boundingBox()
        for (const [type, dy] of [['touchStart', 10], ['touchMove', 72], ['touchEnd', 0]]) {
          if (type === 'touchEnd') await sleep(160) // Finish the sheet drag at rest too.
          await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: dy ? [{ x: 50, y: box.y + dy }] : [] })
        }
      } else await menu.locator('.list-header button').tap()
      await menu.waitFor({ state: 'hidden' })
      await page.waitForFunction(() => !history.state?.listSheet)
      await sleep(300)
    }
    await cap.tap()
    await page.locator('.panel').waitFor()
    ok(tag + ' tap opens person', !await list.count())
    await ctx.close()
  }
} finally { await br.close() }
finish()
