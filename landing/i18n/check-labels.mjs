// Buttons and links on the published pages, measured in a browser:
//   no word is broken in the middle, a button's label stays on the lines the design gives it, the external-link icon
//   stays beside its label, and no character that iPadOS may draw as a colour emoji is used as a mark in the page text.
//   node landing/i18n/check-labels.mjs              Chromium
//   BROWSER=webkit node landing/i18n/check-labels.mjs
import { chromium, webkit } from 'playwright-core'
import { createStaticPreviewServer } from '../../tests/static-preview-server.mjs'

export const PAGES = [
  ...['/', '/ru/', '/es/', '/ca/'],
  // Catalan has a home page only.
  ...['', 'ru/', 'es/'].flatMap((base) => [`/${base}install/`, `/${base}changelog/`]),
]
const WIDTHS = [320, 375, 390, 768, 820, 1024, 1180, 1440]
const ZOOMS = [100, 130]
/** Same scaling as the UI review capture: every font size and pixel line height, as Safari's text zoom does. */
function scaleText(k) {
  const els = [document.body, ...document.body.querySelectorAll('*')]
  const sizes = els.map((e) => { const cs = getComputedStyle(e); return [parseFloat(cs.fontSize), cs.lineHeight.endsWith('px') ? parseFloat(cs.lineHeight) : null] })
  els.forEach((e, i) => { e.style.setProperty('font-size', sizes[i][0] * k + 'px', 'important'); if (sizes[i][1]) e.style.setProperty('line-height', sizes[i][1] * k + 'px', 'important') })
}

function measure() {
  const out = []
  const shown = (e) => {
    if (e.checkVisibility && !e.checkVisibility({ visibilityProperty: true, opacityProperty: false })) return false
    const r = e.getBoundingClientRect()
    return r.width > 2 && r.height > 2
  }
  // The width the label would take on one line, and the width its container offers. A label may only wrap when the
  // first is larger: a long question or call to action on a narrow phone.
  const oneLine = (el) => {
    const touched = [el, ...el.querySelectorAll('*')].map((e) => [e, e.getAttribute('style')])
    for (const [e] of touched) e.style?.setProperty('white-space', 'nowrap', 'important')
    el.style.setProperty('width', 'max-content', 'important')
    el.style.setProperty('max-width', 'none', 'important')
    const width = el.getBoundingClientRect().width
    for (const [e, style] of touched) if (style === null) e.removeAttribute('style'); else e.setAttribute('style', style)
    return width
  }
  const room = (el) => {
    let box = el.parentElement
    while (box && getComputedStyle(box).display === 'inline') box = box.parentElement
    const c = getComputedStyle(box), m = getComputedStyle(el)
    return box.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - parseFloat(m.marginLeft) - parseFloat(m.marginRight)
  }
  const name = (e) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : ''}`
  for (const el of document.querySelectorAll('a, button, summary, [role=button], [role=tab]')) {
    if (!shown(el) || el.closest('.skip, [aria-hidden=true], [inert]')) continue
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const blocks = new Map()
    let node
    while ((node = walker.nextNode())) {
      const parent = node.parentElement
      if (!node.nodeValue.trim() || !shown(parent) || parent.closest('svg, style, script')) continue
      let block = parent
      while (block !== el && getComputedStyle(block).display === 'inline') block = block.parentElement
      // Break opportunities the browser may use without breaking a word: spaces, after a hyphen, slash or dash.
      for (const m of node.nodeValue.matchAll(/[^\s\-/—–]+[-/—–]?|[-/—–]/g)) {
        const range = document.createRange()
        range.setStart(node, m.index)
        range.setEnd(node, m.index + m[0].length)
        const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5)
        const lines = new Set(rects.map((r) => Math.round(r.top / 4)))
        if (lines.size > 1 && Math.max(...rects.map((r) => r.top)) - Math.min(...rects.map((r) => r.top)) > rects[0].height / 2) out.push({ kind: 'mid-word', el: name(el), text: m[0] })
        if (!blocks.has(block)) blocks.set(block, [])
        blocks.get(block).push(...rects)
      }
    }
    const label = el.innerText.replace(/\s+/g, ' ').trim().slice(0, 60)
    for (const rects of blocks.values()) {
      const rows = []
      for (const r of rects.sort((a, b) => a.top - b.top)) {
        const mid = r.top + r.height / 2
        const row = rows.find((x) => mid > x.top && mid < x.bottom)
        if (!row) rows.push({ top: r.top, bottom: r.bottom })
      }
      // A link inside running text wraps with its sentence.
      if (rows.length > 1 && getComputedStyle(el).display !== 'inline') {
        const need = oneLine(el), have = room(el)
        if (need <= have - 1) out.push({ kind: 'wrapped', el: name(el), text: label, lines: rows.length })
      }
    }
    // The icon belongs to the last line of the label, and on a label of several lines it follows the last word.
    for (const icon of el.querySelectorAll('.fb-ext')) {
      const i = icon.getBoundingClientRect(), mid = i.top + i.height / 2
      const all = [...blocks.values()].flat()
      const last = all.reduce((a, r) => (r.top > a.top + a.height / 2 ? r : a), all[0] ?? i)
      const line = all.filter((r) => Math.abs(r.top - last.top) < r.height / 2)
      const several = all.some((r) => last.top - r.top > r.height / 2)
      const gap = i.left - Math.max(...line.map((r) => r.right))
      if (i.width < 8 || !line.length || mid < last.top - 2 || mid > last.bottom + 2 || (several && gap > 16)) out.push({ kind: 'icon-apart', el: name(el), text: label })
    }
    // A control pushed wider than its box clips or overlaps its label.
    if (el.clientWidth && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).display !== 'inline') out.push({ kind: 'overflow', el: name(el), text: label })
    const box = el.getBoundingClientRect()
    if (box.right > document.documentElement.clientWidth + 1 && !el.closest('.scroll, .rail, nav, [data-scroll], pre')) out.push({ kind: 'off-screen', el: name(el), text: label })
  }
  return out
}

/** Characters with an emoji form whose default is text: iPadOS may still draw them in colour. U+FE0E asks for text. */
function emojiMarks() {
  const risky = /(?!\p{Emoji_Presentation})(?![0-9#*©®])(?:\p{Extended_Pictographic}|[↔-↙↩↪])(?!︎)/gu
  const found = []
  const add = (text, where) => { for (const m of String(text).matchAll(risky)) found.push(`${m[0]} U+${m[0].codePointAt(0).toString(16).toUpperCase()} in ${where}`) }
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT)
  let n
  while ((n = walker.nextNode())) if (!n.parentElement?.closest('script, style')) add(n.nodeValue, n.parentElement?.tagName)
  for (const e of document.querySelectorAll('[alt], [title], [aria-label], [placeholder], meta[content]'))
    for (const a of ['alt', 'title', 'aria-label', 'placeholder', 'content']) add(e.getAttribute(a) ?? '', a)
  for (const e of document.querySelectorAll('*')) for (const pseudo of ['::before', '::after']) add(getComputedStyle(e, pseudo).content, pseudo)
  return found
}

const engine = process.env.BROWSER === 'webkit' ? webkit : chromium
// SITE points the check at another build of the site, to compare.
const host = createStaticPreviewServer(process.env.SITE ?? 'landing/site')
const origin = await host.listen()
const browser = await engine.launch({ headless: true, args: engine === chromium ? ['--use-mock-keychain', '--password-store=basic'] : [] })
const problems = new Map()
let measured = 0
try {
  for (const path of PAGES) for (const zoom of ZOOMS) {
    const context = await browser.newContext({ viewport: { width: WIDTHS[0], height: 900 }, reducedMotion: 'reduce' })
    const page = await context.newPage()
    await page.route('**/*', (route) => (route.request().url().startsWith(origin) ? route.continue() : route.abort()))
    await page.goto(origin + path, { waitUntil: 'load' })
    for (const width of WIDTHS) {
      // A fresh load per width: scripts lay parts of the home page out from the width they start at.
      await page.setViewportSize({ width, height: 900 })
      await page.reload({ waitUntil: 'load' })
      await page.evaluate(async () => { // Disclosed text holds buttons too; the FAQ answers hold none, and their turned "+" would read as overflow.
        for (const d of document.querySelectorAll('main details.manual, main details.mapDetails')) d.open = true; await document.fonts.ready })
      if (zoom !== 100) await page.evaluate(scaleText, zoom / 100)
      await page.waitForTimeout(120)
      const found = [...(await page.evaluate(measure)), ...(await page.evaluate(emojiMarks)).map((text) => ({ kind: 'emoji', el: '', text }))]
      for (const p of found) {
        const key = `${p.kind} ${path} ${p.el} “${p.text}”${p.lines ? ` (${p.lines} lines)` : ''}`
        if (!problems.has(key)) problems.set(key, [])
        problems.get(key).push(`${width}@${zoom}`)
      }
      measured++
    }
    await context.close()
  }
} finally { await browser.close(); await host.close() }
for (const [key, at] of problems) console.log(`${key} — ${at.join(' ')}`)
const counts = [...problems].reduce((c, [key, at]) => { const k = key.split(' ')[0]; c[k] = (c[k] ?? 0) + at.length; return c }, {})
console.log(`${engine === webkit ? 'WebKit' : 'Chromium'}: ${PAGES.length} pages, ${measured} layouts, ${problems.size} problems ${JSON.stringify(counts)}`)
if (problems.size) process.exitCode = 1
