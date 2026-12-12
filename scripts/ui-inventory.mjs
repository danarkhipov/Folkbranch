#!/usr/bin/env node
// Inventory of the app's UI elements, for the UI kit refactor (docs/UI-KIT.md).
//   node scripts/ui-inventory.mjs             print the tables and write docs/ui-inventory.json
//   node scripts/ui-inventory.mjs --no-write  print only
//   node scripts/ui-inventory.mjs --json      print the JSON instead of the tables
//
// Reads components/**/*.tsx, lib/**/*.tsx and app/**/*.tsx with the TypeScript compiler API (no new dependencies) and
// reports, per UI "job" (button, pill, chip, row, menu item, ...), how many DIFFERENT implementations exist: distinct
// visual class signatures, radii, heights, text sizes. It also lists the use of every components/ui component, raw HTML
// controls, ARIA widget roles, hand-built popovers/menus (no Radix), icon sizes and stroke widths, and the CSS class
// families of app/globals.css with how much of each is used.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ts = createRequire(import.meta.url)('typescript')
const args = process.argv.slice(2)

const walk = (dir, out = []) => {
  let names = []
  try { names = readdirSync(path.join(root, dir)) } catch { return out }
  for (const n of names) {
    const rel = path.join(dir, n)
    const st = statSync(path.join(root, rel))
    if (st.isDirectory()) { if (n !== 'node_modules') walk(rel, out) } else if (/\.(tsx|ts)$/.test(n) && !/\.d\.ts$/.test(n)) out.push(rel)
  }
  return out
}
// The kit gallery (components/dev, app/dev) is a test page, not product UI.
const all = [...walk('components'), ...walk('lib'), ...walk('app')].filter((f) => !/^(components|app)\/dev\//.test(f))
const tsxFiles = all.filter((f) => f.endsWith('.tsx'))
const KIT = new Set(readdirSync(path.join(root, 'components/ui')).filter((f) => f.endsWith('.tsx')).map((f) => `components/ui/${f}`))
const inKit = (f) => f.startsWith('components/ui/')

// ---- CSS: globals.css classes ----
const css = readFileSync(path.join(root, 'app/globals.css'), 'utf8')
const cssLines = css.split('\n')
const cssClasses = new Map() // name -> { rules, firstLine }
cssLines.forEach((line, i) => {
  if (/^\s*(\/\*|\*|@keyframes|\d+%|from|to)/.test(line)) return
  const sel = line.split('{')[0]
  if (!line.includes('{') && !/,\s*$/.test(line)) return
  for (const m of sel.matchAll(/\.([a-zA-Z][\w-]*)/g)) {
    const c = cssClasses.get(m[1]) ?? { rules: 0, firstLine: i + 1 }
    c.rules++
    cssClasses.set(m[1], c)
  }
})

// ---- helpers ----
const LAYOUT_ONLY = /^(?:[a-z-]+:)*(?:flex|inline-flex|grid|block|inline|hidden|relative|absolute|fixed|sticky|w-|min-w|max-w|size-?\d|grow|shrink|flex-|items-|justify-|self-|gap-|space-|m[trblxy]?-|-m|truncate|whitespace|break-|overflow|z-|inset|top-|left-|right-|bottom-|order-|col-|row-|place-|cursor|select-|pointer-events|transition|duration|ease|animate|line-clamp|min-h-0|h-full|w-full|content-|leading|sr-only|text-left|text-right|text-center|text-balance|tabular|\[&|translate|-translate|rotate|scale|origin|touch-|will-change|isolate|align|list-|tracking|italic|not-italic|underline-offset|decoration)/
const isVisual = (t) => !LAYOUT_ONLY.test(t)

function strings(node, out = []) {
  if (!node) return out
  if (ts.isStringLiteralLike(node)) out.push(node.text)
  else if (ts.isTemplateExpression(node)) { out.push(node.head.text); node.templateSpans.forEach((s) => { strings(s.expression, out); out.push(s.literal.text) }) }
  else if (ts.isCallExpression(node)) node.arguments.forEach((a) => strings(a, out))
  else if (ts.isConditionalExpression(node)) { strings(node.whenTrue, out); strings(node.whenFalse, out) }
  else if (ts.isBinaryExpression(node)) { strings(node.left, out); strings(node.right, out) }
  else if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) strings(node.expression, out)
  else if (ts.isArrayLiteralExpression(node)) node.elements.forEach((a) => strings(a, out))
  else if (ts.isObjectLiteralExpression(node)) node.properties.forEach((p) => { if (ts.isPropertyAssignment(p)) { if (ts.isStringLiteralLike(p.name)) out.push(p.name.text); strings(p.initializer, out) } })
  return out
}
const attrOf = (el, name) => el.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === name)
const attrStrings = (a) => !a || !a.initializer ? [] : ts.isStringLiteral(a.initializer) ? [a.initializer.text] : ts.isJsxExpression(a.initializer) ? strings(a.initializer.expression) : []
const attrNumber = (a) => {
  if (!a?.initializer || !ts.isJsxExpression(a.initializer)) return null
  const e = a.initializer.expression
  if (e && ts.isNumericLiteral(e)) return Number(e.text)
  return e ? `{${e.getText().slice(0, 18)}}` : null
}

// ---- "job" classification of an element by tag, role and classes ----
// First match wins. Each job is something the kit should have exactly one of.
const JOBS = [
  ['dialog-control', (c) => /\bdlg-ctl\b/.test(c) || /dialogControlClass/.test(c)],
  ['bar-btn', (c) => /(^|\s)bar-btn(\s|$)/.test(c)],
  ['pick (touch-target class on a text/link button)', (c, t, r) => /(^|\s)pick(\s|$)/.test(c) && t !== 'select'],
  ['menu item', (c, t, r) => r === 'menuitem' || /(^|\s)menu-item(\s|$)/.test(c)],
  ['tab', (c, t, r) => r === 'tab' || /(^|\s)(panel-tab|chronicle-tab|tab)(\s|$)/.test(c)],
  ['switch / checkbox / radio', (c, t, r, type) => ['switch', 'checkbox', 'radio'].includes(r) || ['checkbox', 'radio'].includes(type)],
  ['select / dropdown', (c, t, r) => t === 'select' || r === 'combobox' || r === 'listbox'],
  ['textarea / inline text', (c, t) => t === 'textarea' || /inline-input|grow-text/.test(c)],
  ['text input', (c, t) => t === 'input'],
  ['chip / badge / tag', (c) => /(^|\s)(mark-chip|tag-chip|mention-chip|map-chip\w*|map-era-chip|chip|badge|tag|pcard-chip)(\s|$)/.test(c) || /\brounded-full\b.*\b(px-[12](\.5)?|py-0(\.5)?)\b.*\btext-xs\b/.test(c)],
  ['selectable option (segmented / choice card / chip with an on state)', (c, t, r, type, cond) => cond && t === 'button' && /\b(bg-ink|border-ink|bg-background|bg-accent|ring-ink|bg-white)\b/.test(c)],
  ['pill button', (c, t) => t === 'button' && /\brounded-full\b/.test(c) && /\b(px-|border|bg-)/.test(c)],
  ['card row (crow)', (c) => /(^|\s)crow(-\w+)?(\s|$)/.test(c)],
  ['toast', (c) => /(^|\s)toast(-\w+)?(\s|$)/.test(c)],
  ['floating surface (.float / popover / menu panel)', (c) => /(^|\s)float(\s|$)/.test(c) || /\bshadow-(md|lg|xl)\b.*\brounded|\brounded.*\bshadow-(md|lg|xl)\b/.test(c)],
  ['tooltip / hint', (c) => /(^|\s)(hint|hint-more)(\s|$)|\bbg-foreground\b.*\btext-background\b/.test(c)],
  ['card / bordered box', (c) => /\bborder\b/.test(c) && /\brounded(-(md|lg|xl|2xl))?\b/.test(c) && /\b(bg-(white|card|background|muted|paper|\[#)|p-\d)/.test(c)],
  ['section header', (c, t) => /^h[1-4]$/.test(t)],
  ['plain button', (c, t) => t === 'button'],
]
const classify = (cls, tag, role, type, cond) => {
  for (const [job, test] of JOBS) if (test(cls, tag, role, type, cond)) return job
  return null
}
const radiusOf = (cls) => cls.match(/(?:^|\s)rounded(?:-[a-z0-9.\[\]#/-]+)?(?=\s|$)/g)?.map((s) => s.trim()).filter((s) => !/^rounded-(t|b|l|r|s|e|tl|tr|bl|br)/.test(s)) ?? []
const heightOf = (cls) => cls.match(/(?:^|\s)(?:min-)?h-\d+(?:\.\d)?(?=\s|$)|(?:^|\s)size-\d+(?:\.\d)?(?=\s|$)|(?:^|\s)min-h-\d+(?=\s|$)/g)?.map((s) => s.trim()) ?? []
const textSizeOf = (cls) => cls.match(/(?:^|\s)text-(?:xs|sm|base|lg|xl|2xl|\[\d+px\])(?=\s|$)/g)?.map((s) => s.trim()) ?? []

// ---- scan ----
const perFile = {}
const jobs = {} // job -> { count, sigs: Map, radii: Map, heights: Map, texts: Map, files: Set, examples: [] }
const kitUse = {} // component -> { files: Map(file->count) }
const raw = { button: [], select: [], input: [], textarea: [], details: [], summary: [], dialog: [], form: [], label: [] }
const roles = {}
const iconSizes = new Map(), iconStrokes = new Map(), iconUses = { total: 0, files: new Set() }
const handBuilt = []
const flavours = {} // raw <button> flavours: what the button is for, by its classes
const FLAVOURS = [
  ['kit Button look via buttonVariants()', (c, t) => /buttonVariants/.test(t)],
  ['assistant entry (gradient)', (c) => /assistant-entry/.test(c)],
  ['bar-btn (36px toolbar/dialog button, .on = filled)', (c) => /(^|\s)bar-btn(\s|$)/.test(c)],
  ['add-btn (dashed pill: add something)', (c) => /(^|\s)add-btn(\s|$)/.test(c)],
  ['menu-item (context menu row)', (c) => /(^|\s)menu-item(\s|$)/.test(c)],
  ['chronicle-* private buttons', (c) => /chronicle-(icon|tool|near|more|line|tab|story|mention)/.test(c)],
  ['map-/geno-/tie-/tool- private buttons', (c) => /(^|\s)(map-\w+|geno-\w+|tie-\w+|tool|linkbar-\w+|folded|show-bars)(\s|$)/.test(c)],
  ['text link button (underline)', (c) => /\bunderline\b/.test(c)],
  ['pill / chip button (rounded-full)', (c) => /\brounded-full\b/.test(c) && !/\boverflow-hidden\b/.test(c)],
  ['choice card (border + p-2.5, selected = border-ink)', (c) => /\bborder\b/.test(c) && /\bborder-ink\b/.test(c)],
  ['field-look trigger (border-input bg-white, select-like)', (c) => /border-input/.test(c) && /bg-white/.test(c)],
  ['icon-only (grid size-N place-items-center)', (c) => /\b(grid|inline-grid)\b/.test(c) && /\bsize-\d/.test(c)],
  ['list row / menu row (hover:bg-muted, left aligned)', (c) => /hover:bg-muted/.test(c) && /text-(left|start)|items-center/.test(c)],
  ['bare text button (hover colour only)', (c) => /^[\w\s:\-\[\]\/()@.%!]*hover:text-/.test(c)],
  ['no classes at all', (c) => c === ''],
]
const rawCss = [] // inline style colors / radii counters
const fileInfo = {}

function bump(map, key, n = 1) { map.set(key, (map.get(key) ?? 0) + n) }

for (const rel of tsxFiles) {
  const text = readFileSync(path.join(root, rel), 'utf8')
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1
  const imports = {} // local name -> module
  const lucide = new Set()
  let usesRadix = false, usesKitOverlay = false
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st)) continue
    const mod = st.moduleSpecifier.text
    const nb = st.importClause?.namedBindings
    const names = nb && ts.isNamedImports(nb) ? nb.elements.map((e) => ({ local: e.name.text, orig: (e.propertyName ?? e.name).text })) : []
    if (st.importClause?.name) names.push({ local: st.importClause.name.text, orig: 'default' })
    if (nb && ts.isNamespaceImport(nb)) names.push({ local: nb.name.text, orig: '*' })
    if (mod === 'lucide-react' || mod === '@/components/lucide-icon') names.forEach((n) => lucide.add(n.local))
    if (/^(radix-ui|@radix-ui\/)/.test(mod)) usesRadix = true
    if (/components\/ui\/(dialog|popover|select|tooltip|command)$/.test(mod)) usesKitOverlay = true
    if (/^@\/components\/ui\//.test(mod) || (inKit(rel) && /^\.\/[\w-]+$/.test(mod))) {
      for (const n of names) imports[n.local] = { mod: mod.replace(/^.*ui\//, '').replace(/^\.\//, ''), orig: n.orig }
    }
  }
  const info = fileInfo[rel] = { lines: text.split('\n').length, kit: {}, raw: {}, roles: {}, jobs: {}, icons: 0, portal: false, outsideClick: false, ariaExpanded: 0, fixedPos: 0, radix: usesRadix || usesKitOverlay }
  info.portal = /createPortal/.test(text)
  info.outsideClick = /addEventListener\(\s*['"](pointerdown|mousedown|click|touchstart)['"]/.test(text) && /contains\(/.test(text)
  info.ariaExpanded = (text.match(/aria-expanded/g) ?? []).length
  info.fixedPos = (text.match(/['"\s`](fixed|absolute)\s/g) ?? []).length

  const visit = (node) => {
    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      const tag = node.tagName.getText()
      const line = lineOf(node)
      const cls = attrStrings(attrOf(node, 'className')).join(' ').replace(/\s+/g, ' ').trim()
      const roleA = attrStrings(attrOf(node, 'role'))[0]
      const typeA = attrStrings(attrOf(node, 'type'))[0]
      const here = `${rel}:${line}`
      // components/ui usage
      if (imports[tag]) {
        const key = imports[tag].mod + ':' + imports[tag].orig
        const k = (kitUse[key] ??= { total: 0, files: new Map(), props: {} })
        k.total++; bump(k.files, rel)
        info.kit[tag] = (info.kit[tag] ?? 0) + 1
        for (const p of node.attributes.properties) if (ts.isJsxAttribute(p) && ['variant', 'size', 'look', 'tone', 'kind'].includes(p.name.getText())) {
          const v = attrStrings(p)[0]; if (v) { const pk = `${p.name.getText()}=${v}`; k.props[pk] = (k.props[pk] ?? 0) + 1 }
        }
      }
      // Radix primitives used directly (namespace-style: Primitive.Root, TabsPrimitive.X) are not counted as raw controls.
      // icons
      if (lucide.has(tag) || /Icon$/.test(tag) && lucide.has(tag)) {
        iconUses.total++; iconUses.files.add(rel); info.icons++
        const size = attrNumber(attrOf(node, 'size'))
        const sw = attrNumber(attrOf(node, 'strokeWidth'))
        const sc = cls.match(/\b(?:size|h)-(\d+(?:\.\d)?)\b/)
        bump(iconSizes, size != null ? String(size) : sc ? `class:${Number(sc[1]) * 4}` : 'default')
        bump(iconStrokes, sw != null ? String(sw) : 'default')
      }
      // raw HTML controls
      if (tag === 'button' && !inKit(rel)) {
        const src = attrOf(node, 'className')?.initializer?.getText() ?? ''
        const fl = FLAVOURS.find(([, test]) => test(cls, src))?.[0] ?? 'other'
        const f = (flavours[fl] ??= { count: 0, files: new Set(), at: [] }); f.count++; f.files.add(rel); if (f.at.length < 5) f.at.push(here)
      }
      if (/^[a-z]/.test(tag)) {
        if (raw[tag]) { raw[tag].push(here); info.raw[tag] = (info.raw[tag] ?? 0) + 1 }
        if (tag === 'input' && typeA) { const k = `input[type=${typeA}]`; (raw[k] ??= []).push(here) }
        const dr = attrOf(node, 'data-radix-collection-item'); void dr
      }
      if (roleA) { (roles[roleA] ??= []).push(here); info.roles[roleA] = (info.roles[roleA] ?? 0) + 1 }
      // jobs
      const isRawTag = /^[a-z]/.test(tag)
      const hasCls = cls.length > 0
      if ((isRawTag || tag === 'DialogControl' || /^(Primitive|[A-Z]\w*Primitive)\./.test(tag) || /^[A-Z]/.test(tag) && hasCls) && (hasCls || ['button', 'select', 'input', 'textarea'].includes(tag))) {
        const cond = /[?]|&&|\$\{/.test(attrOf(node, 'className')?.getText() ?? '')
        const job = classify(cls, tag, roleA, typeA, cond)
        if (job && !(inKit(rel) && false)) {
          const j = (jobs[job] ??= { count: 0, sigs: new Map(), radii: new Map(), heights: new Map(), texts: new Map(), files: new Set(), examples: [], rawTags: new Map() })
          j.count++; j.files.add(rel); info.jobs[job] = (info.jobs[job] ?? 0) + 1
          const sig = cls.split(' ').filter((t) => t && isVisual(t)).sort().join(' ')
          bump(j.sigs, sig || '(none)')
          radiusOf(cls).forEach((r) => bump(j.radii, r)); if (!radiusOf(cls).length) bump(j.radii, '(inherits)')
          heightOf(cls).forEach((h) => bump(j.heights, h)); textSizeOf(cls).forEach((s) => bump(j.texts, s))
          bump(j.rawTags, tag)
          if (j.examples.length < 400) j.examples.push({ at: here, tag, sig })
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  if (!inKit(rel) && !info.radix && (info.portal || info.outsideClick || (info.ariaExpanded && info.fixedPos))) {
    handBuilt.push({ file: rel, portal: info.portal, outsideClick: info.outsideClick, ariaExpanded: info.ariaExpanded, positioned: info.fixedPos })
  }
}

// ---- global token usage: every class string in every file ----
const tokenUse = { rounded: new Map(), shadow: new Map(), fontSize: new Map(), z: new Map(), height: new Map(), textColor: new Map(), bgColor: new Map(), hexColors: new Map() }
for (const rel of tsxFiles) {
  const sf = ts.createSourceFile(rel, readFileSync(path.join(root, rel), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const walkTok = (n) => {
    if (ts.isJsxAttribute(n) && n.name.getText() === 'className') for (const str of attrStrings(n)) for (const t of str.split(/\s+/)) {
      const b = t.replace(/^(?:[a-z0-9-]+:|\[&[^\]]*\]:)+/, '')
      if (/^rounded(-[a-z0-9.\[\]]+)?$/.test(b)) bump(tokenUse.rounded, b)
      else if (/^shadow(-[a-z0-9.\[\]_,()#/ -]+)?$/.test(b)) bump(tokenUse.shadow, b)
      else if (/^text-(xs|sm|base|lg|xl|2xl|3xl|\[\d+px\])$/.test(b)) bump(tokenUse.fontSize, b)
      else if (/^z-/.test(b)) bump(tokenUse.z, b)
      else if (/^(min-)?h-(\d+(\.\d)?|\[\d+px\])$/.test(b)) bump(tokenUse.height, b)
      else if (/^text-(ink|ink-soft|ink-faint|muted-foreground|destructive|foreground|primary|accent|white|red-\d+|green-\d+|amber-\d+|\[#[0-9a-f]+\])$/.test(b)) bump(tokenUse.textColor, b)
      else if (/^bg-\[#/.test(b)) bump(tokenUse.bgColor, b)
    }
    ts.forEachChild(n, walkTok)
  }
  walkTok(sf)
  for (const m of readFileSync(path.join(root, rel), 'utf8').matchAll(/#[0-9a-fA-F]{6}\b/g)) bump(tokenUse.hexColors, m[0].toLowerCase())
}
const tokenSummary = Object.fromEntries(Object.entries(tokenUse).map(([k, m]) => [k, { distinct: m.size, top: Object.fromEntries(top(m, 14)) }]))

// ---- which css families are used in tsx ----
const allText = all.map((f) => readFileSync(path.join(root, f), 'utf8')).join('\n')
const esc = (c) => c.replace(/[-]/g, '\\-')
// Built at run time (`tag-${n}`, `panel-edge-${edge}`, `map-band-${...}`)? Then it is used, only not by its literal name.
const dynamic = (c) => { const parts = c.split('-'); for (let i = parts.length - 1; i >= 1; i--) if (allText.includes(parts.slice(0, i).join('-') + '-${')) return true; return false }
const used = (c) => new RegExp(`(?<![\\w-])${esc(c)}(?![\\w-])`).test(allText) || dynamic(c)
const families = {}
for (const [name, v] of cssClasses) {
  const fam = name.split('-')[0]
  const f = (families[fam] ??= { classes: [], rules: 0, unused: [] })
  f.classes.push(name); f.rules += v.rules
  if (!used(name)) f.unused.push(name)
}
// A "family" is only interesting when it has at least 2 classes or more than 3 rules.
const familyRows = Object.entries(families).map(([fam, f]) => ({ family: fam, classes: f.classes.length, rules: f.rules, unusedClasses: f.unused.length, unused: f.unused, names: f.classes })).sort((a, b) => b.rules - a.rules)

// ---- summarise ----
function top(map, n = 6) { return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n) }
const jobRows = Object.entries(jobs).map(([job, j]) => {
  const outside = j.examples.filter((e) => !inKit(e.at.split(':')[0]))
  const sigsOutside = new Map(); outside.forEach((e) => bump(sigsOutside, e.sig))
  return {
    job, uses: j.count, files: j.files.size,
    distinctLooks: j.sigs.size, distinctLooksOutsideKit: sigsOutside.size,
    radii: Object.fromEntries(top(j.radii, 8)), heights: Object.fromEntries(top(j.heights, 8)), textSizes: Object.fromEntries(top(j.texts, 8)),
    tags: Object.fromEntries(top(j.rawTags, 6)),
    commonLooks: top(j.sigs, 4).map(([sig, n]) => ({ n, sig: sig.slice(0, 160) })),
    examples: [...new Map(outside.map((e) => [e.sig, e])).values()].slice(0, 6).map((e) => `${e.at} <${e.tag}>`),
  }
}).sort((a, b) => b.distinctLooks - a.distinctLooks)

const kitRows = Object.entries(kitUse).map(([k, v]) => ({ component: k, uses: v.total, files: v.files.size, props: v.props })).sort((a, b) => b.uses - a.uses)
const kitUnusedFiles = [...KIT].filter((f) => !kitRows.some((r) => `components/ui/${r.component.split(':')[0]}.tsx` === f))
const rawRows = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, { count: v.length, outsideKit: v.filter((x) => !inKit(x)).length, files: new Set(v.map((x) => x.split(':')[0])).size }]))
const rawOutsideByFile = Object.entries(fileInfo).map(([f, i]) => ({ file: f, button: i.raw.button ?? 0, select: i.raw.select ?? 0, input: i.raw.input ?? 0, textarea: i.raw.textarea ?? 0, details: i.raw.details ?? 0, kitUses: Object.values(i.kit).reduce((a, b) => a + b, 0) })).filter((r) => !inKit(r.file) && (r.button + r.select + r.input + r.textarea + r.details) > 0).sort((a, b) => (b.button + b.select + b.input + b.textarea) - (a.button + a.select + a.input + a.textarea))
const roleRows = Object.fromEntries(Object.entries(roles).map(([k, v]) => [k, { count: v.length, files: [...new Set(v.map((x) => x.split(':')[0]))].length, examples: v.slice(0, 4) }]))

const totals = {
  files: tsxFiles.length,
  rawButtons: raw.button.length, rawButtonsOutsideKit: raw.button.filter((x) => !inKit(x)).length,
  rawSelects: raw.select.length, rawInputs: raw.input.length, rawTextareas: raw.textarea.length, rawDetails: raw.details.length,
  kitComponentUses: kitRows.reduce((a, r) => a + r.uses, 0),
  distinctClassSignaturesAllJobs: jobRows.reduce((a, r) => a + r.distinctLooks, 0),
  cssClasses: cssClasses.size, cssFamilies: familyRows.length, cssLines: cssLines.length,
  iconUses: iconUses.total, iconSizes: iconSizes.size, iconStrokes: iconStrokes.size,
  // The ratchet (tests/ui-inventory.test.ts) fails when any of these goes UP over the committed docs/ui-inventory.json.
  rawControlsOutsideKit: ['button', 'select', 'input', 'textarea', 'details'].reduce((a, k) => a + raw[k].filter((x) => !inKit(x)).length, 0),
  rawButtonFlavours: Object.keys(flavours).length,
  buttonLooks: jobRows.filter((r) => ['bar-btn', 'plain button', 'pick (touch-target class on a text/link button)', 'pill button'].includes(r.job)).reduce((a, r) => a + r.distinctLooksOutsideKit, 0),
  chipPillLooks: jobRows.filter((r) => ['chip / badge / tag', 'pill button'].includes(r.job)).reduce((a, r) => a + r.distinctLooksOutsideKit, 0),
  cssImportant: (css.match(/!important/g) ?? []).length,
}
const out = {
  generated: new Date().toISOString().slice(0, 10), totals, jobs: jobRows, kit: kitRows, kitFilesUnused: kitUnusedFiles,
  rawButtonFlavours: Object.fromEntries(Object.entries(flavours).sort((a, b) => b[1].count - a[1].count).map(([k, v]) => [k, { count: v.count, files: v.files.size, examples: v.at }])),
  rawControls: rawRows, rawControlsByFile: rawOutsideByFile.slice(0, 60), roles: roleRows,
  handBuiltOverlays: handBuilt, icons: { sizes: Object.fromEntries(top(iconSizes, 30)), strokeWidths: Object.fromEntries(top(iconStrokes, 30)) },
  tokens: tokenSummary,
  cssFamilies: familyRows.slice(0, 80),
}

if (args.includes('--json')) { console.log(JSON.stringify(out, null, 1)); process.exit(0) }
if (!args.includes('--no-write')) writeFileSync(path.join(root, 'docs/ui-inventory.json'), JSON.stringify(out, null, 1) + '\n')

const pad = (s, n) => String(s).padEnd(n).slice(0, n)
const num = (s, n) => String(s).padStart(n)
console.log(`UI inventory: ${totals.files} tsx files, ${totals.cssClasses} CSS classes in ${totals.cssLines} lines of globals.css\n`)
console.log('== Jobs, by number of different implementations (distinct visual class signatures) ==')
console.log(pad('job', 46) + num('uses', 6) + num('files', 6) + num('looks', 7) + num('radii', 6) + num('heights', 8) + num('texts', 6))
for (const r of jobRows) console.log(pad(r.job, 46) + num(r.uses, 6) + num(r.files, 6) + num(r.distinctLooks, 7) + num(Object.keys(r.radii).length, 6) + num(Object.keys(r.heights).length, 8) + num(Object.keys(r.textSizes).length, 6))
console.log('\n== components/ui used (uses / files) ==')
for (const r of kitRows) console.log(pad(r.component, 34) + num(r.uses, 6) + num(r.files, 6))
if (kitUnusedFiles.length) console.log('unused kit files: ' + kitUnusedFiles.join(', '))
console.log('\n== Raw <button> flavours outside components/ui ==')
for (const [k, v] of Object.entries(out.rawButtonFlavours)) console.log(pad(k, 58) + num(v.count, 5) + num(v.files, 5))
console.log('\n== Raw HTML controls (total / outside components/ui / files) ==')
for (const [k, v] of Object.entries(rawRows)) console.log(pad(k, 20) + num(v.count, 6) + num(v.outsideKit, 6) + num(v.files, 6))
console.log('\n== Files with the most raw controls ==')
for (const r of rawOutsideByFile.slice(0, 15)) console.log(pad(r.file, 46) + ` button ${r.button} select ${r.select} input ${r.input} textarea ${r.textarea}  (kit uses ${r.kitUses})`)
console.log('\n== ARIA roles written by hand ==')
for (const [k, v] of Object.entries(roleRows).sort((a, b) => b[1].count - a[1].count)) console.log(pad(k, 14) + num(v.count, 5) + '  ' + v.examples.slice(0, 2).join(', '))
console.log('\n== Overlays built without Radix (portal / outside-click / aria-expanded + positioned) ==')
for (const h of handBuilt) console.log(pad(h.file, 46) + `portal:${h.portal ? 'y' : '-'} outside-click:${h.outsideClick ? 'y' : '-'} aria-expanded:${h.ariaExpanded}`)
console.log('\n== Icons ==')
console.log(`${iconUses.total} uses in ${iconUses.files.size} files; sizes: ${top(iconSizes, 20).map(([k, v]) => `${k}×${v}`).join(' ')}`)
console.log(`stroke widths: ${top(iconStrokes, 20).map(([k, v]) => `${k}×${v}`).join(' ')}`)
console.log('\n== Design values in use (distinct / most common) ==')
for (const [k, v] of Object.entries(tokenSummary)) console.log(pad(k, 11) + num(v.distinct, 4) + '  ' + Object.entries(v.top).slice(0, 9).map(([a, b]) => `${a}×${b}`).join(' '))
console.log('\n== CSS families in app/globals.css (rules / classes / classes never referenced in code) ==')
for (const f of familyRows.slice(0, 40)) console.log(pad(f.family, 16) + num(f.rules, 5) + num(f.classes, 5) + num(f.unusedClasses, 5) + (f.unused.length ? '  unused: ' + f.unused.slice(0, 6).join(' ') : ''))
console.log('\ntotals', JSON.stringify(totals))
