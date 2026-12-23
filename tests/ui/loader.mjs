// The loader on the app's opening (components/ui/loader.tsx). The first time in a browser the mark shows at once and
// starts its exit as soon as the chart has painted, on first and repeat visits.
import { browser, finish, ok, open, O, shot, sleep } from './lib.mjs'

// Watches the loader every frame from the start of the page: when it was seen and shown, when it began to go, and
// whether the mark was still turning then.
const watch = () => {
  const fb = (window.__loader = { maxOpacity: 0 })
  const look = () => {
    const now = performance.now()
    const screen = document.querySelector('.fb-loader-screen')
    if (screen) {
      const track = screen.querySelector('.fb-progress.on .fb-bar')
      if (track && !screen.classList.contains('leaving')) {
        const value = track.firstElementChild.getBoundingClientRect().width / track.getBoundingClientRect().width
        fb.start ??= value
        fb.jump = Math.max(fb.jump ?? 0, Math.abs(value - (fb.value ?? 0)))
        fb.value = value
        fb.barAt ??= now
      }
      const label = screen.querySelector('.fb-progress.on .fb-step')?.textContent
      if (label === 'Читаем данные') { fb.readAt ??= now; fb.readUntil = now }
      fb.seenAt ??= now
      const mark = screen.querySelector('.fb-loader')
      const opacity = +getComputedStyle(mark).opacity
      fb.maxOpacity = Math.max(fb.maxOpacity, opacity)
      if (opacity > 0.5) fb.shownAt ??= now
      if (screen.hasAttribute('data-first')) fb.first = true
      fb.label ??= screen.getAttribute('aria-label')
      fb.role ??= screen.getAttribute('role')
      if (screen.classList.contains('leaving')) {
        fb.leftAt ??= now
        fb.turnAtLeave ??= getComputedStyle(mark).transform
        fb.turningAtLeave ??= mark.getAnimations().some((a) => a.animationName === 'fb-turn' && a.playState === 'running')
        fb.facesAt ??= window.__fbProgress.log.find(([, event]) => event === 'faces')?.[0]
      }
    } else if (fb.seenAt != null) fb.goneAt ??= now
    if (document.querySelector('.pcard')) fb.treeAt ??= now
    const words = screen?.querySelector('.fb-loader-words')
    if (words) {
      const box = words.getBoundingClientRect(), shown = getComputedStyle(words).visibility === 'visible'
      const on = shown ? [...words.children].map((w) => [w.textContent, +getComputedStyle(w).opacity]).filter((w) => w[1] > 0) : []
      ;(fb.boxes ??= new Set()).add(words.offsetHeight + '@' + (screen.classList.contains('leaving') || fb.going ? 'going' : Math.round(box.top)))
      fb.boxList = [...fb.boxes]
      fb.wordsMost = Math.max(fb.wordsMost ?? 0, on.length)
      for (const [w, o] of on) { if (o > 0.9) { (fb.words ??= []).includes(w) || fb.words.push(w) } else fb.halfWords = (fb.halfWords ?? 0) + 1 }
      if (on.length) fb.wordsAt ??= now
    }
    if (screen && +getComputedStyle(screen).opacity < 1) fb.going = true
    // The chart's entrance: how see-through its people were while they came.
    if (fb.going && !fb.revealDone && +getComputedStyle(document.querySelector('.fb-loader-screen') ?? document.body).opacity < 0.98) {
      const cards = [...document.querySelectorAll('.pcard')].filter((c) => { const r = c.getBoundingClientRect(); return r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight }).map((c) => +getComputedStyle(c).opacity)
      if (cards.length) {
        fb.revealFrom ??= now
        fb.hidden = Math.max(fb.hidden ?? 0, cards.filter((o) => o === 0).length)
        if (cards.some((o) => o > 0.05 && o < 0.95)) fb.between = (fb.between ?? 0) + 1
        if (cards.some((o) => o > 0.9) && cards.some((o) => o < 0.3)) fb.waves = (fb.waves ?? 0) + 1
        if (cards.every((o) => o === 1)) { fb.revealDone = now }
      }
    }
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
// The tree appears before the cover is removed. Wait for the frame that records removal.
async function observeVisit(page) {
  await page.locator('.pcard').first().waitFor({ timeout: 60000 })
  await page.waitForFunction(() => window.__loader?.goneAt != null, null, { timeout: 4000 })
  return page.evaluate(() => window.__loader)
}

const br = await browser()
// A new installation also has to cut every avatar size from the originals.
// Check that opening independently, then measure fast visits from a fresh
// browser context with the server's thumbnails available.
const cold = await open(br, { width: 1440, height: 900 })
await cold.ctx.addInitScript(watch)
await cold.page.goto(O + '/', { waitUntil: 'commit' })
const initial = await observeVisit(cold.page)
ok('new installation: reveals the chart as soon as the portraits are ready', initial.first && initial.leftAt >= initial.facesAt && initial.leftAt - initial.facesAt < 300, JSON.stringify(initial))
ok('new installation: no script errors', cold.errors.length === 0, cold.errors.join(' | '))
await cold.ctx.close()
const { page, ctx, errors } = await open(br, { width: 1440, height: 900 })
await ctx.addInitScript(watch)

// First visit: a fresh browser, nothing in its storage.
await page.goto(O + '/', { waitUntil: 'commit' })
await sleep(350)
await shot(page, 'loader-first-visit')
const first = await observeVisit(page)
ok('first visit: the mark is a status called by name', first.role === 'status' && !!first.label, `${first.role} «${first.label}»`)
ok('first visit: the mark shows at once, without the 0.4 s wait', first.first === true && first.shownAt != null, JSON.stringify(first))
ok('first visit: it goes while it still turns, never standing still', first.turningAtLeave === true, `turning ${first.turningAtLeave}`)
ok('first visit: then it is gone and the tree is there', first.goneAt != null && (await page.locator('.fb-loader-screen').count()) === 0)
ok('first visit: remembered in this browser', (await page.evaluate(() => localStorage.getItem('folkbranch-loader-seen'))) === '1')
await shot(page, 'loader-first-visit-after')

// Keep the map cold for the switch below, even if the chart stands idle.
await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } }))
// Repeat visit: the same browser.
await page.reload()
const again = await observeVisit(page)
ok('repeat visit: no first-visit hold', !again.first, JSON.stringify(again))
for (const [visit, L] of [['first', first], ['repeat', again]]) {
  ok(`${visit} visit: a fast opening has no label or progress bar`, L.barAt == null && L.leftAt < 1000, JSON.stringify(L))
  ok(`${visit} visit: the mark leaves soon after the visible faces arrive`, L.leftAt >= L.facesAt && L.leftAt - L.facesAt < 300, JSON.stringify(L))
}
ok('repeat visit: it goes while still turning', again.shownAt != null && again.turningAtLeave === true, JSON.stringify(again))
ok('repeat visit: nothing left over the tree', (await page.locator('.fb-loader-screen').count()) === 0)

// The chart comes in whole: the cover melts over it, its lines and its people together; nobody on it is hidden or half-seen
// while the lines show (they used to rise one by one, and the lines stood there without them: tests/ui/portrait-frames.mjs).
for (const [visit, v] of [['first visit', first], ['repeat visit', again]]) ok(`${visit}: the chart comes in whole from under the loader, its people with their lines`, !v.hidden && !v.between && !v.waves, JSON.stringify({ hidden: v.hidden, between: v.between, waves: v.waves }))
await page.waitForFunction(() => window.__loader.revealDone != null, null, { timeout: 4000 })
const reveal = await page.evaluate(() => window.__loader.revealDone - window.__loader.revealFrom)
ok('the entrance ends within 1.2 s', reveal < 1200, `${Math.round(reveal)} ms`)
const clean = await page.waitForFunction(() => document.querySelector('.world').getAnimations({ subtree: true }).length === 0 && ![...document.querySelectorAll('.pcard')].some((c) => c.style.willChange), null, { timeout: 3000 }).then(() => true, () => false)
ok('and leaves nothing running on the chart, nor a layer for each person', clean)

// Back from the map the chart stands there at once: no loader, no entrance.
const toMap = async (on) => { await page.evaluate((v) => { const u = new URL(location.href); if (v) u.searchParams.set('view', 'map'); else u.searchParams.delete('view'); history.pushState(history.state, '', u); dispatchEvent(new PopStateEvent('popstate')) }, on) }
// Both the code and the atlas take longer than the delay. The same mark must span them.
const delay = async (r) => { await sleep(650); await r.continue() }
await page.route('**/_next/static/**/*.js*', delay)
await page.route('**/atlas/labels.json', delay)
await page.evaluate(() => {
  const state = window.__mapWait = { frames: 0, changed: false, words: false }
  let first, x, y, time = 0
  const watch = () => {
    const mark = document.querySelector('#chart .fb-loader')
    if (mark) {
      const box = mark.getBoundingClientRect(), turn = Number(mark.getAnimations()[0]?.currentTime ?? 0)
      first ??= mark
      x ??= box.x + box.width / 2
      y ??= box.y + box.height / 2
      state.frames++
      state.changed ||= first !== mark || Math.abs(box.x + box.width / 2 - x) > 0.01 || Math.abs(box.y + box.height / 2 - y) > 0.01 || turn < time
      state.words ||= !!document.querySelector('#chart .fb-loader-words, #chart .fb-progress')
      time = turn
    }
    if (!document.querySelector('.family-map:not(.map-waiting)')) requestAnimationFrame(watch)
  }
  watch()
})
await toMap(true)
await page.locator('.map-face').first().waitFor({ state: 'attached', timeout: 60000 })
await page.unroute('**/_next/static/**/*.js*', delay)
await page.unroute('**/atlas/labels.json', delay)
const mapWait = await page.evaluate(() => window.__mapWait)
ok('one stationary mark without words from the map code to its first view', mapWait.frames > 1 && !mapWait.changed && !mapWait.words, JSON.stringify(mapWait))
await page.evaluate(() => {
  window.__back = { low: 1, loader: 0 }
  const look = () => { if (document.querySelector('.fb-loader-screen')) window.__back.loader++; const c = [...document.querySelectorAll('.pcard')]; if (c.length) { window.__back.at ??= performance.now(); if (performance.now() - window.__back.at > 250) window.__back.low = Math.min(window.__back.low, ...c.map((x) => +getComputedStyle(x).opacity)) } requestAnimationFrame(look) }
  setTimeout(look, 50)
})
await page.waitForFunction(() => !document.querySelector('.fb-loader-screen'), null, { timeout: 8000 }).catch(() => {})
await page.evaluate(() => { window.__back.loader = 0 })
await toMap(false)
await page.locator('.pcard').first().waitFor({ timeout: 10000 })
await sleep(900)
const back = await page.evaluate(() => window.__back)
ok('back from the map: no loader, and 0.25 s later everyone stands there', back.loader === 0 && back.low === 1, JSON.stringify(back))

// A long opening: one status only, the step's name over the bar; no phrase beneath it (two statuses at once), in sight or for a reader.
const slow = async (p, ms) => { await p.route('**/api/v1/graph', async (r) => { await sleep(ms); await r.continue() }) }
await ctx.addCookies([{ name: 'folkbranch-lang', value: 'ru', url: O }])
await slow(page, 5200)
await page.goto(O + '/', { waitUntil: 'commit' })
const long = await (async () => { await page.waitForFunction(() => window.__loader?.goneAt != null, null, { timeout: 20000 }); return page.evaluate(() => window.__loader) })()
ok('a long opening starts the bar empty and advances smoothly', long.start === 0 && long.jump <= 0.15 && long.value > 0, JSON.stringify(long))
ok('waiting for the graph keeps the data label', long.readUntil - long.readAt >= 3000, JSON.stringify([long.readAt, long.readUntil]))
ok('a long opening: only the step is named, no phrase beneath it', !long.words?.length && !long.boxList?.length, JSON.stringify({ words: long.words, boxes: long.boxList }))
ok('a screen reader hears the loader\'s one name', long.label === 'Загрузка')
await ctx.close()

// Motion reduced: the chart fades in without rising.
const calm = await open(br, { width: 1440, height: 900 }, { lang: 'ru' })
await calm.page.emulateMedia({ reducedMotion: 'reduce' })
await calm.ctx.addInitScript(watch)
await slow(calm.page, 3500)
await calm.page.goto(O + '/', { waitUntil: 'commit' })
await calm.page.waitForFunction(() => window.__loader?.goneAt != null, null, { timeout: 20000 })
const still = await calm.page.evaluate(() => window.__loader)
ok('reduced motion: no phrase either', !still.words?.length, JSON.stringify({ words: still.words }))
ok('reduced motion: nobody on the chart rises or is hidden', !still.hidden && !still.between, JSON.stringify({ hidden: still.hidden, between: still.between }))
await calm.ctx.close()

ok('no script error', errors.length === 0, errors.join(' | '))
await br.close()
finish()
