// The loader's going and the chart's coming (components/ui/loader.tsx, components/chart-reveal.ts), at many sizes of screen: the
// mark goes into a point and the chart grows out of that very point, as one layer, and ends exactly where it stands. Nothing of
// the chart is seen before it begins to grow, the loader never comes back nor stands twice, every face in the window is there
// before, and none is asked for in the window in the three seconds after. On a slow phone (the processor four and six times
// slower) its frames hold. The large family (people: 600) is the case of the frames.
import { existsSync } from 'node:fs'
import { webkit } from 'playwright-core'
import { browser, finish, ok, O, COOKIE, shot, sleep } from './lib.mjs'
import { cookiesFor } from './serve.mjs'

/** Every frame from the start: the mark's middle, the cover, the chart's layer, the frames and long tasks of the growing. */
const watch = () => {
  const L = window.__reveal = { screens: 0, coverBack: false, flash: 0, frames: [], long: [] }
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) new PerformanceObserver((l) => l.getEntries().forEach((e) => L.long.push([e.startTime, e.duration]))).observe({ type: 'longtask' })
  let last = 0, low = 1
  const tick = (t) => {
    const screens = document.querySelectorAll('.fb-loader-screen'), screen = screens[0], world = document.querySelector('.world-stage > .world'), stage = world?.parentElement
    const label = screen?.querySelector('.fb-progress.on .fb-step')?.textContent
    if (label && !screen.classList.contains('leaving')) {
      if (label !== L.label) { L.label = label; L.since = t }
    } else if (L.label) L.lastMs ??= t - L.since
    L.screens = Math.max(L.screens, screens.length)
    const mark = screen?.querySelector('.fb-loader'), size = screen?.querySelector('.fb-loader-size')
    const shrinking = size?.getAnimations().some((a) => a.effect?.getKeyframes?.().some((k) => k.transform === 'scale(0)') && (a.effect.getComputedTiming().progress ?? 0) > 0)
    if (mark && !shrinking) { const r = mark.getBoundingClientRect(); L.mark = [r.left + r.width / 2, r.top + r.height / 2] }
    const cover = screen ? +getComputedStyle(screen).opacity : 0
    if (cover < 0.5) low = Math.min(low, cover)
    if (low < 0.5 && cover > 0.6) L.coverBack = true
    if (world) {
      // Growing: past the wait it was given (before, it stands invisible under the cover).
      // What grows is the window onto the chart (.world-stage), not the chart's own layer.
      const growing = stage.getAnimations().some((a) => Number(a.currentTime ?? 0) > Number(a.effect.getTiming().delay ?? 0))
      // A large family does not grow (chart-reveal.ts): it comes as the cover goes, and that is its moment.
      const faded = world.classList.contains('large') && cover < 0.99 && !!world.querySelector('.pcard')
      if (faded && L.grownAt == null) { L.growAt ??= t; L.large = true; if (last) L.frames.push(t - last) }
      if (L.large && L.growAt != null && cover < 0.02) L.grownAt ??= t
      if (growing) {
        L.growAt ??= t; if (last) L.frames.push(t - last)
        // Where it grows from, as the screen shows it: the one point the growing leaves in place.
        const now = new DOMMatrix(getComputedStyle(stage).transform), s = now.a, c = stage.parentElement.getBoundingClientRect()
        if (Math.abs(1 - s) > 0.15) (L.points ??= []).push([now.e / (1 - s) + c.left, now.f / (1 - s) + c.top])
      }
      else if (L.growAt != null) L.grownAt ??= t
      // Seen before it grows: the cover thinner than it is, and the chart neither growing nor grown.
      if (cover < 0.99 && L.growAt == null && +getComputedStyle(stage).opacity > 0.01 && world.querySelector('.pcard')) L.flash++
    }
    last = t
    if (L.grownAt && t - L.grownAt > 3200) { L.done = true; return }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

const { persons } = await (await fetch(`${O}/api/v1/graph`, { headers: { cookie: COOKIE, origin: O } })).json()
const large = persons.length > 120
const SIZES = large ? [['820x1180', 820, 1180, 2], ['360x800', 360, 800, 2.6]] : [
  ['320x568', 320, 568, 2], ['360x640', 360, 640, 3], ['360x800', 360, 800, 2.6], ['375x667', 375, 667, 2], ['390x844', 390, 844, 3], ['412x915', 412, 915, 2.6],
  ['768x1024', 768, 1024, 2], ['820x1180', 820, 1180, 2], ['1180x820', 1180, 820, 2], ['1024x768', 1024, 768, 1], ['1280x800', 1280, 800, 1], ['1440x900', 1440, 900, 1], ['1920x1080', 1920, 1080, 1],
]
const engines = !large && existsSync(webkit.executablePath()) ? ['webkit', 'chromium'] : ['chromium']
const p95 = (a) => { const s = a.toSorted((x, y) => x - y); return s[Math.floor(s.length * 0.95)] ?? 0 }

async function visit(br, [name, width, height, dpr], { cpu = 0, mobile = width < 900, query = '', turn = null, slowPortrait = false } = {}) {
  const ctx = await br.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, isMobile: mobile && br.browserType().name() !== 'firefox', hasTouch: mobile, locale: 'ru-RU' })
  await ctx.addCookies(cookiesFor(O, COOKIE))
  await ctx.addInitScript(() => { try { localStorage.setItem('folkbranch-tour', '1') } catch {} })
  await ctx.addInitScript(watch)
  const page = await ctx.newPage(), errors = [], asked = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  page.on('request', (r) => { const m = /\/api\/v1\/persons\/([^/]+)\/avatar/.exec(r.url()); if (m) asked.push([Date.now(), m[1]]) })
  if (cpu && br.browserType().name() === 'chromium') await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: cpu })
  // A fast visit can finish before any label is painted. Keep the portrait requests
  // in flight on the slow connection so the last step is exercised on every screen.
  if (slowPortrait) await page.addInitScript(() => {
    const fetch = window.fetch.bind(window)
    let available
    window.fetch = async (...args) => {
      const response = await fetch(...args)
      if (/\/api\/v1\/(?:avatars|persons\/[^/]+\/avatar)\?/.test(response.url)) {
        available ??= new Promise(resolve => setTimeout(resolve, 2600))
        await available
      }
      return response
    }
  })
  await page.goto(O + '/' + query, { waitUntil: 'commit', timeout: 60000 })
  if (turn) { await sleep(turn.after); await page.setViewportSize(turn.to) }
  await page.waitForFunction(() => window.__reveal?.grownAt != null, null, { timeout: 60000, polling: 100 })
  const grownAt = Date.now()
  await page.waitForFunction(() => window.__reveal?.done, null, { timeout: 15000, polling: 100 })
  const L = await page.evaluate(() => window.__reveal)
  // In the window now: every person a ring with a face or its silhouette; the world exactly where its own transform puts it, and its window with no transform left.
  const here = await page.evaluate(() => {
    const world = document.querySelector('.world-stage > .world'), inView = (r) => r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight
    const ids = [...world.querySelectorAll(':scope > .pcard')].filter((c) => inView(c.querySelector('.ava').getBoundingClientRect())).map((c) => c.dataset.person)
    const bare = ids.filter((id) => { const p = world.querySelector(`.pcard[data-person="${id}"] .portrait`); return p && p.dataset.here === undefined && !p.querySelector('.portrait-wait') && !p.style.backgroundImage })
    const own = new DOMMatrix(world.style.transform), now = new DOMMatrix(getComputedStyle(world).transform), stage = new DOMMatrix(getComputedStyle(world.parentElement).transform)
    return { ids, bare, off: Math.max(Math.abs(own.e - now.e), Math.abs(own.f - now.f), Math.abs(own.a - now.a) * 1000, Math.abs(stage.e), Math.abs(stage.f), Math.abs(stage.a - 1) * 1000), willChange: world.parentElement.style.willChange }
  })
  const late = asked.filter(([t, id]) => t >= grownAt - 1000 && here.ids.includes(id))
  await shot(page, `loader-reveal-${name}${cpu ? `-${cpu}x` : ''}`)
  await ctx.close()
  const mid = (i) => (L.points ?? []).map((p) => p[i]).toSorted((a, b) => a - b)[Math.floor((L.points ?? []).length / 2)]
  return { L, here, late, errors, gap: L.mark && L.points?.length ? Math.hypot(L.mark[0] - mid(0), L.mark[1] - mid(1)) : Infinity, said: `mark ${L.mark?.map(Math.round)}, grows from ${L.points?.length ? [mid(0), mid(1)].map(Math.round) : '?'} (${L.points?.length ?? 0} frames)` }
}

let br
for (const engine of engines) {
  const b = engine === 'webkit' ? await webkit.launch() : (br = await browser())
  for (const size of engine === 'webkit' ? SIZES.filter(([n]) => ['390x844', '820x1180', '1440x900'].includes(n)) : SIZES) {
    const r = await visit(b, size, { slowPortrait: !large })
    const what = `${engine} ${size[0]}`
    ok(`${what}: a visible final step has time to be read`, (large && !r.L.label) || r.L.lastMs >= 880, JSON.stringify([r.L.label, r.L.lastMs]))
    if (!large) ok(`${what}: the chart grows out of the mark's middle (within 2 px) and ends exactly in its place`, r.gap <= 2 && r.here.off <= 0.5 && !r.here.willChange, `${r.gap.toFixed(1)} px: ${r.said}, ${r.here.off.toFixed(2)} off, will-change «${r.here.willChange}»`)
    ok(`${what}: nothing of the chart is seen before it grows, one loader only, never back`, !r.L.flash && r.L.screens === 1 && !r.L.coverBack, JSON.stringify({ flash: r.L.flash, screens: r.L.screens, back: r.L.coverBack }))
    ok(`${what}: every face in the window is there, or its silhouette, and none is asked for after`, !r.here.bare.length && !r.late.length && r.here.ids.length > 0, `${r.here.ids.length} in the window, ${r.here.bare.length} bare, ${r.late.length} asked late`)
    ok(`${what}: no errors`, !r.errors.length, r.errors.join(' | '))
  }
  if (b !== br) await b.close()
}

// Turned while it opens, and opened on a person (their card open beside the chart): the point is still the mark's.
if (!large) {
const turned = await visit(br, ['390x844', 390, 844, 3], { turn: { after: 300, to: { width: 844, height: 390 } } })
ok('turned while it opens: the chart grows out of the mark where it then is', turned.gap <= 2 && turned.here.off <= 0.5, `${turned.gap.toFixed(1)} px: ${turned.said}`)
const someone = persons.find((p) => !p.hidden)?.id
const opened = await visit(br, ['1440x900', 1440, 900, 1], { query: `?p=${someone}` })
ok('opened on a person, their card open: the chart grows out of the mark all the same', opened.gap <= 2 && opened.here.off <= 0.5, `${opened.gap.toFixed(1)} px: ${opened.said}`)
}

// The frames of the growing on a slow phone.
for (const cpu of [4, 6]) {
  const size = large ? ['820x1180', 820, 1180, 2] : ['360x800', 360, 800, 2.6]
  const r = await visit(br, size, { cpu })
  const f = r.L.frames, long = r.L.long.filter(([at, d]) => at + d >= r.L.growAt && at <= r.L.grownAt)
  ok(`${cpu}× slower: ${large ? 'its coming' : 'the growing'} holds its frames (p95 within 25 ms${cpu === 4 ? ', none over 34 ms' : ''}), no long task in it`, f.length > (large ? 0 : 10) && p95(f) <= 25 && (cpu !== 4 || Math.max(...f) <= 34) && !long.length, `${f.length} frames, p95 ${Math.round(p95(f))} ms, longest ${Math.round(Math.max(...f))} ms, long tasks ${long.map(([, d]) => Math.round(d)).join(',') || 0}`)
}
await br.close()
finish()
