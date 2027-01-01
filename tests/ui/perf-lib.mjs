// Pinch gestures on the chart and panel timings.
// Measuring how fast a side panel opens: shared by scripts/perf-sidebars.mjs (the report) and tests/ui/perf-sidebars.mjs (the guard).
// Everything is read inside the page: the click, the first frame after the panel is in the page, the end of its animation,
// long tasks (with the scripts that caused them), dropped frames, and React commits (through the DevTools hook, which a
// production build also calls).
import { chromium } from 'playwright-core'
import { cookiesFor } from './serve.mjs'

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Runs in every page before the app: records what the measurement needs under window.__perf. */
export const INIT = () => {
  const P = (window.__perf = { t0: 0, long: [], loaf: [], frames: [], commits: [], anim: [], muts: [], mount: 0, mountFrame: 0, watch: '', on: false, react: window.__PERF_REACT ? [] : null })
  try { localStorage.setItem('folkbranch-tour', '1') } catch {}
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { isDisabled: false, supportsFiber: true, renderers: new Map(), inject() { return 1 }, onCommitFiberRoot(_id, root) {
      if (!P.on) return
      const now = performance.now()
      P.commits.push(now)
      // A profiling build (next build --profile) keeps how long each component took: summed by name for this commit.
      if (!P.react) return
      try {
        const own = new Map(); let total = 0
        const walk = (f) => {
          for (; f; f = f.sibling) {
            if (typeof f.actualDuration === 'number' && f.actualDuration > 0 && (f.flags & 1)) {
              let kids = 0; for (let c = f.child; c; c = c.sibling) kids += c.actualDuration || 0
              const self = f.actualDuration - kids
              const name = (typeof f.type === 'function' ? f.type.displayName || f.type.name : f.type?.displayName || f.type?.render?.name || f.type?.type?.name || f.type?.type?.displayName || (f.tag === 3 ? 'root' : '')) || ''
              if (name && self > 0.05) own.set(name, (own.get(name) ?? 0) + self)
            }
            if (f.child) walk(f.child)
          }
        }
        walk(root.current)
        total = root.current.actualDuration
        P.react.push({ at: now, total, top: [...own].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n, d]) => `${n} ${d.toFixed(1)}`) })
      } catch (e) { P.react.push({ err: String(e) }) }
    }, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, checkDCE() {}, supportsFlight: true }
  const obs = (type, fn) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: false }) } catch {} }
  obs('longtask', (e) => P.long.push({ s: e.startTime, d: e.duration }))
  obs('long-animation-frame', (e) => P.loaf.push({ s: e.startTime, d: e.duration, block: e.blockingDuration, scripts: (e.scripts ?? []).map((x) => ({ d: Math.round(x.duration), src: (x.sourceURL || '').split('/').slice(-2).join('/'), fn: x.sourceFunctionName || x.invoker || '', type: x.invokerType })) }))
  addEventListener('pointerdown', () => { if (!P.on) return; P.t0 = performance.now() }, true)
  addEventListener('click', () => { if (P.on && !P.t0) P.t0 = performance.now() }, true)
  // Only the panel's own animation counts, not a button changing colour inside it.
  const own = (e) => { const el = e.target; return P.watch && el?.matches && (el.matches(P.watch) || el.parentElement?.matches?.(P.watch)) }
  addEventListener('animationend', (e) => { if (P.on && own(e)) P.anim.push({ t: performance.now(), name: e.animationName }) }, true)
  addEventListener('transitionend', (e) => { if (P.on && own(e) && ['transform', 'opacity'].includes(e.propertyName)) P.anim.push({ t: performance.now(), name: 'tr:' + e.propertyName }) }, true)
  const frame = (ts) => { if (P.on) P.frames.push(ts); requestAnimationFrame(frame) }
  requestAnimationFrame(frame)
  new MutationObserver((list) => {
    if (!P.on) return
    const now = performance.now()
    for (const m of list) {
      if (P.watch && !P.mount) {
        const hit = [...m.addedNodes].some((n) => n.nodeType === 1 && (n.matches?.(P.watch) || n.querySelector?.(P.watch)))
          || (m.type === 'attributes' && m.target.matches?.(P.watch))
        if (hit) { P.mount = now; requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => { P.mountFrame = performance.now() }; c.port2.postMessage(0) }) }
      }
      P.muts.push(now)
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
}

/** Chrome by default (the speed budgets were measured with it); FG_CHANNEL=bundled uses Playwright's own Chromium. */
export async function launch({ headless = true } = {}) { return chromium.launch({ headless, ...(process.env.FG_CHANNEL === 'bundled' ? { args: ['--use-mock-keychain', '--password-store=basic'] } : { channel: process.env.FG_CHANNEL || 'chrome' }) }) }

/** A signed-in page at a size. */
export async function openPage(br, B, cookie, size) {
  const phone = size.width <= 640
  const ctx = await br.newContext({ viewport: size, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1, locale: 'en-GB' })
  await ctx.addCookies(cookiesFor(B, cookie))
  await ctx.addInitScript((on) => { window.__PERF_REACT = on }, process.env.PERF_REACT === '1')
  await ctx.addInitScript(INIT)
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)))
  return { page, ctx, cdp, errors }
}

export const throttle = (cdp, rate) => cdp.send('Emulation.setCPUThrottlingRate', { rate })

/**
 * One measured action. `act` does the click; `watch` is the selector whose arrival is the panel's first appearance.
 * Returns times relative to the click: first (the panel's first painted frame), anim (end of its animation, or the first
 * frame when it has none), settle (the last change in the page), long tasks, blocking time, dropped frames, commits.
 */
export async function measure(page, act, watch, { settleQuiet = 250, limit = 4000 } = {}) {
  await page.evaluate((w) => { const P = window.__perf; Object.assign(P, { t0: 0, long: [], loaf: [], frames: [], commits: [], anim: [], muts: [], mount: 0, mountFrame: 0, watch: w, on: true, react: P.react ? [] : null }) }, watch)
  await act()
  const start = Date.now()
  // Wait until the panel is in, then until the page is quiet.
  for (;;) {
    await sleep(120)
    const st = await page.evaluate((q) => { const P = window.__perf; const last = P.muts.at(-1) ?? 0; return { mounted: !!P.mount, quiet: performance.now() - last, painted: !!P.mountFrame } }, settleQuiet)
    if (st.mounted && st.painted && st.quiet > settleQuiet) break
    if (Date.now() - start > limit * 3) break
  }
  return page.evaluate(() => {
    const P = window.__perf; P.on = false
    const t0 = P.t0 || 0, rel = (x) => Math.round((x - t0) * 10) / 10
    const first = P.mountFrame ? P.mountFrame - t0 : null
    const settle = (P.muts.at(-1) ?? t0) - t0
    const panelAnim = P.anim
    const animEnd = panelAnim.length ? Math.max(...panelAnim.map((a) => a.t)) - t0 : first
    const end = Math.max(animEnd ?? 0, first ?? 0)
    const long = P.long.filter((l) => l.s >= t0 - 5 && l.s <= t0 + settle + 300)
    const inWin = (l) => l.s <= t0 + end
    const gaps = []
    for (let i = 1; i < P.frames.length; i++) if (P.frames[i - 1] >= t0 - 20 && P.frames[i] <= t0 + end + 40) gaps.push(P.frames[i] - P.frames[i - 1])
    const dropped = gaps.reduce((n, g) => n + (g > 25 ? Math.round(g / 16.7) - 1 : 0), 0)
    return {
      first: first == null ? null : Math.round(first * 10) / 10, anim: Math.round(end * 10) / 10, settle: Math.round(settle * 10) / 10,
      long: long.map((l) => ({ at: rel(l.s), d: Math.round(l.d) })), longMax: Math.max(0, ...long.map((l) => l.d)), longDuring: Math.max(0, ...long.filter(inWin).map((l) => l.d)),
      tbt: Math.round(long.reduce((n, l) => n + Math.max(0, l.d - 50), 0)), dropped, worstGap: Math.round(Math.max(0, ...gaps)),
      commits: P.commits.filter((c) => c >= t0).length,
      react: P.react?.map((r) => ({ ...r, at: r.at && rel(r.at) })),
      loaf: P.loaf.filter((l) => l.s >= t0 - 5 && l.s <= t0 + settle + 300).map((l) => ({ at: rel(l.s), d: Math.round(l.d), scripts: l.scripts.filter((s) => s.d > 15).slice(0, 4) })),
    }
  })
}

export const median = (xs) => { const a = xs.filter((x) => x != null).sort((p, q) => p - q); return a.length ? a[Math.floor((a.length - 1) / 2)] : null }

/** Gives the archive what the stand has: markers on many people, a person with 40 markers, 30 ties. */
export async function seedStand(B, cookie, bigId) {
  const call = async (p, json, method) => {
    const x = await fetch(`${B}/api/v1/${p}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie, origin: B, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
    if (!x.ok) throw new Error(`${p} ${x.status}`)
    return x.json()
  }
  const kinds = ['patriarch', 'matriarch', 'breadwinner', 'family-historian', 'kinkeeper', 'peacemaker', 'caregiver', 'many-children', 'early-marriage', 'multiple-marriages', 'divorced', 'dekulakized', 'combat-veteran', 'emigrant', 'profession-dynasty', 'state-award', 'longevity', 'chronic-illness', 'faith-change', 'patriarchal-order', 'matriarchal-order', 'ww2-participant']
  const { persons } = await call('graph')
  const big = persons.find((p) => p.id === bigId) ?? persons[0]
  const mk = (n, salt) => Array.from({ length: n }, (_, i) => ({ id: `perf-${salt}-${i}`, kind: kinds[(i + salt) % kinds.length], ...(i % 3 ? { from: String(1900 + i) } : {}) }))
  await call(`persons/${big.id}`, { markers: mk(40, 0) }, 'PATCH')
  const people = persons.filter((p) => p.id !== big.id)
  for (let i = 0; i < 80; i++) await call(`persons/${people[i * 3 % people.length].id}`, { markers: mk(2 + (i % 5), i) }, 'PATCH').catch(() => {})
  const tk = ['close', 'care', 'conflict']
  let made = 0
  for (let i = 0; made < 30 && i < 200; i++) {
    const a = people[(i * 7) % people.length], b = people[(i * 7 + 5) % people.length]
    if (a.id !== b.id && (await call('ties', { aId: a.id, bId: b.id, kind: tk[i % 3] }).then(() => true).catch(() => false))) made++
  }
  return { bigId: big.id, ties: made }
}

// Run in the page. Each step sets a target zoom, gesture duration and pause in milliseconds.
export const pinch = async (steps) => {
  const el = document.querySelector('.canvas'), world = document.querySelector('.world'), W = innerWidth, H = innerHeight
  const num = (v) => parseFloat(el.style.getPropertyValue(v)), frame = () => new Promise((r) => requestAnimationFrame(r))
  const touch = (type, d) => {
    const all = [-d, d].map((dx, i) => ({ identifier: i + 1, target: el, clientX: W / 2 + dx, clientY: H / 2, pageX: W / 2 + dx, pageY: H / 2 })), e = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperties(e, { touches: { value: type === 'touchend' ? [] : all }, targetTouches: { value: all }, changedTouches: { value: all } })
    el.dispatchEvent(e)
  }
  // Inspect each card once on arrival. Walking the live HTMLCollection and
  // allocating a new map of 600 nodes at every frame measures the probe itself.
  const at = new Map(), seen = new Set(), lost = new Set(), frames = []
  const track = c => {
    const id = c.dataset?.person
    if (!id) return
    const entry = at.get(id)
    if (entry) entry.node = c
    else at.set(id, { node: c, cx: parseFloat(c.style.left) + 78, cy: parseFloat(c.style.top) + 34 })
  }
  const changes = records => {
    for (const r of records) for (const c of r.addedNodes) track(c)
  }
  const observer = new MutationObserver(changes)
  observer.observe(world, { childList: true })
  for (const c of world.children) track(c)
  const look = () => {
    changes(observer.takeRecords())
    const x = num('--tx'), y = num('--ty'), k = num('--k')
    for (const [id, { node, cx, cy }] of at) {
      const sx = x + cx * k, sy = y + cy * k
      if (sx < 0 || sy < 0 || sx > W || sy > H) continue
      if (node.parentElement === world && node.dataset.person === id) seen.add(id); else if (seen.has(id)) lost.add(id)
    }
  }
  let last = await frame()
  for (const [to, ms, rest] of steps) {
    const from = num('--k'), total = Math.log2(to / from), parts = Math.ceil(Math.abs(total) / 2.5), start = last
    let part = -1, base = 0, d = 0
    while (last - start <= ms + rest) {
      const t = (last - start) / ms
      if (t < 1) {
        const p = Math.min(parts - 1, Math.floor(t * parts)), s = total / parts
        if (p !== part) { if (part >= 0) touch('touchend', d); part = p; d = base = s > 0 ? 30 : 30 * 2 ** -s; touch('touchstart', d) }
        d = base * 2 ** (s * (t * parts - p)); touch('touchmove', d)
      } else if (d) { touch('touchend', d); d = 0 }
      look()
      const now = await frame()
      frames.push(now - last); last = now
    }
  }
  observer.disconnect()
  return { frames, lost: lost.size, seen: seen.size, family: at.size, cards: world.querySelectorAll(':scope > .pcard').length }
}
