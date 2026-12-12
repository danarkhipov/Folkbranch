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
