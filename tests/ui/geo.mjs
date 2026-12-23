// Shared by width-914.mjs and gaps.mjs: the archive's API, and measuring what is on the screen (bounding boxes, not pixels).
import { COOKIE, O } from './lib.mjs'

export const api = async (path, json, method) => {
  const r = await fetch(`${O}/api/v1/${path}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie: COOKIE, origin: O, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${await r.text()}`)
  return r.json()
}

/** The bars and rails of the app: what a card, a legend or a tip must never lie on. */
export const RAILS = ['.main-bar', '.view-bar', '.view-tools', '.map-bar', '.map-gaps']

/** The visible box of the first shown element matching the selector, or null. */
export const box = (page, sel) => page.evaluate((sel) => {
  const el = [...document.querySelectorAll(sel)].find((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05 })
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }
}, sel)

/** Whether two boxes share more than a hair of area. */
export const meet = (a, b) => !!a && !!b && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 2 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 2
export const inside = (a, w, h) => !!a && a.l >= -1 && a.t >= -1 && a.r <= w + 1 && a.b <= h + 1

/** Sideways scroll of the page. */
export const sideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)

/**
 * Names of the selectors, out of `sels`, that are shown and lie (even partly) beyond the window, and the pairs of them
 * that lie over each other except those in `allow` ("a × b").
 */
export async function layout(page, sels, allow = []) {
  const { width, height } = page.viewportSize()
  const boxes = await Promise.all(sels.map((s) => box(page, s)))
  const outside = [], overlaps = []
  sels.forEach((s, i) => { if (boxes[i] && !inside(boxes[i], width, height)) outside.push(`${s} ${Math.round(boxes[i].l)},${Math.round(boxes[i].t)}–${Math.round(boxes[i].r)},${Math.round(boxes[i].b)}`) })
  for (let i = 0; i < sels.length; i++) for (let j = i + 1; j < sels.length; j++) {
    const pair = `${sels[i]} × ${sels[j]}`
    if (meet(boxes[i], boxes[j]) && !allow.includes(pair)) overlaps.push(pair)
  }
  return { outside, overlaps, boxes: Object.fromEntries(sels.map((s, i) => [s, boxes[i]])) }
}

/** Elements of `root` whose content is wider than their box and that hide the rest (a clipped line, not a scroller). */
export const clippedIn = (page, root) => page.evaluate((root) => {
  const r = document.querySelector(root)
  if (!r) return ['missing ' + root]
  const out = []
  for (const el of r.querySelectorAll('*')) {
    const s = getComputedStyle(el)
    if (s.display === 'none' || s.visibility === 'hidden' || !el.getClientRects().length) continue
    if (el.closest('svg, [inert], [aria-hidden=true], .sr-only')) continue
    const hides = s.overflowX === 'hidden' || s.overflowX === 'clip'
    // A line ended by an ellipsis is meant to be cut; a wrapped or scrolling one is not clipped.
    if (hides && s.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${el.scrollWidth}>${el.clientWidth}`)
  }
  return out.slice(0, 8)
}, root)

/** Gives a dozen invented people several markers each and ties between them, so the chart is crowded the way a real one is. */
export async function crowd() {
  const { persons } = await api('graph')
  // Kinds of the catalogue that need no one's leave to be shown: roles and patterns of a household.
  const kinds = ['patriarch', 'matriarch', 'breadwinner', 'family-historian', 'kinkeeper', 'peacemaker', 'caregiver', 'patriarchal-order', 'matriarchal-order', 'early-marriage', 'multiple-marriages', 'divorced', 'many-children']
  const ties = ['close', 'emotional-support']
  const people = persons.slice(0, 14)
  let m = 0
  for (const [i, p] of people.entries()) {
    const have = p.markers ?? []
    const add = Array.from({ length: 3 + (i % 3) }, (_, j) => ({ id: `w914-${i}-${j}`, kind: kinds[(i * 3 + j) % kinds.length], from: j % 2 ? '1950' : undefined }))
    await api(`persons/${p.id}`, { markers: [...have, ...add] }, 'PATCH')
    m += add.length
  }
  let t = 0
  for (let i = 0; i + 1 < people.length; i += 1) {
    try { await api('ties', { aId: people[i].id, bId: people[(i * 5 + 3) % people.length === i ? i + 1 : (i * 5 + 3) % people.length].id, kind: ties[i % ties.length] }); t++ } catch { /* a pair the rules refuse */ }
  }
  return { people, markers: m, ties: t }
}

/**
 * Every control on the screen (in the open modal dialog, when there is one) hit at its own centre, and any two of different
 * parts of the app lying on each other. The chart's cards and map marks are left out: they pan under the panels. So is what
 * a scrolling box has scrolled away.
 */
export const collisions = (page) => page.evaluate(() => {
  const SEL = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=radio], [role=switch], [role=checkbox], summary'
  const modal = [...document.querySelectorAll('[role=dialog][data-state=open]')].filter((d) => !d.closest('[data-radix-popper-content-wrapper]')).pop()
  const PARTS = ['.main-bar', '.view-tools', '.bottom-row', 'aside.panel', '.side-sheet', '.legend-panel', '.map-bar', '[role=dialog]']
  const controls = []
  for (const el of (modal ?? document.body).querySelectorAll(SEL)) {
    if (el.closest('.pcard, [data-tie-line], .map-face, .maplibregl-marker, [inert], nextjs-portal, .skip-link')) continue
    // A closed section's contents still have boxes, but nothing shows them.
    if (el.closest('details:not([open]) > :not(summary)')) continue
    const s = getComputedStyle(el)
    if (s.visibility === 'hidden' || s.pointerEvents === 'none') continue
    let opacity = 1
    for (let n = el; n; n = n.parentElement) opacity *= +getComputedStyle(n).opacity
    const r = el.getBoundingClientRect()
    if (opacity < 0.05 || r.width < 4 || r.height < 4) continue
    let seen = { l: r.left, t: r.top, r: r.right, b: r.bottom }
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const o = getComputedStyle(n)
      if (o.overflowX === 'visible' && o.overflowY === 'visible') continue
      const c = n.getBoundingClientRect()
      seen = { l: Math.max(seen.l, c.left), t: Math.max(seen.t, c.top), r: Math.min(seen.r, c.right), b: Math.min(seen.b, c.bottom) }
      if (o.position === 'fixed') break
    }
    const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2
    const part = PARTS.find((p) => el.closest(p)) ?? 'other'
    const name = String(el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.className).trim().slice(0, 32)
    controls.push({ el, seen, x, y, part, name, away: x < seen.l || x > seen.r || y < seen.t || y > seen.b })
  }
  const bad = []
  for (const c of controls) {
    if (c.away) continue
    const hit = document.elementFromPoint(c.x, c.y)
    if (!hit) bad.push(`outside the window: ${c.part} ${c.name}`)
    else if (!c.el.contains(hit) && hit.closest('label')?.control !== c.el) bad.push(`covered: ${c.part} ${c.name} by ${String(hit.closest('[aria-label]')?.getAttribute('aria-label') ?? hit.className).slice(0, 40)}`)
  }
  for (let i = 0; i < controls.length; i++) for (let j = i + 1; j < controls.length; j++) {
    const a = controls[i], b = controls[j]
    if (a.part === b.part || a.el.contains(b.el) || b.el.contains(a.el)) continue
    if (Math.min(a.seen.r, b.seen.r) - Math.max(a.seen.l, b.seen.l) > 2 && Math.min(a.seen.b, b.seen.b) - Math.max(a.seen.t, b.seen.t) > 2) bad.push(`overlap: ${a.part} ${a.name} × ${b.part} ${b.name}`)
  }
  return bad
})
