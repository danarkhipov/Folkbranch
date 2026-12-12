// The assistant is a docked column, not a window over the app: opened, it slides in from the left at full height and
// pushes the whole interface right, so the chat is the left part of the screen and the app (bars, rail, chart, card,
// notices) is laid out in the rest, as if the window were that narrow. Closed, the app has the whole window again.
// At a phone's width nothing changes: the chat is a sheet.
import { browser, finish, ok, open, O, COOKIE, shot, sleep } from './lib.mjs'

const origin = { origin: O, cookie: COOKIE, 'content-type': 'application/json' }
await fetch(`${O}/api/v1/settings`, { method: 'PATCH', headers: origin, body: JSON.stringify({ assistantEnabled: '1' }) })

const APP = ['nav.main-bar', '.bottom-row', '.view-tools']
const rects = (page, sels) => page.evaluate((sels) => Object.fromEntries(sels.map((s) => {
  const el = [...document.querySelectorAll(s)].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 })
  const r = el?.getBoundingClientRect()
  return [s, r ? { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom) } : null]
})), sels)
const chatBox = (page) => page.evaluate(() => { const r = document.querySelector('aside.assistant')?.getBoundingClientRect(); return r && { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width) } })
const settle = () => sleep(600)

const br = await browser()
for (const width of [1440, 1100]) {
  const vp = { width, height: 900 }
  const { page, errors } = await open(br, vp, { lang: 'en' })
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await settle()
  await shot(page, `assistant-dock-${width}-closed`)

  await page.getByRole('button', { name: /^AI/ }).first().click()
  await page.getByRole('textbox').last().waitFor({ timeout: 20000 })
  await settle()
  const chat = await chatBox(page)
  // A floating card like the side panels: 12 px from the window's left, top and bottom edges, rounded.
  const radius = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('aside.assistant-docked')).borderTopLeftRadius))
  ok(`${width}: the chat floats 12 px from the left, top and bottom, rounded like the panels`, chat && Math.abs(chat.l - 12) <= 1 && Math.abs(chat.t - 12) <= 1 && Math.abs(vp.height - chat.b - 12) <= 1 && radius >= 12, JSON.stringify({ chat, radius }))
  ok(`${width}: the app keeps at least 640 px`, chat && vp.width - chat.r >= 640, `chat ${chat?.w}`)
  const open1 = await rects(page, APP)
  for (const s of APP) {
    const r = open1[s]
    ok(`${width}: ${s} stands right of the chat, inside the window`, !!r && r.l >= chat.r + 11 && r.r <= vp.width + 1, JSON.stringify(r))
  }
  const covered = await page.evaluate(({ x }) => {
    const bad = []
    for (const el of document.querySelectorAll('nav.main-bar, .bottom-row, .view-tools, aside.panel, .toast')) {
      const r = el.getBoundingClientRect()
      if (r.width && r.left < x - 1) bad.push(el.className)
    }
    return bad
  }, { x: chat.r })
  // No separate ground under the chat: the chart's own canvas lies under it, edge to edge, with nothing painted over it.
  const under = await page.evaluate(() => { const c = document.querySelector('.canvas')?.getBoundingClientRect(); return { l: c ? Math.round(c.left) : null, r: c ? Math.round(c.right) : null, ground: !!document.querySelector('.dock-ground') } })
  ok(`${width}: the chart lies under the chat, with no extra ground`, under.l === 0 && under.r === vp.width && !under.ground, JSON.stringify(under))
  ok(`${width}: nothing of the app lies over the chat`, covered.length === 0, covered.join())
  await shot(page, `assistant-dock-${width}-chat`)

  // A card with the chat open.
  // A card in the open middle of the app part: the first one in the page can lie under a bar when the chart opens zoomed in.
  const pick = await page.evaluate(() => {
    const c = [...document.querySelectorAll('.pcard .card-main')].map((el, i) => { const r = el.getBoundingClientRect(); return { i, x: r.left + r.width / 2, y: r.top + r.height / 2, hit: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.card-main') === el } }).filter((c) => c.hit && c.y > 120 && c.y < innerHeight - 160)
    const mid = innerWidth / 2
    return c.sort((a, b) => Math.abs(a.x - mid) - Math.abs(b.x - mid))[0]?.i ?? 0
  })
  const card = page.locator('.pcard .card-main').nth(pick)
  await card.click()
  await page.locator('aside.panel').waitFor({ timeout: 20000 })
  await settle()
  const withCard = await rects(page, [...APP, 'aside.panel'])
  const panel = withCard['aside.panel']
  ok(`${width}: the card opens inside the app part`, !!panel && panel.l >= chat.r && panel.r <= vp.width && panel.t >= 0 && panel.b <= vp.height, JSON.stringify(panel))
  ok(`${width}: the chat stays open and the same width beside the card`, JSON.stringify(await chatBox(page)) === JSON.stringify(chat))
  const tools = withCard['.view-tools']
  ok(`${width}: the rail stays left of the card`, !tools || !panel || tools.r <= panel.l + 1, `${JSON.stringify(tools)} ${JSON.stringify(panel)}`)
  await page.evaluate(() => window.folkbranchToast?.show({ text: 'A notice beside the chat', variant: 'info', duration: null }))
  await sleep(700)
  const toast = await page.evaluate(() => { const r = document.querySelector('.toast')?.getBoundingClientRect(); return r && { l: Math.round(r.left), r: Math.round(r.right) } })
  ok(`${width}: a notice stands right of the chat`, !!toast && toast.l >= chat.r, JSON.stringify(toast))
  await shot(page, `assistant-dock-${width}-card-toast`)

  // Closed: the whole window again.
  await page.keyboard.press('Escape').catch(() => {})
  await page.getByRole('button', { name: 'Close', exact: true }).first().click({ timeout: 3000 }).catch(() => {})
  await page.evaluate(() => { const b = document.querySelector('aside.assistant [aria-label=Close], aside.assistant button[aria-label="Close"]'); if (b && document.querySelector('aside.assistant[data-open=true]')) b.click() })
  await settle()
  const shellBox = await page.evaluate(() => { const r = document.getElementById('app-shell').getBoundingClientRect(); return { l: r.left, w: r.width } })
  ok(`${width}: closed, the app has the whole window`, shellBox.l === 0 && shellBox.w === vp.width, JSON.stringify(shellBox))
  const gone = await page.evaluate(() => { const a = document.querySelector('aside.assistant'); return !a || getComputedStyle(a).visibility === 'hidden' || a.hidden })
  ok(`${width}: closed, the chat is out of reach`, gone)
  ok(`${width}: no page errors`, errors.length === 0, errors.join(' | '))
  await page.close()
}

// Without the chat nothing is different: the shell is the window.
{
  const { page } = await open(br, { width: 1440, height: 900 }, { lang: 'en' })
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await settle()
  const r = await rects(page, ['nav.main-bar'])
  ok('1440: with the chat never opened the bar has the window', r['nav.main-bar'].l <= 20, JSON.stringify(r))
  await page.close()
}

// A phone: the chat is a sheet over the app, as before.
{
  const { page } = await open(br, { width: 390, height: 844 }, { lang: 'en' })
  await page.goto(O + '/')
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await page.getByRole('button', { name: /^AI/ }).first().click()
  await page.getByRole('textbox').last().waitFor({ timeout: 20000 })
  await settle()
  const chat = await chatBox(page)
  const dock = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--dock-w').trim())
  const sheet = await page.evaluate(() => document.querySelector('aside.assistant').classList.contains('side-sheet'))
  ok('390: the chat is a sheet inside the window', sheet && chat.l >= 0 && chat.r <= 390 && chat.w >= 360, JSON.stringify(chat))
  ok('390: the app is not pushed', dock === '0px' || dock === '')
  await shot(page, 'assistant-dock-390')
  await page.close()
}
await br.close()
finish()
