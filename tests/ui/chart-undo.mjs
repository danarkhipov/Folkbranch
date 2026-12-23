// A saved pin alone does not tell us whether the person moved on screen.
// Hold each response long enough that a wait for either server round trip fails this test.
import { browser, finish, ok, open, O, COOKIE, sleep } from './lib.mjs'

const br = await browser()
const pins = async () => (await (await fetch(O + '/api/v1/views', { headers: { cookie: COOKIE } })).json()).find((v) => v.id === 'main')?.pins ?? {}
try {
  for (const phone of [false, true]) {
    const { ctx, page, errors } = await open(br, phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, { lang: 'ru' })
    const kind = phone ? 'touch' : 'mouse'
    await page.goto(O)
    await page.waitForSelector('.pcard .movable')
    await page.waitForFunction(() => !document.querySelector('.fb-loader'))
    await sleep(1200)
    const id = await page.evaluate(() => [...document.querySelectorAll('.pcard .movable')].filter((e) => {
      const r = e.getBoundingClientRect()
      return r.width && r.x > 30 && r.right < innerWidth - 65 && r.y > 100 && r.bottom < innerHeight - 180 && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    }).sort((a, b) => Math.abs(a.getBoundingClientRect().x - innerWidth * .4) - Math.abs(b.getBoundingClientRect().x - innerWidth * .4))[0].closest('.pcard').dataset.person)
    const cap = page.locator(`.pcard[data-person="${id}"] .cap`)
    const initial = await cap.boundingBox()
    const slow = async (route) => { await sleep(550); await route.continue() }
    await page.route('**/sync/push', slow)
    await page.route('**/history/*/undo', slow)
    const session = phone && await ctx.newCDPSession(page)
    const drag = async (dx) => {
      const r = await cap.boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2
      if (session) {
        for (const [type, d] of [['touchStart', 0], ['touchMove', dx / 2], ['touchMove', dx], ['touchEnd', 0]]) {
          // Stop at the destination. Releasing at fling velocity causes Linux Chromium
          // to consume the next tap as a request to stop scrolling.
          if (type === 'touchEnd') await sleep(160)
          await session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + d, y }] })
          if (type === 'touchStart') await page.locator(`.pcard[data-person="${id}"].moving`).waitFor({ timeout: 1500 })
        }
      } else {
        await page.mouse.move(x, y); await page.mouse.down()
        await page.mouse.move(x + dx, y, { steps: 6 }); await page.mouse.up()
      }
    }
    await page.evaluate(() => addEventListener('pointerup', () => {
      const start = performance.now()
      const check = () => {
        const el = document.querySelector('[data-toast][data-variant=undo] .toast-action')
        if (el?.offsetWidth) window.noticeMs = performance.now() - start
        else if (performance.now() - start < 2000) requestAnimationFrame(check)
      }
      requestAnimationFrame(check)
    }, { once: true, capture: true }))
    await drag(60)
    await page.waitForFunction(() => window.noticeMs != null, null, { timeout: 3000 })
    const ms = await page.evaluate(() => window.noticeMs)
    ok(`${kind}: undo available within 100 ms of release`, ms <= 100, ms.toFixed(1))
    const moved = await cap.boundingBox()
    ok(`${kind}: the caption moved`, Math.abs(moved.x - initial.x) > 20)
    const undone = page.waitForResponse((r) => r.url().endsWith('/undo') && r.ok())
    if (phone) await page.locator('.toast-action').tap()
    else await page.locator('.toast-action').click()
    const back = async () => {
      const box = await cap.boundingBox()
      return Math.hypot(box.x - initial.x, box.y - initial.y) < 1
    }
    await sleep(65)
    ok(`${kind}: back on screen before the save answers`, await back())
    await undone
    await sleep(650)
    ok(`${kind}: still back after sync, pin removed`, await back() && !(id in await pins()))
    await page.unroute('**/sync/push')
    await page.unroute('**/history/*/undo')
    const key = async (combo) => {
      const done = page.waitForResponse((r) => r.url().endsWith('/undo') && r.ok())
      await page.keyboard.press(combo); await done; await page.waitForSelector('[data-toast][data-variant=info]:not([data-leaving])'); await sleep(950)
    }
    await key('Control+Shift+z')
    ok(`${kind}: redo restores the same position`, Math.abs((await cap.boundingBox()).x - moved.x) < 1 && id in await pins())
    const saved = [(await pins())[id]]
    for (const dx of [-30, 18]) {
      const done = page.waitForResponse((r) => r.url().endsWith('/sync/push') && r.ok())
      await drag(dx); await done; await sleep(250)
      saved.push((await pins())[id])
    }
    ok(`${kind}: three different destinations`, new Set(saved).size === 3)
    for (const x of [saved[1], saved[0]]) {
      await key('Control+z')
      ok(`${kind}: one drag back`, (await pins())[id] === x)
    }
    await page.reload(); await cap.waitFor(); await page.waitForFunction(() => !document.querySelector('.fb-loader'))
    await key('Control+z')
    ok(`${kind}: undo after reload removes the last pin`, !(id in await pins()))
    ok(`${kind}: no script errors`, !errors.length, errors.join(' | '))
    await ctx.close()
  }

  // With the card open, panning to keep it centred used to cancel its entire displacement.
  // Moving the same family by the other spouse must also move the existing pin.
  const { page, ctx } = await open(br, { width: 1440, height: 900 }, { lang: 'ru' })
  const graph = await (await fetch(O + '/api/v1/graph', { headers: { cookie: COOKIE } })).json()
  const { aId, bId } = graph.unions.find((u) => graph.parentChild.some((c) => c.parentId === u.aId))
  const family = [aId, bId, ...graph.parentChild.filter((c) => c.parentId === aId).map((c) => c.childId)]
  const caption = (id) => page.locator(`.pcard[data-person="${id}"] .cap`)
  const positions = () => Promise.all(family.map(async (id) => (await caption(id).boundingBox()).x))
  await page.goto(`${O}/?p=${aId}`)
  await caption(aId).waitFor()
  await page.waitForFunction(() => !document.querySelector('.fb-loader'))
  await sleep(1600)
  const steps = [await positions()]
  for (const id of [aId, bId]) {
    const r = await caption(id).boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2
    const saved = page.waitForResponse((r) => r.url().endsWith('/sync/push') && r.ok())
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 65, y, { steps: 6 }); await page.mouse.up()
    await saved; await sleep(550)
    const next = await positions()
    ok('pair: both spouses move by the drag distance', [0, 1].every((i) => Math.abs(next[i] - steps.at(-1)[i] - 65) < 1))
    steps.push(next)
  }
  await page.getByRole('button', { name: 'История', exact: true }).first().click()
  const panelUndo = page.locator('aside header [data-action=undo]:enabled')
  await panelUndo.waitFor()
  ok('history: only the panel offers Undo', await page.locator('[data-toast] .toast-action:visible').count() === 0 && await page.locator('[data-toast][data-variant=undo]').count() === 1)
  await page.keyboard.press('Escape')
  await sleep(700)
  await page.route('**/history/*/undo', async (route) => { await sleep(550); await route.continue() })
  for (const target of [steps[1], steps[0]]) {
    const done = page.waitForResponse((r) => r.url().endsWith('/undo') && r.ok())
    await page.keyboard.press('Control+z')
    if (target === steps[1]) {
      await sleep(65)
      ok('pair: Ctrl+Z restores the family before the server responds', (await positions()).every((x, i) => Math.abs(x - target[i]) < 1))
    }
    await done; await sleep(950)
    ok('pair: undo restores both spouses and their children', (await positions()).every((x, i) => Math.abs(x - target[i]) < 1))
  }
  await ctx.close()
} finally { await br.close() }
finish()
