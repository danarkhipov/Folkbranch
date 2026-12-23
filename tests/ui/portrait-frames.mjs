// The first seconds of the app, frame by frame, as on a slow Android phone (360 × 800, the processor four times slower, a slow
// 4G line, nothing in the browser's cache). While the loader turns it names the step under way, each name long enough to read,
// and its bar follows the work counted: never back, never still for long, never a leap. The mark turns at its own even pace
// until everything is ready (it spins up only as it goes), keeps its colours, and goes on turning while the page's thread is held. Once the loader melts away, in every frame
// everyone in the window whose line or words are seen has their ring there too, their card or the place kept for it (a seat),
// and no face, once shown, fades or blinks out. The large family (people: 600) is the case of the seats.
import { browser, finish, ok, O, COOKIE, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'

/** Before the page's own code: every frame until three seconds after the loader has gone. */
const watch = () => {
  const L = window.__frames = { bar: [], names: [], rates: [], colours: new Set(), bad: [], blinks: [], frames: 0, framedLeast: Infinity }
  const faces = new Map(), cardsSeen = new Map()
  const seen = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false } return true }
  const inView = (r) => r.width > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight
  const tick = (t) => {
    const screen = document.querySelector('.fb-loader-screen'), P = window.__fbProgress
    const block = screen?.querySelector('.fb-progress.on')
    if (block && !screen.classList.contains('leaving')) {
      const track = block.querySelector('.fb-bar'), fill = track.querySelector('i')
      L.bar.push([t, fill.getBoundingClientRect().width / track.getBoundingClientRect().width, P.real()])
      const name = block.querySelector('.fb-step').textContent
      if (L.names.at(-1)?.[1] !== name) L.names.push([t, name])
      L.label ??= block.getAttribute('aria-label'); L.live ??= block.querySelector('[aria-live]')?.getAttribute('aria-live'); L.role ??= block.getAttribute('role')
    }
    const mark = screen?.querySelector('.fb-loader')
    if (mark && P && !screen.classList.contains('leaving')) { L.rates.push([t, mark.getAnimations().find((a) => a.animationName === 'fb-turn')?.playbackRate ?? 0]); L.colours.add([...mark.querySelectorAll('path')].map((p) => getComputedStyle(p).fill).join(' ')) }
    if (screen?.classList.contains('leaving')) L.leftAt ??= t
    const world = document.querySelector('.world')
    if (world && (!screen || +getComputedStyle(screen).opacity < 0.95)) {
      L.shownAt ??= t
      L.frames++
      const links = world.querySelector('svg.links'), lines = !!links && links.querySelectorAll('path').length > 0 && seen(links)
      const seats = new Set((world.querySelector('svg.seats')?.dataset.seats ?? '').split(' ').filter(Boolean))
      let framed = 0
      for (const c of world.querySelectorAll(':scope > .pcard')) {
        const id = c.dataset.person, ava = c.querySelector('.ava'), a = ava?.getBoundingClientRect(), capEl = c.querySelector('.cap'), cap = capEl && inView(capEl.getBoundingClientRect()) && seen(capEl)
        const ring = !!a && inView(a) && seen(ava)
        if (ring) framed++
        // Words or a line to this person in sight, but no ring: what the phone showed (years with no face).
        if ((cap || lines) && a && inView(a) && !ring && !seats.has(id)) L.bad.push([Math.round(t), id, cap ? 'words' : 'line'])
        const o = +getComputedStyle(c).opacity, was = cardsSeen.get(id) ?? 0
        if (was > 0.95 && o < 0.5) L.blinks.push([Math.round(t), id, 'card'])
        cardsSeen.set(id, Math.max(was, o))
        const img = c.querySelector('.portrait-photo')
        if (img) { const v = +getComputedStyle(img).opacity, f = faces.get(id) ?? 0; if (f > 0.9 && v < 0.5) L.blinks.push([Math.round(t), id, 'face']); faces.set(id, Math.max(f, v)) }
      }
      L.framedLeast = Math.min(L.framedLeast, framed)
      L.seats = Math.max(L.seats ?? 0, seats.size)
    }
    if (L.shownAt && t - L.shownAt > 3000) { L.done = true; return }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

const { persons } = await (await fetch(`${O}/api/v1/graph`, { headers: { cookie: COOKIE, origin: O } })).json()
const people = persons.length > 120 ? persons.length : 0, tag = people ? `-${people}` : ''
const br = await browser()
const ctx = await br.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true, locale: 'ru-RU' })
await ctx.addCookies([...cookiesFor(O, COOKIE), { name: 'folkbranch-lang', value: 'ru', url: O }])
await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
await ctx.addInitScript(watch)
const page = await ctx.newPage(), errors = []
page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)))
const cdp = await ctx.newCDPSession(page)
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
// Chrome's own "Slow 4G".
await cdp.send('Network.enable')
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 562.5, downloadThroughput: 1.6 * 1024 * 1024 * 0.9 / 8, uploadThroughput: 750 * 1024 * 0.9 / 8 })
// The frames the screen shows (the compositor's), to see the mark turn while the page's thread is held.
const shots = []
cdp.on('Page.screencastFrame', (f) => { shots.push({ t: f.metadata.timestamp, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}) })
await cdp.send('Page.startScreencast', { format: 'png', maxWidth: 360, everyNthFrame: 1 })
await page.goto(O + '/', { waitUntil: 'commit', timeout: 60000 })
await page.locator('.fb-progress.on').waitFor({ state: 'attached', timeout: 30000 })
await sleep(400)
await shot(page, `portrait-frames-loader${tag}`)
// The page's thread held for 300 ms while the loader turns.
const held = await page.evaluate(() => { const from = performance.now(); while (performance.now() - from < 300); return [performance.timeOrigin + from, performance.timeOrigin + performance.now()] })
await sleep(300)
await cdp.send('Page.stopScreencast')
const crop = async (b64) => { const sharp = (await import('sharp')).default; return (await sharp(Buffer.from(b64, 'base64')).extract({ left: 140, top: 300, width: 80, height: 72 }).raw().toBuffer()).toString('base64') }
const during = shots.filter((s) => s.t * 1000 >= held[0] + 40 && s.t * 1000 <= held[1])
const looks = new Set(await Promise.all(during.map((s) => crop(s.data))))
await page.waitForFunction(() => window.__frames?.done, null, { timeout: 90000, polling: 250 })
const L = await page.evaluate(() => ({ ...window.__frames, colours: [...window.__frames.colours] }))
await shot(page, `portrait-frames-chart${tag}`)

// The bar: against the work counted, its steps between frames, and how long it ever stood still.
// Against the count, as the bar can show it: it eases toward each new count by a few points per frame, so each
// frame is held to the count of any moment in the 0.4 s before it.
const off = Math.max(...L.bar.map(([t, b]) => Math.min(...L.bar.filter(([u]) => u <= t && u >= t - 400).map(([, , r]) => Math.abs(b - r)))))
const leaps = Math.max(0, ...L.bar.slice(1).map(([, b], i) => b - L.bar[i][1]))
const back = Math.min(0, ...L.bar.slice(1).map(([, b], i) => b - L.bar[i][1]))
let still = 0
for (let i = 0, from = 0; i < L.bar.length; i++) { if (Math.abs(L.bar[i][1] - L.bar[from][1]) > 0.002) from = i; still = Math.max(still, L.bar[i][0] - L.bar[from][0]) }
ok('the loader is a progress bar called by name, its steps told politely', L.role === 'progressbar' && L.label === 'Загрузка' && L.live === 'polite' && L.bar.length > 20, `${L.role} «${L.label}», ${L.live}, ${L.bar.length} frames`)
ok('the first visible frame starts at zero', L.bar[0]?.[1] === 0, String(L.bar[0]?.[1]))
ok('its bar follows the work counted, within 10 points', off <= 0.1, `${Math.round(off * 100)} points at most`)
ok('it never goes back, never leaps more than 15 points a frame, never stands still for 1.5 s', back > -0.005 && leaps <= 0.15 && still < 1500, `back ${Math.round(back * 100)}, leap ${Math.round(leaps * 100)}, still ${Math.round(still)} ms`)
ok('and it is not full before the loader goes', L.bar.every(([, b]) => b < 0.995), `${Math.round(Math.max(...L.bar.map(([, b]) => b)) * 100)} % at most`)
// The names: in order, the first that of the app's files, at least 0.9 s between changes.
const order = ['Подключаем библиотеки', 'Готовим инструменты', 'Настраиваем оформление', 'Открываем архив', 'Читаем данные', 'Разбираем родственные связи', 'Расставляем людей', 'Проявляем фото', 'Почти готово']
const spans = L.names.map(([t, n], i) => [n, (L.names[i + 1]?.[0] ?? L.leftAt ?? t) - t])
ok('it names the steps in order, beginning with the app\'s files', L.names.filter(([, n]) => order.slice(0, 3).includes(n)).length >= 2 && L.names.every(([, n], i) => i === 0 ? order.slice(0, 3).includes(n) : order.indexOf(n) > order.indexOf(L.names[i - 1][1])), spans.map(([n, ms]) => `${n} ${Math.round(ms)}`).join(' · '))
ok('names change at most once per 0.9 s while loading', spans.slice(0, -1).every(([, ms]) => ms >= 880), spans.map(([, ms]) => `${Math.round(ms)}`).join(', '))
// The mark: its own even pace while the page loads (it spins up only as it goes, loader.tsx); its colours its own; turning while the thread is held.
ok('the mark turns at its own pace while the work goes on, never sped up', L.rates.length > 20 && L.rates.every(([, r]) => r === 1), `${L.rates.length} frames, rates ${[...new Set(L.rates.map(([, r]) => r))].join(', ')}`)
ok('its two parts keep their colours in every frame', L.colours.length === 1, L.colours.join(' | '))
ok('it goes on turning while the page\'s thread is held for 300 ms', during.length >= 4 && looks.size >= during.length - 1, `${during.length} frames on the screen, ${looks.size} different`)
// The chart.
ok('from the first frame of the chart, everyone in sight with a line or words has a ring: a card or a seat', L.frames > 20 && !L.bad.length, `${L.frames} frames, ${L.bad.length} without: ${JSON.stringify(L.bad.slice(0, 4))}`)
ok('nobody comes after their lines: the chart is never seen without people', L.framedLeast > 0, `fewest rings in a frame ${L.framedLeast}`)
ok('no card or face, once shown, fades or blinks out', !L.blinks.length, JSON.stringify(L.blinks.slice(0, 4)))
if (people) ok('the large family keeps places for those not drawn yet', L.seats > 0, `${L.seats} seats at most`)
ok('no errors on the page', !errors.length, errors.slice(0, 2).join(' | '))
await ctx.close()
await br.close()
finish()
