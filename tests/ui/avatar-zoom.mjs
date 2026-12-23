// Faces on the chart while it is zoomed and moved, frame by frame: one once shown never goes away or turns into a bare circle,
// a sharper copy comes only after the zoom has stopped and only for those in the window, one that does not come leaves the
// face as it is, and no request repeats without end. And how long the frames are, with the processor slowed four times.
import { browser, finish, ok, open, O, shot, sleep } from './lib.mjs'

const AVATAR = /\/api\/v1\/persons\/([^/]+)\/avatar\?.*\bs=(\d+)/
const br = await browser()

/** In the page: a zoom by the wheel at an even pace, and a look at every face in every frame. */
const tools = () => {
  const el = document.querySelector('.canvas')
  const k = () => Number(el.style.getPropertyValue('--k'))
  const wheel = (dy, dx = 0) => el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight / 2, deltaY: dy, deltaX: dx }))
  const frame = () => new Promise((r) => requestAnimationFrame(r))
  /** The people on the page whose photo stands drawn: whole, and not under its silhouette. */
  // Live collections follow photo replacements without two selector queries and
  // a temporary array per person in every measured frame.
  const portraits = new WeakMap()
  const faces = () => {
    const result = new Map()
    for (const c of document.querySelectorAll('.world > .pcard')) {
      let parts = portraits.get(c)
      if (!parts) {
        parts = { images: c.getElementsByClassName('portrait-photo'), boxes: c.getElementsByClassName('portrait') }
        portraits.set(c, parts)
      }
      let size = 0
      if (parts.boxes[0]?.dataset.here !== undefined) {
        for (let i = 0; i < parts.images.length; i++) {
          const img = parts.images[i]
          if (img.complete && img.naturalWidth > 0) { size = img.naturalWidth; break }
        }
      }
      result.set(c.dataset.person, size)
    }
    return result
  }
  window.__faces = {
    k, faces,
    async zoom(to, ms) {
      const shown = new Set(), lost = new Map(), frames = [], counts = []
      const look = () => { const now = faces(); let n = 0; for (const [id, size] of now) { if (size) { shown.add(id); n++ } else if (shown.has(id)) lost.set(id, (lost.get(id) ?? 0) + 1) } counts.push(n) }
      const from = k(), total = Math.log2(to / from)
      look()
      let last = await frame(), at = 0
      const t0 = last
      for (;;) {
        const t = Math.min(1, (last - t0) / ms)
        if (t > at) { wheel(-(t - at) * total * 500); at = t }
        const now = await frame()
        frames.push(now - last); last = now
        look()
        if (now - t0 > ms + 900) break
      }
      return { lost: [...lost], frames, least: Math.min(...counts), first: counts[0], shown: shown.size, k: k() }
    },
  }
}
const start = async (size, scale = 2) => {
  const s = await open({ newContext: (o) => br.newContext({ ...o, deviceScaleFactor: scale }) }, size, { lang: 'en' })
  const asked = []
  s.page.on('request', (r) => {
    const m = AVATAR.exec(r.url())
    if (m) asked.push({ id: m[1], size: +m[2], at: Date.now(), url: r.url() })
    // Several at once (GET avatars, lib/chart-faces.ts): each of them counts as asked for.
    const u = new URL(r.url())
    if (u.pathname === '/api/v1/avatars') for (const id of (u.searchParams.get('ids') ?? '').split(',')) asked.push({ id, size: +u.searchParams.get('s'), at: Date.now(), url: `${u.pathname}?s=${u.searchParams.get('s')}#${id}` })
  })
  await s.page.goto(O)
  await s.page.locator('.pcard .portrait[data-here]').first().waitFor({ timeout: 60000 })
  await sleep(4500)
  await s.page.evaluate(tools)
  return { ...s, asked }
}
const go = (page, to, ms) => page.evaluate(([to, ms]) => window.__faces.zoom(to, ms), [to, ms])

// Near, far, and back: every frame.
{
  const { page, asked, ctx, errors } = await start({ width: 1280, height: 860 })
  const all = await page.evaluate(() => document.querySelectorAll('.pcard').length)
  const first = await page.evaluate(() => [...window.__faces.faces().values()].filter(Boolean).length)
  ok('the faces in the window are there after opening', first > 10, `${first} of ${all} cards`)
  for (const [to, ms] of [[1.6, 900], [0.5, 700], [0.15, 900], [0.9, 900], [0.3, 500], [1.2, 500]]) {
    const before = asked.length
    const r = await go(page, to, ms)
    ok(`zoom to ${to}: no face once shown goes away, in ${r.frames.length} frames`, !r.lost.length, `faces shown ${r.shown}, lost ${JSON.stringify(r.lost.slice(0, 3))}; asked for ${asked.length - before}`)
  }
  await go(page, 0.15, 900)
  await shot(page, 'avatar-zoom-far')
  const far = await page.evaluate(() => { const f = [...window.__faces.faces().values()]; return { seen: f.filter(Boolean).length, all: f.length, far: !!document.querySelector('.world.far') } })
  ok('seen from afar the faces are still there', far.far && far.seen / far.all > 0.9, JSON.stringify(far))
  const sizes = [...new Set(asked.map((a) => a.size))].sort((a, b) => a - b)
  ok('the size follows the zoom', sizes.length >= 3 && sizes.every((s) => [32, 64, 128, 256, 512].includes(s)), `sizes asked for: ${sizes}`)
  const twice = asked.map((a) => a.url).filter((u, i, l) => l.indexOf(u) !== i)
  ok('no size of a face is asked for twice', !twice.length, `${asked.length} requests, repeated ${twice.length}`)
  ok('no errors on the page', !errors?.length, (errors ?? []).slice(0, 2).join(' | '))
  await ctx.close()
}

// A sharper copy waits for the zoom to stop; while it is on its way, and when it never comes, the coarse one stays.
{
  const { page, asked, ctx } = await start({ width: 1280, height: 860 })
  await go(page, 0.5, 400)
  let mode = 'hold', free
  const gate = new Promise((r) => { free = r })
  await page.route((u) => AVATAR.test(u.href) && +u.searchParams.get('s') >= 256, async (r) => { if (mode === 'hold') await gate; return mode === 'refuse' ? r.fulfill({ status: 500, body: '' }) : r.continue() })
  asked.length = 0
  const moving = page.evaluate(() => window.__faces.zoom(1.8, 1200)), t0 = Date.now()
  const r = await moving
  const upgrade = asked.filter((a) => a.size >= 256)
  ok('a sharper copy is asked for only once the zoom has stopped', upgrade.length > 0 && Math.min(...upgrade.map((a) => a.at)) - t0 > 1200, `first after ${Math.min(...upgrade.map((a) => a.at)) - t0} ms, ${upgrade.length} asked`)
  const inWindow = await page.evaluate(() => [...document.querySelectorAll('.pcard .ava')].filter((a) => { const b = a.getBoundingClientRect(); return b.right > -70 && b.left < innerWidth + 70 && b.bottom > -70 && b.top < innerHeight + 70 }).length)
  ok('and only for the people in the window', new Set(upgrade.map((a) => a.id)).size <= inWindow, `${new Set(upgrade.map((a) => a.id)).size} people, ${inWindow} in the window`)
  const held = await page.evaluate(() => [...window.__faces.faces().values()])
  ok('while it is on its way the coarse face stays', !r.lost.length && held.filter(Boolean).length > 0 && Math.max(...held) <= 128, `widest shown ${Math.max(...held)} px`)
  await shot(page, 'avatar-zoom-waiting')
  // All of it watched as the sharp ones take over.
  const swap = page.evaluate(() => window.__faces.zoom(window.__faces.k(), 1500))
  mode = 'pass'; free()
  const s = await swap
  const sharp = Math.max(...await page.evaluate(() => [...window.__faces.faces().values()]))
  // The demo family's photos are small: the copy of 256 px holds as much as there is of them, 200 and some.
  ok('the sharp one takes its place without a gap', !s.lost.length && sharp > 128, `lost ${s.lost.length}, widest ${sharp} px`)
  await shot(page, 'avatar-zoom-sharp')
  await ctx.close()
}
{
  const { page, asked, ctx } = await start({ width: 1280, height: 860 })
  await go(page, 0.5, 400)
  await page.route((u) => AVATAR.test(u.href) && +u.searchParams.get('s') >= 256, (r) => r.fulfill({ status: 500, body: '' }))
  asked.length = 0
  const r = await go(page, 1.8, 600)
  await sleep(9000)
  const by = {}; for (const a of asked.filter((a) => a.size >= 256)) by[a.url] = (by[a.url] ?? 0) + 1
  const kept = await page.evaluate(() => [...document.querySelectorAll('.pcard')].filter((c) => { const b = c.getBoundingClientRect(); return b.right > 0 && b.left < innerWidth && b.bottom > 0 && b.top < innerHeight }).map((c) => window.__faces.faces().get(c.dataset.person)))
  ok('a sharper copy that does not come leaves the face as it is', !r.lost.length && kept.length > 0 && kept.every(Boolean), `${kept.length} in the window`)
  // Each failure is an <img> request and one question about why.
  ok('and is asked for again only after pauses', Object.keys(by).length > 0 && Math.max(...Object.values(by)) <= 6, `at most ${Math.max(...Object.values(by))} requests in 10 s`)
  await ctx.close()
}

// The frames, with the processor four times slower. The bound is loose, for busy machines; the report keeps the real numbers.
{
  const { page, ctx } = await start({ width: 1280, height: 860 })
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await go(page, 0.2, 800)
  const frames = []
  for (const to of [1.5, 0.2, 1.5, 0.2]) frames.push(...(await go(page, to, 1500)).frames)
  frames.sort((a, b) => a - b)
  const p95 = frames[Math.floor(frames.length * 0.95)], long = frames.filter((f) => f > 84).length
  ok('zooming holds its frames on a slow processor', p95 <= 51 && long <= frames.length * 0.01, `p95 ${p95.toFixed(0)} ms, longest ${frames.at(-1).toFixed(0)} ms, ${frames.filter((f) => f > 51).length} over 50 ms of ${frames.length}`)
  await ctx.close()
}

await br.close()
finish()
