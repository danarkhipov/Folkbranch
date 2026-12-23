// Where a control's drawing really is, measured on the pixels the browser painted: the "ink" (the pixels that differ from the
// control's own fill) of an icon, a plus, a digit or a letter, against the centre of the control that holds it. A box
// comparison (svg rect against button rect) cannot see a glyph that sits off in its own em box or a path that is not
// symmetric in its viewBox; the painted pixels can. Used by tests/ui/icon-centering.mjs.
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { PNG } = require('playwright-core/lib/utilsBundle')

/** In the page: marks `el` as the one thing to show and returns its box and shape. With `ISO_ON` set on the page, everything else is
 *  hidden (so no tooltip, neighbour or panel stands over it); a card under the pointer stays whole, or its hover-only plus buttons would vanish. */
export const isolate = (el, hideText) => {
  document.querySelectorAll('[data-ink-on]').forEach((e) => e.removeAttribute('data-ink-on'))
  document.querySelectorAll('[data-ink-hide]').forEach((e) => e.removeAttribute('data-ink-hide'))
  el.setAttribute('data-ink-on', '')
  if (hideText) for (const t of el.querySelectorAll('*')) if (!t.closest('svg') && !t.querySelector('svg') && [...t.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) t.setAttribute('data-ink-hide', '')
  const r = el.getBoundingClientRect(), s = getComputedStyle(el)
  return { x: r.x, y: r.y, w: r.width, h: r.height, border: parseFloat(s.borderTopWidth) || 0, radius: parseFloat(s.borderTopLeftRadius) || 0, round: parseFloat(s.borderTopLeftRadius) >= Math.min(r.width, r.height) * 0.45 }
}
/** The page's side: the style that does the hiding, switched on around a round of pictures and off after. */
export const ISO_STYLE = 'html.ink-iso body *{visibility:hidden!important} html.ink-iso.ink-hover body .pcard:hover,html.ink-iso.ink-hover body .pcard:hover *,html.ink-iso body [data-ink-on],html.ink-iso body [data-ink-on] *{visibility:visible!important} html.ink-iso body [data-ink-on] [data-ink-hide]{visibility:hidden!important} *,*::before,*::after{transition:none!important;animation:none!important}'
export const isoOn = (hover) => { document.documentElement.classList.toggle('ink-hover', !!hover); document.documentElement.classList.add('ink-iso') }
export const isoOff = () => { document.documentElement.classList.remove('ink-iso', 'ink-hover'); document.querySelectorAll('[data-ink-on],[data-ink-hide]').forEach((e) => { e.removeAttribute('data-ink-on'); e.removeAttribute('data-ink-hide') }) }

/** The painted picture of a box, as the page's own pixels: a clip on whole CSS pixels around the box. */
export async function pictureOf(page, c, size, pad = 2) {
  const clip = { x: Math.max(0, Math.floor(c.x) - pad), y: Math.max(0, Math.floor(c.y) - pad), width: 0, height: 0 }
  clip.width = Math.min(Math.ceil(c.x + c.w) - Math.floor(c.x) + pad * 2, size.width - clip.x)
  clip.height = Math.min(Math.ceil(c.y + c.h) - Math.floor(c.y) + pad * 2, size.height - clip.y)
  return { clip, png: PNG.sync.read(await page.screenshot({ clip })) }
}

/**
 * The offset of the ink from the container's centre, in CSS px: by the box of the ink (`bboxDx/Dy`) and by its centre of mass
 * (`massDx/Dy`). The fill is the commonest colour inside the container's shape (a circle or a rounded box, without its border).
 */
export function inkOffset(png, c, dpr, clip) {
  const W = png.width, H = png.height, d = png.data
  const cx = (c.x + c.w / 2 - clip.x) * dpr, cy = (c.y + c.h / 2 - clip.y) * dpr, rx = (c.w / 2) * dpr, ry = (c.h / 2) * dpr
  const inset = (c.border + 1.5) * dpr
  const inside = (x, y) => {
    const px = x + 0.5 - cx, py = y + 0.5 - cy
    if (c.round) { const a = rx - inset, b = ry - inset; return (px * px) / (a * a) + (py * py) / (b * b) <= 1 }
    const rad = Math.min(c.radius * dpr, rx, ry), ax = rx - inset, ay = ry - inset
    if (Math.abs(px) > ax || Math.abs(py) > ay) return false
    if (rad > inset) { const qx = Math.abs(px) - (rx - rad), qy = Math.abs(py) - (ry - rad); if (qx > 0 && qy > 0 && qx * qx + qy * qy > (rad - inset) ** 2) return false }
    return true
  }
  const bins = new Map(); let n = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (!inside(x, y)) continue; const o = (y * W + x) * 4, k = ((d[o] >> 2) << 12) | ((d[o + 1] >> 2) << 6) | (d[o + 2] >> 2); bins.set(k, (bins.get(k) || 0) + 1); n++ }
  if (!n) return { bad: 'empty' }
  let best = 0, bk = 0; for (const [k, v] of bins) if (v > best) { best = v; bk = k }
  if (best / n < 0.4) return { bad: 'busy fill' }
  const bg = [((bk >> 12) & 63) << 2, ((bk >> 6) & 63) << 2, (bk & 63) << 2]
  const diff = new Float32Array(W * H); let mx = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (!inside(x, y)) continue; const o = (y * W + x) * 4, v = Math.abs(d[o] - bg[0]) + Math.abs(d[o + 1] - bg[1]) + Math.abs(d[o + 2] - bg[2]); diff[y * W + x] = v; if (v > mx) mx = v }
  if (mx < 60) return { bad: 'no ink' }
  const thr = Math.max(40, mx * 0.3)
  let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1, sw = 0, sx = 0, sy = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = diff[y * W + x]; if (v < thr * 0.6) continue
    if (v >= thr) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
    sw += v; sx += v * (x + 0.5); sy += v * (y + 0.5)
  }
  if (x1 < 0) return { bad: 'no ink' }
  return { bboxDx: ((x0 + x1 + 1) / 2 - cx) / dpr, bboxDy: ((y0 + y1 + 1) / 2 - cy) / dpr, massDx: (sx / sw - cx) / dpr, massDy: (sy / sw - cy) / dpr, inkW: (x1 - x0 + 1) / dpr, inkH: (y1 - y0 + 1) / dpr }
}

/**
 * In the page: every icon, glyph and counter that sits inside a control or a badge, found from its drawing up to the nearest
 * box that has a fill, a border, a shadow or a press (a button, a tab, a round badge). Each container is marked data-ic and
 * described; containers that are cut by their scroll area or by the window are left out (their ink is not whole).
 */
export const discover = () => {
  document.querySelectorAll('[data-ic]').forEach((e) => e.removeAttribute('data-ic'))
  const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return null; const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) return null; for (let p = e.parentElement; p; p = p.parentElement) { const q = getComputedStyle(p); if (q.display === 'none' || q.visibility === 'hidden' || +q.opacity === 0) return null } return r }
  const textOf = (e) => { let t = ''; const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const p = n.parentElement; if (p.closest('svg')) continue; const r = p.getBoundingClientRect(); const s = getComputedStyle(p); if (r.width <= 1 && r.height <= 1) continue; if (s.position === 'absolute' && (r.width <= 1 || s.clip !== 'auto')) continue; t += n.nodeValue } return t.trim() }
  const interactive = (e) => e.matches('button,a[href],[role=button],[role=tab],[role=checkbox],[role=radio],[role=switch],[role=menuitem],[role=option],label,summary,[tabindex]')
  const boxy = (e) => { const s = getComputedStyle(e); const bg = s.backgroundColor; const alpha = bg.startsWith('rgba') ? parseFloat(bg.split(',')[3]) : bg === 'transparent' ? 0 : 1; return alpha > 0.05 || parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none' }
  const found = [], seen = new Set()
  const push = (e, kind, t, r) => { if (!seen.has(e)) { seen.add(e); found.push({ e, kind, t, r }) } }
  const clipped = (e, r) => { for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) { const s = getComputedStyle(p); if (s.overflowX === 'visible' && s.overflowY === 'visible') continue; const c = p.getBoundingClientRect(); if (r.left < c.left - 0.5 || r.right > c.right + 0.5 || r.top < c.top - 0.5 || r.bottom > c.bottom + 0.5) return true } return false }
  const contains = (e) => { const r = vis(e); return r && !clipped(e, r) && r.width >= 10 && r.height >= 10 && r.width <= 360 && r.height <= 360 && r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 ? r : null }
  // 1. Icons: from each svg up to the nearest box, a button or anything with a ground, a border or a shadow.
  for (const sv of document.querySelectorAll('body svg')) {
    if (sv.parentElement.closest('svg') || !vis(sv)) continue
    // A page's picture is the person's own choice, and some (the trees) are uneven by their drawing.
    if (sv.closest('[data-page-icon]')) continue
    const q = sv.getBoundingClientRect(); if (q.width < 6 || q.width > 80) continue
    let e = sv.parentElement, hops = 0
    while (e && e !== document.body && hops < 5 && !(interactive(e) || boxy(e))) { e = e.parentElement; hops++ }
    if (!e || e === document.body || hops >= 5) continue
    const r = contains(e); if (!r) continue
    if (r.width < q.width + 1 && r.height < q.height + 1) continue
    if (e.querySelectorAll('svg').length !== 1) continue
    const t = textOf(e)
    if (!t) push(e, 'icon', t, r)
    else if (e.matches('button,[role=tab],a[href],[role=button]') && t.length <= 40 && r.width <= 140 && r.height <= 90) {
      let above = false; const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT)
      for (let n = w.nextNode(); n; n = w.nextNode()) { if (!n.nodeValue.trim() || n.parentElement.closest('svg')) continue; const g = document.createRange(); g.selectNodeContents(n); if (g.getBoundingClientRect().top >= q.bottom - 2) above = true }
      if (above) push(e, 'icon+label', t, r)
    }
  }
  // 2. Signs and counts: a short text (1 to 3 characters) with no icon, in a circle, a button or a box.
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('svg') || ['SCRIPT', 'STYLE', 'IMG', 'CANVAS', 'VIDEO', 'INPUT', 'TEXTAREA', 'SELECT', 'svg'].includes(e.tagName)) continue
    const r = contains(e); if (!r || r.width > 140 || r.height > 90) continue
    const t = textOf(e); if (!t || t.length > 3 || e.querySelector('svg') || e.children.length > 2) continue
    const s = getComputedStyle(e), round = parseFloat(s.borderTopLeftRadius) >= Math.min(r.width, r.height) * 0.4
    if (!(round || interactive(e) || boxy(e))) continue
    if (/\p{L}/u.test(t) && !(round && t.length <= 2)) continue
    push(e, 'glyph', t, r)
  }
  // The outer box only: the same again inside it (a span in a button) is not needed.
  const keep = found
  return keep.map((f, i) => {
    f.e.setAttribute('data-ic', String(i))
    const s = getComputedStyle(f.e), svg = f.e.querySelector('svg'), cls = (svg?.getAttribute('class') ?? '') + ' ' + (svg?.querySelector('use')?.getAttribute('href') ?? '')
    const lucide = /lucide-([a-z0-9-]+)/.exec(cls)?.[1] ?? ''
    let anc = ''; for (let p = f.e.parentElement, n = 0; p && n < 3; p = p.parentElement, n++) { const c = (typeof p.className === 'string' ? p.className : '').split(/\s+/).filter((x) => x && !/^(flex|grid|relative|absolute|inline|block|items|justify|gap|p[xytblr]?-|m[xytblr]?-|w-|h-|size-|shrink|min-|max-|text-|bg-|border|rounded|overflow|truncate|font|z-)/.test(x))[0]; if (c) { anc = c; break } }
    const label = f.e.getAttribute('aria-label') || f.e.getAttribute('title') || f.e.getAttribute('data-tip') || ''
    const own = (typeof f.e.className === 'string' ? f.e.className : '').split(/\s+/).filter((x) => x && !/^(flex|grid|relative|absolute|inline|items|justify|gap|p[xytblr]?-|m[xytblr]?-|w-|h-|size-|shrink|min-|max-|text-|bg-|border|rounded|overflow|truncate|font|z-|hover:|focus|data-|dark:|sm:|md:|lg:)/.test(x)).slice(0, 2).join('.')
    return { i, kind: f.kind, tag: f.e.tagName.toLowerCase(), role: f.e.getAttribute('role') ?? '', label: label.slice(0, 40), glyph: f.kind === 'glyph' ? f.t : '', lucide, own, anc, radius: parseFloat(s.borderTopLeftRadius) || 0, border: parseFloat(s.borderTopWidth) || 0, round: parseFloat(s.borderTopLeftRadius) >= Math.min(f.r.width, f.r.height) * 0.45 }
  })
}
