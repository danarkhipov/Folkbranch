// The kit gallery (app/dev/kit): every component of components/ui in every variant, size and state. Opened at 914 and at a
// phone width (390, touch), it must have no sideways scroll, no overlapping controls, a name on every control, and, on a
// touch screen, a hit area of at least 44 px. Every control is then focused with the keyboard and must show ONE focus ring:
// an outline xor a ring shadow, not clipped by a parent, with 3:1 contrast, and nothing else changing (no fill, no border, no
// line under the text); text fields keep spell-check off and a caret that can be seen. Screenshots go to ui-shots (kit-*).
import { browser, finish, ok, open, O, SHOTS, sleep } from './lib.mjs'
import path from 'node:path'

/** Controls the touch rule leaves alone, and why. Everything else must be 44 px. */
const TOUCH_EXEMPT = [
  ['[data-touch-exempt]', 'marked in the gallery with a reason'],
  ['.inline-input', 'frameless text of the person card: its row is the target and the row is 44 px'],
  ['[data-kit=date-input]', 'one 44 px box; its year, month and day are typed into one after another'],
  ['[data-look=quiet]', 'the bare select inside a line of text (the row is the finger target)'],
]

const SIZES = [{ width: 914, height: 900 }, { width: 390, height: 844 }]
const br = await browser()
for (const size of SIZES) {
  const L = `${size.width}`
  const phone = size.width <= 640
  const { page, ctx, errors } = await open(br, size)
  page.setDefaultTimeout(20000)
  await page.goto(`${O}/dev/kit`)
  await page.locator('[data-kit-gallery]').waitFor({ timeout: 60000 })
  await page.mouse.move(size.width - 1, 1)
  await sleep(600)

  // The page itself
  const wide = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
  ok(`${L}: no sideways scroll`, wide.sw <= wide.cw, `${wide.sw} > ${wide.cw}`)
  ok(`${L}: coarse pointer is ${phone ? 'on' : 'off'}`, (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) === phone)

  const found = await page.evaluate((exempt) => {
    const sel = 'button, a[href], input:not([type=hidden]), textarea, select, [role=combobox], [role=switch], [role=checkbox], [role=radio], [role=tab], [role=menuitem]'
    const els = [...document.querySelectorAll('[data-kit-gallery] ' + sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 })
    const rect = (e) => { const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height } }
    const nameOf = (e) => {
      const lab = e.getAttribute('aria-label'); if (lab && lab.trim()) return lab.trim()
      const by = e.getAttribute('aria-labelledby'); if (by) { const t = by.split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? '').join(' ').trim(); if (t) return t }
      if (e.labels && e.labels.length) { const t = [...e.labels].map((l) => l.textContent).join(' ').trim(); if (t) return t }
      const wrap = e.closest('label'); if (wrap && wrap.textContent.trim()) return wrap.textContent.trim()
      const t = (e.innerText || e.textContent || '').trim(); if (t) return t
      return (e.getAttribute('title') || '').trim()
    }
    const touchTarget = (e) => { const l = e.closest('label'); return l && l !== e ? l : e }
    const exemptEl = (e) => exempt.some(([s]) => { try { return e.matches(s) || !!e.closest(s) } catch { return false } })
    const out = { count: els.length, tabbable: els.filter((e) => !e.disabled && e.tabIndex >= 0).length, unnamed: [], small: [], overlaps: [], exempt: 0 }
    const tag = (e) => `${e.tagName.toLowerCase()}${e.getAttribute('data-variant') ? '.' + e.getAttribute('data-variant') : ''}[${(nameOf(e) || '?').slice(0, 24)}]`
    for (const e of els) {
      if (!nameOf(e)) out.unnamed.push(tag(e))
      const t = rect(touchTarget(e))
      if (Math.round(t.h) < 44 || (Math.round(t.w) < 44 && !(e.textContent || '').trim())) { if (exemptEl(e)) out.exempt++; else out.small.push(`${tag(e)} ${Math.round(t.w)}x${Math.round(t.h)}`) }
    }
    // The off-screen part of a scrolling option is clipped by the track. Check every visible pixel,
    // including the boundary between the track and its two scroll buttons.
    const rs = els.map((el) => {
      const r = rect(el), track = el.closest('.strip')
      if (!track) return r
      const box = rect(track), left = Math.max(r.x, box.x), right = Math.min(r.x + r.w, box.x + box.w)
      return { ...r, x: left, w: Math.max(0, right - left) }
    })
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
      if (els[i].contains(els[j]) || els[j].contains(els[i])) continue
      const a = rs[i], b = rs[j]
      const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
      if (w > 2 && h > 2) out.overlaps.push(`${tag(els[i])} x ${tag(els[j])} ${Math.round(w)}x${Math.round(h)}`)
    }
    return out
  }, TOUCH_EXEMPT)
  ok(`${L}: ${found.count} controls in the gallery`, found.count > 80, String(found.count))
  ok(`${L}: every control has an accessible name`, found.unnamed.length === 0, found.unnamed.slice(0, 6).join(' | '))
  ok(`${L}: no two controls overlap`, found.overlaps.length === 0, found.overlaps.slice(0, 6).join(' | '))
  if (phone) ok(`${L}: touch targets are 44 px or more (${found.exempt} exempt)`, found.small.length === 0, found.small.slice(0, 8).join(' | '))

  // Focus: Tab through every control; each must show exactly one ring and change nothing else.
  const bad = { ring: [], clip: [], contrast: [], change: [], line: [], spell: [], caret: [] }
  const total = found.count
  await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0) })
  await page.keyboard.press('Tab') // the first control (skip link if any)
  let seen = 0
  const checked = new Set()
  for (let i = 0; i < total + 12 && seen < total + 6; i++, seen++) {
    await sleep(230) // the ring fades in; read it when it has arrived
    const r = await page.evaluate(() => {
      const e = document.activeElement
      if (!e || e === document.body || !e.closest('[data-kit-gallery]')) return null
      const key = e.getAttribute('aria-label') || e.textContent?.trim().slice(0, 30) || e.tagName
      const idx = [...document.querySelectorAll('[data-kit-gallery] *')].indexOf(e)
      const css = (el) => { const s = getComputedStyle(el); return { ow: parseFloat(s.outlineWidth), os: s.outlineStyle, oc: s.outlineColor, oo: parseFloat(s.outlineOffset) || 0, bs: s.boxShadow, bg: s.backgroundColor, bc: [s.borderTopColor, s.borderRightColor, s.borderBottomColor, s.borderLeftColor].join('|'), bw: [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth].join('|'), td: s.textDecorationLine, caret: s.caretColor, color: s.color, op: s.opacity } }
      const focused = css(e)
      const field = e.matches('input, textarea, [role=combobox]') && !e.matches('[type=checkbox],[type=radio]')
      const textField = e.matches('input, textarea')
      const rect = e.getBoundingClientRect()
      const px = (c) => { const k = document.createElement('canvas'); k.width = k.height = 1; const g = k.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, 1, 1); g.fillStyle = '#fff'; g.fillRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]]; }
      const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
      const ratio = (a, b) => { const A = lum(a), B = lum(b); return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05) }
      const bgOf = (el) => { let n = el; while (n && n !== document.documentElement) { const c = getComputedStyle(n).backgroundColor; if (c && !/rgba\(.*, 0\)|transparent/.test(c)) return c; n = n.parentElement } return 'rgb(255,255,255)' }
      const around = bgOf(e.parentElement || e)
      const ownBg = bgOf(e)
      // Clipping: the outer edge of the ring must lie inside every ancestor that clips.
      const grow = focused.ow > 0 && focused.os !== 'none' ? focused.ow + Math.max(focused.oo, 0) : 0
      const ringBox = { l: rect.left - grow, t: rect.top - grow, r: rect.right + grow, b: rect.bottom + grow }
      const clippedBy = []
      for (let n = e.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
        const s = getComputedStyle(n)
        if (/(hidden|auto|scroll|clip)/.test(s.overflowX + s.overflowY)) {
          const b = n.getBoundingClientRect()
          if (ringBox.l < b.left - 0.5 || ringBox.r > b.right + 0.5 || ringBox.t < b.top - 0.5 || ringBox.b > b.bottom + 0.5) clippedBy.push(n.tagName.toLowerCase() + '.' + String(n.className).split(' ')[0])
        }
      }
      const focusVisible = e.matches(':focus-visible')
      e.blur()
      const rest = css(e)
      e.focus()
      return { key, idx, focusVisible, focused, rest, field, textField, around, ownBg, clippedBy, tag: e.tagName.toLowerCase(), spell: textField ? (e.hasAttribute('data-prose') ? false : e.spellcheck) : null, rows: e.rows ?? null, ringColor: px(focused.oc), aroundPx: px(around), ownPx: px(ownBg), caretPx: px(focused.caret === 'auto' ? focused.color : focused.caret), ratioRing: ratio(px(focused.oc), px(around)), ratioCaret: ratio(px(focused.caret === 'auto' ? focused.color : focused.caret), px(ownBg)), bottomOnly: /^0px\|0px\|[1-9]/.test(focused.bw) }
    })
    if (r && !checked.has(r.idx)) {
      checked.add(r.idx)
      const f = r.focused, z = r.rest
      const hasOutline = f.ow > 0 && f.os !== 'none'
      // A ring made by a shadow: the shadow differs from the resting one and is a spread-only shadow.
      const shadowRing = f.bs !== z.bs && f.bs !== 'none'
      const label = `${r.tag}[${r.key}]`
      if (!r.focusVisible) bad.ring.push(`${label} is not :focus-visible after Tab`)
      else if (hasOutline === shadowRing) bad.ring.push(`${label}: outline ${hasOutline ? f.ow + 'px' : 'none'}, shadow ring ${shadowRing}`)
      if (r.clippedBy.length) bad.clip.push(`${label} clipped by ${r.clippedBy.join(',')}`)
      if (hasOutline && r.ratioRing < 3) bad.contrast.push(`${label}: ring ${r.ratioRing.toFixed(2)}:1`)
      if (f.bg !== z.bg || f.bc !== z.bc || f.bw !== z.bw) bad.change.push(`${label}: fill or border changed on focus (${z.bg} -> ${f.bg})`)
      if (r.field && (f.td !== 'none' || r.bottomOnly)) bad.line.push(`${label}: ${f.td !== 'none' ? 'text-decoration ' + f.td : 'bottom border only'}`)
      if (r.textField && r.spell !== false) bad.spell.push(`${label}: spellcheck on`)
      if (r.textField && r.ratioCaret < 3) bad.caret.push(`${label}: caret ${r.ratioCaret.toFixed(2)}:1`)
    }
    await page.keyboard.press('Tab')
    const still = await page.evaluate(() => !!document.activeElement?.closest?.('[data-kit-gallery]'))
    if (!still) break
  }
  ok(`${L}: tabbed through ${checked.size} controls`, checked.size >= found.tabbable * 0.95, `${checked.size} of ${found.tabbable}`)
  ok(`${L}: focus: exactly one ring, never an outline plus a shadow`, bad.ring.length === 0, bad.ring.slice(0, 6).join(' | '))
  ok(`${L}: focus: the ring is not clipped by a parent`, bad.clip.length === 0, bad.clip.slice(0, 6).join(' | '))
  ok(`${L}: focus: the ring has 3:1 contrast`, bad.contrast.length === 0, bad.contrast.slice(0, 6).join(' | '))
  ok(`${L}: focus: no fill or border change`, bad.change.length === 0, bad.change.slice(0, 6).join(' | '))
  ok(`${L}: focus: no underline or bottom-only border in a field`, bad.line.length === 0, bad.line.slice(0, 6).join(' | '))
  ok(`${L}: text fields have spell-check off (prose is the one that may check)`, bad.spell.length === 0, bad.spell.slice(0, 6).join(' | '))
  ok(`${L}: the caret can be seen`, bad.caret.length === 0, bad.caret.slice(0, 6).join(' | '))

  // The forced-focus samples draw the same single ring.
  const forced = await page.evaluate(() => [...document.querySelectorAll('[data-force-focus]')].map((e) => { const s = getComputedStyle(e); return { name: e.getAttribute('aria-label') || e.textContent.trim().slice(0, 20), ow: parseFloat(s.outlineWidth), os: s.outlineStyle, bs: s.boxShadow } }))
  ok(`${L}: ${forced.length} forced-focus samples each draw one outline`, forced.length >= 15 && forced.every((f) => f.ow > 0 && f.os !== 'none'), forced.filter((f) => !(f.ow > 0 && f.os !== 'none')).map((f) => f.name).join(','))

  // Actions (components/ui/actions.ts): the same action draws the same icon everywhere, every action control has a name.
  const acts = await page.evaluate(() => {
    const iconOf = (e) => [...(e.querySelector('svg')?.classList ?? [])].find((c) => c.startsWith('lucide-')) ?? 'none'
    const by = {}
    for (const e of document.querySelectorAll('[data-kit-gallery] [data-action], [data-kit-gallery] [data-action-icon]')) {
      const a = e.getAttribute('data-action') ?? e.getAttribute('data-action-icon')
      const icon = e.tagName.toLowerCase() === 'svg' ? [...e.classList].find((c) => c.startsWith('lucide-')) : iconOf(e)
      if (e.tagName.toLowerCase() !== 'svg' && e.querySelector('svg') == null) continue // a word-only action (Save, Cancel)
      ;(by[a] ??= new Set()).add(icon)
    }
    const unnamed = [...document.querySelectorAll('[data-kit-gallery] button[data-action]')].filter((b) => !(b.getAttribute('aria-label') || b.textContent).trim()).length
    return { by: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, [...v]])), unnamed, registry: document.querySelectorAll('[data-gallery-action]').length }
  })
  ok(`${L}: ${acts.registry} actions of the registry shown`, acts.registry >= 40, String(acts.registry))
  ok(`${L}: every action button has an accessible name`, acts.unnamed === 0, String(acts.unnamed))
  const mixed = Object.entries(acts.by).filter(([, v]) => v.length > 1)
  ok(`${L}: the same action draws the same icon everywhere (${Object.keys(acts.by).length} actions)`, mixed.length === 0, mixed.map(([k, v]) => `${k}: ${v.join(',')}`).join(' | '))

  // Close: one component; 44 px under a finger; Enter on the X and Escape in the panel both close it.
  const closes = await page.evaluate(() => [...document.querySelectorAll('[data-kit-gallery] [data-kit=close-button][data-dlg-control]')].map((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), icon: [...(e.querySelector('svg')?.classList ?? [])].find((c) => c.startsWith('lucide-')) } }))
  ok(`${L}: ${closes.length} corner close buttons, all X`, closes.length >= 5 && closes.every((c) => c.icon === 'lucide-x'), JSON.stringify(closes.slice(0, 3)))
  ok(`${L}: close buttons are ${phone ? 44 : 32} px`, closes.every((c) => c.w === (phone ? 44 : 32) && c.h === (phone ? 44 : 32)), JSON.stringify(closes.slice(0, 3)))
  await page.locator('[data-gallery-panel] [data-kit=close-button]').focus()
  await page.keyboard.press('Enter')
  ok(`${L}: Enter on the panel's X closes it`, await page.locator('[data-gallery-panel]').count() === 0)
  await page.locator('[data-gallery-reopen]').click()
  await page.locator('[data-gallery-panel] [data-kit=panel-body]').click()
  await page.locator('[data-gallery-panel] [data-action=undo]').focus()
  await page.keyboard.press('Escape')
  ok(`${L}: Escape inside the panel closes it`, await page.locator('[data-gallery-panel]').count() === 0)
  await page.locator('[data-gallery-reopen]').click()

  // Menu: opens from its trigger, items lead with the action's icon, Escape closes it and gives focus back.
  const trigger = page.locator('[data-gallery-menu]')
  if (phone) await trigger.tap()
  else await trigger.click()
  const menu = page.locator('[data-kit=menu]')
  await menu.waitFor()
  await sleep(400) // the menu zooms in from 95 %: measure it when it has arrived
  const items = await menu.locator('[data-kit=menu-item]').evaluateAll((els) => els.map((e) => ({ name: e.textContent.trim(), icon: [...(e.querySelector('svg')?.classList ?? [])].find((c) => c.startsWith('lucide-')), action: e.getAttribute('data-action'), h: Math.round(e.getBoundingClientRect().height) })))
  ok(`${L}: the menu has ${items.length} named items with their action's icon`, items.length === 4 && items.every((i) => i.name && i.icon), JSON.stringify(items))
  ok(`${L}: menu items are ${phone ? 44 : 36} px tall`, items.every((i) => i.h >= (phone ? 44 : 36)), items.map((i) => i.h).join(','))
  await page.keyboard.press('Escape')
  // The focus goes back a moment after the menu is gone.
  await page.waitForFunction(() => document.activeElement?.hasAttribute('data-gallery-menu'), null, { timeout: 2000 }).catch(() => {})
  ok(`${L}: Escape closes the menu and focus goes back to its button`, (await menu.count()) === 0 && await page.evaluate(() => document.activeElement?.hasAttribute('data-gallery-menu')))

  // ConfirmDialog: an alertdialog; Escape answers no.
  await page.locator('[data-gallery-confirm]').click()
  await page.getByRole('alertdialog').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('alertdialog').waitFor({ state: 'detached' })
  ok(`${L}: Escape on the confirmation answers no`, (await page.locator('[data-gallery-answer]').textContent()) === 'no')

  // Screenshots: one per block (readable at any width), and the whole page when it is not too tall.
  await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0) })
  await page.mouse.move(size.width - 1, 1)
  const blocks = await page.locator('[data-gallery-block]').all()
  let n = 0
  for (const b of blocks) { n++; await b.screenshot({ path: path.join(SHOTS, `kit-${String(n).padStart(2, '0')}-${L}.png`) }) }
  await page.screenshot({ path: path.join(SHOTS, `kit-gallery-${L}.png`), fullPage: !phone })
  ok(`${L}: no script errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await br.close()
finish()
