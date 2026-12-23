// What moved on the screen after a window's first frame. Put into the page before its code; `__shift.start(selector)` right before
// the tap, `__shift.stop()` once it is quiet. Read after every painted frame, by where things are seen: a scroll, a transform and
// an opening animation count too. tests/ui/no-jumps.mjs uses it.
export function shiftProbe() {
  const lab = (window.__shift = {})
  const SKIP = new Set(['SCRIPT', 'STYLE', 'BR', 'WBR', 'OPTION', 'SOURCE', 'COL', 'COLGROUP'])
  // These move by nature: the loader, a spinner; who else is here changes by itself.
  const ALIVE = '[data-lazy-loading], .fb-loader, [data-loader], [role=status][aria-busy=true], .animate-spin, .animate-pulse, [data-collaborators]'
  const label = (e) => {
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue.trim()).join(' ').trim()
    const name = e.getAttribute('aria-label') || own || (e.matches('button, [role=tab], a') ? e.textContent.trim() : '') || e.getAttribute('placeholder') || ''
    const cls = typeof e.className === 'string' ? e.className.split(' ').filter(Boolean)[0] ?? '' : ''
    return `${e.tagName.toLowerCase()}${cls ? '.' + cls : ''}${name ? ` «${name.slice(0, 32)}»` : ''}`
  }
  /** The name by which the same thing is known after React replaced its node (a frame, then the window). */
  const key = (e) => { const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue.trim()).join(' ').trim(); return own.length > 1 ? `t:${own}` : null }
  const CHOSEN = { chosen: true }
  let run = null
  const look = (root) => {
    const seen = new Map()
    const walk = (e, clip, fixedClip) => {
      if (SKIP.has(e.tagName) || e.matches(ALIVE)) return
      const s = getComputedStyle(e)
      if (s.display === 'none') return
      if (e !== root && s.opacity === '0') return
      const r = e.getBoundingClientRect()
      const c = s.position === 'fixed' ? fixedClip : clip
      const shown = s.visibility !== 'hidden' && r.width > 1 && r.height > 1 && r.right > c.l + 1 && r.left < c.r - 1 && r.bottom > c.t + 1 && r.top < c.b - 1
      if (shown) seen.set(e, { x: r.left, y: r.top, w: r.width, h: r.height })
      if (e.tagName === 'svg' || e.tagName === 'SVG') return
      const cut = /auto|scroll|hidden|clip/.test(s.overflowX + s.overflowY)
      const inner = cut ? { l: Math.max(c.l, r.left), r: Math.min(c.r, r.right), t: Math.max(c.t, r.top), b: Math.min(c.b, r.bottom) } : c
      for (const k of e.children) walk(k, inner, fixedClip)
    }
    const all = { l: 0, t: 0, r: innerWidth, b: innerHeight }
    walk(root, all, all)
    // The chosen tab is a thing of its own: the tabs may stand still while the choice jumps from one to another.
    const on = root.matches('aside.panel') && root.querySelector('[role=tablist] [role=tab][data-state=active]')
    if (on) { const r = on.getBoundingClientRect(); seen.set(CHOSEN, { x: r.left, y: r.top, w: r.width, h: r.height }) }
    return seen
  }
  const find = (sel) => { const all = [...document.querySelectorAll(sel)].filter((e) => !run.old.has(e) && e.checkVisibility()); return all[all.length - 1] }
  const frame = () => {
    if (!run) return
    const now = performance.now() - run.t0
    const root = find(run.sel)
    if (root) {
      const seen = look(root)
      // `around`: what stands beside the window (bars, the rail) must be in its place as soon as the window is.
      for (const sel of run.around) for (const e of document.querySelectorAll(sel)) if (!root.contains(e) && !e.contains(root)) for (const [k, r] of look(e)) seen.set(k, r)
      run.frames++
      if (run.first === null) run.first = now
      const names = new Map()
      for (const [e, r] of seen) { const k = e === CHOSEN ? null : key(e); if (k) names.set(k, names.has(k) ? null : { e, r }) }
      for (const [e, r] of seen) {
        let b = run.base.get(e)
        if (!b) {
          // A replaced node with the same words goes on from where the old one stood.
          const k = e === CHOSEN ? null : key(e), was = k && names.get(k) && run.byKey.get(k)
          b = was && !was.e.isConnected ? { ...was.b, last: was.b.last } : { x: r.x, y: r.y, last: r, name: e === CHOSEN ? 'the chosen tab' : label(e), at: now, max: 0, dx: 0, dy: 0, when: now, moves: 0 }
          run.base.set(e, b)
        }
        const step = Math.max(Math.abs(r.x - b.last.x), Math.abs(r.y - b.last.y))
        if (step > 0.5) { b.moves++; if (step > 1) { run.settled = Math.max(run.settled, now) } }
        const d = Math.max(Math.abs(r.x - b.x), Math.abs(r.y - b.y))
        if (d > b.max) { b.max = d; b.dx = r.x - b.x; b.dy = r.y - b.y; b.when = now }
        b.last = r
      }
      for (const [k, v] of names) if (v) run.byKey.set(k, { e: v.e, b: run.base.get(v.e) })
      if (run.trace) { const row = { t: +now.toFixed(1) }; for (const sel of run.trace) { const e = root.querySelector(sel) ?? (root.matches(sel) ? root : null); if (e) { const r = e.getBoundingClientRect(); row[sel] = [+r.left.toFixed(1), +r.top.toFixed(1), +r.width.toFixed(1), e.scrollLeft || 0, (e.textContent ?? '').trim().slice(0, 14)] } } run.rows.push(row) }
    }
  }
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = frame
  const tick = () => { if (!run) return; port2.postMessage(0); requestAnimationFrame(tick) }
  // Chromium alone reports layout shifts.
  let cls = null
  if (PerformanceObserver.supportedEntryTypes?.includes('layout-shift')) {
    cls = 0
    new PerformanceObserver((list) => { if (run) for (const e of list.getEntries()) if (e.startTime >= run.t0) { const root = find(run.sel); if (e.sources.some((s) => { const n = s.node?.nodeType === 3 ? s.node.parentElement : s.node; return n && root?.contains(n) })) run.cls += e.value } }).observe({ type: 'layout-shift', buffered: false })
  }
  /** `fresh`: what is open already is not looked at. `trace`: selectors whose way is written frame by frame. */
  lab.start = (sel, { fresh = true, trace = null, around = [] } = {}) => {
    run = { sel, around, t0: performance.now(), base: new Map(), byKey: new Map(), first: null, frames: 0, settled: 0, cls: cls === null ? null : 0, trace, rows: [], old: new Set(fresh ? [...document.querySelectorAll(sel)].filter((e) => e.checkVisibility()) : []) }
    requestAnimationFrame(tick)
  }
  lab.stop = () => {
    const r = run; run = null
    if (!r || r.first === null) return null
    const moved = [...new Set(r.base.values())].filter((b) => b.max > 1).sort((a, b) => b.max - a.max)
    const top = [...new Set(r.base.values())].reduce((m, b) => Math.max(m, b.max), 0)
    return { first: Math.round(r.first), frames: r.frames, max: +top.toFixed(1), settled: r.settled ? Math.round(r.settled - r.first) : 0, cls: r.cls === null ? null : +r.cls.toFixed(4), count: moved.length, moved: moved.slice(0, 8).map((b) => ({ name: b.name, dx: +b.dx.toFixed(1), dy: +b.dy.toFixed(1), appeared: Math.round(b.at - r.first), at: Math.round(b.when - r.first) })), rows: r.rows }
  }
}
