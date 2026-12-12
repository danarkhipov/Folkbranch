#!/usr/bin/env node
// Reuse audit of the app's controls (docs/UI-KIT-REMAINING.md): which buttons, close controls, undo/redo controls, icons, overlays,
// inputs and card actions are still drawn by hand instead of through the kit, and which icon each ACTION uses where.
//   node scripts/ui-reuse-audit.mjs             writes docs/UI-KIT-REMAINING.md and docs/ui-reuse-baseline.json, prints the headline numbers
//   node scripts/ui-reuse-audit.mjs --no-write  prints only
//   node scripts/ui-reuse-audit.mjs --json      prints the JSON (headline numbers and every list) instead
//
// Reads components/**, app/**, lib/** (.tsx; components/dev and app/dev are the gallery, not product UI) with the TypeScript compiler
// API. A "control" is a raw <button>, an element with role=button/menuitem/option, an <a role=button>, or a kit control (Button,
// IconButton, DialogControl, CloseButton, ActionButton, a Radix *.Close, a Chip that removes, a toast action). For each it reads the
// name (aria-label, title, label, the text and t('…') phrases inside) and the Lucide icons inside or passed as `icon`/`kind`/`action`,
// and decides the ACTION from the English phrase first, the icon second. The heuristics are listed below; the counts are a lower bound
// and the top inconsistencies were checked by reading the files.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs'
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
    if (statSync(path.join(root, rel)).isDirectory()) { if (n !== 'node_modules') walk(rel, out) } else if (/\.tsx$/.test(n)) out.push(rel)
  }
  return out
}
const FILES = [...walk('components'), ...walk('app'), ...walk('lib')].filter((f) => !/^(components|app)\/dev\//.test(f)).sort()
const inKit = (f) => f.startsWith('components/ui/')

// ---------------------------------------------------------------- the action registry (components/ui/actions.ts), when it exists
const REGISTRY = (() => {
  const p = path.join(root, 'components/ui/actions.ts')
  if (!existsSync(p)) return {}
  const src = readFileSync(p, 'utf8')
  const out = {}
  for (const m of src.matchAll(/^\s{2}(\w+):\s*\{\s*icon:\s*(\w+)/gm)) out[m[1]] = m[2]
  return out
})()

// ---------------------------------------------------------------- names of icons
// Lucide exports one icon under several names (MoreHorizontal = Ellipsis, XCircle = CircleX, Trash2Icon = Trash2).
const ALIAS = { MoreHorizontal: 'Ellipsis', MoreVertical: 'EllipsisVertical', XCircle: 'CircleX', HelpCircle: 'CircleHelp', CheckCircle: 'CircleCheck', CheckCircle2: 'CircleCheckBig', AlertCircle: 'CircleAlert', AlertTriangle: 'TriangleAlert', Edit: 'SquarePen', Edit2: 'Pen', Edit3: 'PenLine', PlusCircle: 'CirclePlus', MinusCircle: 'CircleMinus', Loader2: 'LoaderCircle', Settings2: 'Settings2' }
const canon = (n) => { const b = n.replace(/^Lucide/, '').replace(/Icon$/, ''); return ALIAS[b] ?? b }
const KIND_ICON = { close: 'X', expand: 'Maximize2', collapse: 'Minimize2', fullscreen: 'Expand' }

// ---------------------------------------------------------------- what a control does
// From the English phrase (the source language is English, so t('…') keys are English). First match wins.
const BY_LABEL = [
  ['delete', /^(close the link|cancel invitation|revoke|forget)\b/],
  ['undo', /^(undo|roll back this change|roll back only|take back)\b|\bundo the\b/],
  ['redo', /^(redo|bring (this change )?back)\b/],
  ['restore', /^(roll back to|restore|reset|revert|return the archive)/],
  ['history', /^(history|show the history|change history)\b/],
  ['close', /^(close|dismiss)\b/],
  ['stop', /^stop following/],
  ['cancel', /^cancel$/],
  ['unlink', /^(unlink|remove the (relationship|link)|disconnect|stop linking)/],
  ['delete', /^(delete|erase|remove the uploaded)/],
  ['remove', /^(remove|take out|unpin|remove participant)\b/],
  ['clear', /^clear\b/],
  ['edit', /^(edit|change|rename|correct)\b/],
  ['add', /^(add|new|create)\b/],
  ['search', /^(search|find)\b/],
  ['settings', /settings|preferences/],
  ['filter', /^filter/],
  ['sort', /^(sort|order)\b/],
  ['more', /^(more|more actions|options|actions)$/],
  ['expand', /^(expand|show all|show more|unfold)\b/],
  ['collapse', /^(collapse|show less|fold)\b/],
  ['fullscreen', /full ?screen/],
  ['copy', /^copy/],
  ['download', /download|^export|save a copy/],
  ['upload', /^(upload|import|attach|choose (a )?(file|photo))/],
  ['print', /^print/],
  ['share', /^(share|invite)/],
  ['link', /^(link|connect)\b/],
  ['show', /^show\b/],
  ['hide', /^hide\b/],
  ['lock', /\b(lock|private)\b/],
  ['retry', /^(retry|try again|reload|refresh|reconnect)/],
  ['save', /^save\b/],
  ['confirm', /^(ok|done|confirm|apply|yes|accept|keep)\b/],
  ['back', /^(back|go back|return)\b/],
  ['forward', /^forward\b/],
  ['previous', /^previous\b/],
  ['next', /^next\b/],
  ['info', /^(help|about|learn more|how )/],
  ['zoomIn', /zoom in|^larger/],
  ['zoomOut', /zoom out|^smaller/],
  ['fit', /^(fit|show the whole|centre|center)/],
  ['drag', /^drag\b/],
  ['move', /^(move|reorder)\b/],
  ['play', /^(play|pause)\b/],
  ['record', /^(record|dictate)/],
  ['open', /^open\b/],
  ['send', /^send\b/],
]
const BY_ICON = {
  X: 'close', Undo2: 'undo', Undo: 'undo', Redo2: 'redo', Redo: 'redo', RotateCcw: 'restore', History: 'history', Trash: 'delete', Trash2: 'delete',
  Pencil: 'edit', PencilLine: 'edit', SquarePen: 'edit', Pen: 'edit', Plus: 'add', CirclePlus: 'add', Search: 'search', Settings: 'settings', Settings2: 'settings',
  Filter: 'filter', ListFilter: 'filter', ArrowUpDown: 'sort', Ellipsis: 'more', EllipsisVertical: 'more', Maximize2: 'expand', Minimize2: 'collapse', Expand: 'fullscreen',
  Copy: 'copy', Download: 'download', Upload: 'upload', Printer: 'print', Share: 'share', Share2: 'share', Link: 'link', Link2: 'link', Unlink: 'unlink', Link2Off: 'unlink',
  Eye: 'show', EyeOff: 'hide', Lock: 'lock', RefreshCw: 'retry', RotateCw: 'retry', Save: 'save', Check: 'confirm', Info: 'info', CircleHelp: 'info', GripVertical: 'drag',
  ZoomIn: 'zoomIn', ZoomOut: 'zoomOut', Focus: 'fit', Scan: 'fit', ArrowLeft: 'back', ChevronLeft: 'previous', ArrowRight: 'forward', ChevronRight: 'next', CircleX: 'clear', Minus: 'remove', ListX: 'remove',
}
// The one icon each action should use (docs/UI-KIT.md, "Actions and surfaces"; the registry in components/ui/actions.tsx is the truth once it exists).
const RECOMMENDED = {
  close: 'X', cancel: '(none: a text button)', back: 'ArrowLeft', forward: 'ArrowRight', previous: 'ChevronLeft', next: 'ChevronRight', move: '(an arrow of the direction)', revoke: 'Ban', dismiss: 'X', stop: 'X', undo: 'Undo2', redo: 'Redo2', history: 'History', restore: 'RotateCcw',
  delete: 'Trash2', remove: 'X (in a chip) / Minus (a row in a list)', unlink: 'Unlink', clear: 'CircleX', edit: 'Pencil', add: 'Plus', search: 'Search', settings: 'Settings',
  filter: 'ListFilter', sort: 'ArrowUpDown', more: 'Ellipsis', expand: 'Maximize2', collapse: 'Minimize2', fullscreen: 'Expand', copy: 'Copy', download: 'Download',
  upload: 'Upload', print: 'Printer', share: 'Share2', link: 'Link2', show: 'Eye', hide: 'EyeOff', lock: 'Lock', retry: 'RefreshCw', save: 'Save', confirm: 'Check',
  info: 'Info', drag: 'GripVertical', zoomIn: 'ZoomIn', zoomOut: 'ZoomOut', fit: 'Scan', stop: 'X', play: 'Play', record: 'Mic', open: '(none)', send: 'ArrowUp',
}
const actionOf = (phrases, icons) => {
  for (const p of phrases) { const s = p.toLowerCase().trim(); for (const [a, re] of BY_LABEL) if (re.test(s)) return a }
  for (const i of icons) if (BY_ICON[i]) return BY_ICON[i]
  return null
}

// ---------------------------------------------------------------- AST helpers
const KIT_CONTROLS = new Set(['Button', 'IconButton', 'DialogControl', 'CloseButton', 'ActionButton', 'Chip', 'MenuItem', 'ContextMenuItem', 'DropdownMenuItem'])
function phrasesIn(node, out = []) {
  if (!node) return out
  if (ts.isStringLiteralLike(node)) { if (/[A-Za-z]/.test(node.text)) out.push(node.text) }
  else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && /^(t|tr|translate|i18n)$/.test(node.expression.text)) {
    const a = node.arguments[node.expression.text === 'translate' ? 1 : 0]
    if (a && ts.isStringLiteralLike(a)) out.push(a.text)
  } else if (ts.isTemplateExpression(node)) node.templateSpans.forEach((s) => phrasesIn(s.expression, out))
  else if (ts.isConditionalExpression(node)) { phrasesIn(node.whenTrue, out); phrasesIn(node.whenFalse, out) }
  else if (ts.isBinaryExpression(node)) { phrasesIn(node.left, out); phrasesIn(node.right, out) }
  else if (ts.isParenthesizedExpression(node)) phrasesIn(node.expression, out)
  else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) phrasesIn(node.expression.expression, out) // t('x').replace(...)
  return out
}
const attr = (el, name) => el.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === name)
const attrExpr = (a) => !a?.initializer ? null : ts.isJsxExpression(a.initializer) ? a.initializer.expression : a.initializer
const attrText = (a) => { const e = attrExpr(a); return e && ts.isStringLiteralLike(e) ? e.text : null }
const identsIn = (node, out = []) => { if (!node) return out; if (ts.isIdentifier(node)) out.push(node.text); ts.forEachChild(node, (c) => identsIn(c, out)); return out }
const openingOf = (n) => ts.isJsxElement(n) ? n.openingElement : ts.isJsxSelfClosingElement(n) ? n : null

// ---------------------------------------------------------------- scan
const controls = [] // { file, line, tag, renderer, phrases, label, icons, action, kit }
const toastActions = []
const overlays = []
const inputs = []
const undoHints = []
const iconImports = new Map() // canon icon -> Set(file)

for (const rel of FILES) {
  const text = readFileSync(path.join(root, rel), 'utf8')
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1
  const lucide = new Map() // local -> canon
  const kitLocal = new Map() // local -> module/orig
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st)) continue
    const mod = st.moduleSpecifier.text
    const nb = st.importClause?.namedBindings
    const names = nb && ts.isNamedImports(nb) ? nb.elements.map((e) => ({ local: e.name.text, orig: (e.propertyName ?? e.name).text, type: e.isTypeOnly || st.importClause.isTypeOnly })) : []
    if (mod === 'lucide-react') for (const n of names) if (!n.type && /^[A-Z]/.test(n.orig) && !/^(LucideIcon|LucideProps|Icon|createLucideIcon|icons)$/.test(n.orig)) { lucide.set(n.local, canon(n.orig)); if (!iconImports.has(canon(n.orig))) iconImports.set(canon(n.orig), new Set()); iconImports.get(canon(n.orig)).add(rel) }
    if (/^@\/components\/ui\//.test(mod) || (inKit(rel) && /^\.\/[\w-]+$/.test(mod))) for (const n of names) kitLocal.set(n.local, `${mod.replace(/^.*\//, '')}:${n.orig}`)
  }
  const kitName = (tag) => kitLocal.get(tag)?.split(':')[1] ?? (inKit(rel) && KIT_CONTROLS.has(tag) ? tag : null)

  // Icons inside a control, stopping at a nested control.
  const iconsInside = (node, out = []) => {
    const op = openingOf(node)
    if (op && op !== node && ts.isJsxElement(node) === false && lucide.has(op.tagName.getText())) out.push(lucide.get(op.tagName.getText()))
    ts.forEachChild(node, (c) => {
      const o = openingOf(c)
      if (o) {
        const tg = o.tagName.getText()
        if (lucide.has(tg)) out.push(lucide.get(tg))
        if (kitName(tg) === 'ActionIcon') { const a = attrText(attr(o, 'action')); if (a && REGISTRY[a]) out.push(REGISTRY[a]) }
        if (tg === 'button' || KIT_CONTROLS.has(kitName(tg) ?? '')) return
      }
      if (ts.isJsxAttribute(c) && c.name.getText() === 'className') return
      iconsInside(c, out)
    })
    return out
  }
  const textInside = (node, out = []) => {
    ts.forEachChild(node, (c) => {
      if (ts.isJsxText(c)) { const s = c.text.trim(); if (/[A-Za-z]/.test(s)) out.push(s); return }
      if (ts.isJsxExpression(c)) { phrasesIn(c.expression, out); return }
      const o = openingOf(c)
      if (o) { const tg = o.tagName.getText(); if (tg === 'button' || KIT_CONTROLS.has(kitName(tg) ?? '') || lucide.has(tg)) return }
      if (ts.isJsxAttribute(c) || ts.isJsxAttributes(c)) return
      textInside(c, out)
    })
    return out
  }

  const visit = (node) => {
    const op = openingOf(node)
    if (op) {
      const tag = op.tagName.getText()
      const line = lineOf(op)
      const role = attrText(attr(op, 'role'))
      const kn = kitName(tag)
      let renderer = null
      if (tag === 'button') renderer = 'raw <button>'
      else if (tag === 'a' && role === 'button') renderer = '<a role=button>'
      else if (/^[a-z]/.test(tag) && ['button', 'menuitem', 'menuitemradio', 'menuitemcheckbox', 'option'].includes(role)) renderer = `<${tag} role=${role}>`
      else if (/\.(Close)$/.test(tag)) renderer = `Radix ${tag}`
      else if (kn && KIT_CONTROLS.has(kn)) {
        if (kn === 'Chip') renderer = attr(op, 'onRemove') ? 'Chip (removable)' : null
        else renderer = kn
      }
      if (renderer) {
        const ph = []
        for (const a of ['aria-label', 'title', 'label']) phrasesIn(attrExpr(attr(op, a)), ph)
        const labelled = ph.length > 0
        if (ts.isJsxElement(node)) textInside(node, ph)
        const icons = ts.isJsxElement(node) ? iconsInside(node) : []
        const iconAttr = attrExpr(attr(op, 'icon'))
        if (iconAttr) for (const id of identsIn(iconAttr)) if (lucide.has(id)) icons.push(lucide.get(id))
        const act = attrText(attr(op, 'action'))
        if (act && REGISTRY[act]) icons.push(REGISTRY[act])
        // A kind given as an expression (expand or collapse by state) is not a close.
        const kindAttr = attr(op, 'kind'), kind = kindAttr ? (attrText(kindAttr) ?? 'expand') : 'close'
        if (kn === 'DialogControl' && !iconAttr && !act) icons.push(KIND_ICON[kind] ?? 'X')
        if (kn === 'CloseButton') icons.push('X')
        if (renderer === 'Chip (removable)') icons.push('X')
        const action = act ?? actionOf(ph, icons) ?? (kn === 'DialogControl' && !iconAttr && !act ? kind : null) ?? (kn === 'CloseButton' ? 'close' : null)
        const onClick = attr(op, 'onClick')?.initializer?.getText().slice(1, -1).replace(/\s+/g, ' ').slice(0, 70) ?? ''
        // A Radix Close that wraps a kit control is counted once, as that control.
        const wrapsKit = /\.(Close)$/.test(tag) && ts.isJsxElement(node) && node.children.some((c) => { const o = openingOf(c); return o && KIT_CONTROLS.has(kitName(o.tagName.getText()) ?? '') })
        if (!wrapsKit) controls.push({ file: rel, line, tag, renderer, phrases: ph, labelled, icons: [...new Set(icons)], action, onClick, kit: !!kn || inKit(rel) })
      }
      // Overlays and inputs.
      if (!inKit(rel) && ['menu', 'dialog', 'listbox', 'tooltip', 'tree', 'combobox', 'alertdialog'].includes(role ?? '')) overlays.push({ file: rel, line, what: `role=${role} on <${tag}>` })
      if (!inKit(rel) && (tag === 'datalist' || tag === 'select')) overlays.push({ file: rel, line, what: `<${tag}>` })
      const type = attrText(attr(op, 'type'))
      if (['input', 'textarea', 'select'].includes(tag) && !inKit(rel)) {
        const purpose = phrasesIn(attrExpr(attr(op, 'aria-label')))[0] ?? phrasesIn(attrExpr(attr(op, 'placeholder')))[0] ?? (attr(op, 'hidden') || /hidden|sr-only/.test(attrText(attr(op, 'className')) ?? '') ? '(hidden)' : '')
        inputs.push({ file: rel, line, what: `<${tag}${type ? ` type=${type}` : ''}>`, purpose })
      }
      if (attr(op, 'contentEditable') && !inKit(rel)) inputs.push({ file: rel, line, what: `<${tag} contentEditable>`, purpose: '' })
    }
    // A toast action: { label: t('Undo'), run: … }
    if (ts.isObjectLiteralExpression(node)) {
      const props = new Map(node.properties.filter(ts.isPropertyAssignment).map((p) => [p.name.getText(), p.initializer]))
      if (props.has('label') && props.has('run')) {
        const ph = phrasesIn(props.get('label'))
        toastActions.push({ file: rel, line: lineOf(node), phrases: ph, action: actionOf(ph, []), icon: props.has('icon') ? identsIn(props.get('icon')).map((i) => lucide.get(i) ?? i).join(',') : null })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)

  // Keyboard hints for undo/redo written in the UI.
  text.split('\n').forEach((l, i) => { if (/⌘Z|⌘⇧Z|Ctrl\+Z|Ctrl\+Shift\+Z|Ctrl\+Y/.test(l) && !/^\s*(\/\/|\*)/.test(l)) undoHints.push({ file: rel, line: i + 1, text: l.trim().slice(0, 120) }) })
  // Hand-built overlays: a portal, an outside-click listener, Escape handlers on a positioned box.
  if (!inKit(rel)) {
    const portal = [...text.matchAll(/createPortal\(/g)].map((m) => text.slice(0, m.index).split('\n').length)
    const outside = [...text.matchAll(/addEventListener\(\s*['"](pointerdown|mousedown|click|touchstart)['"]/g)].map((m) => text.slice(0, m.index).split('\n').length)
    if (portal.length) overlays.push({ file: rel, line: portal[0], what: `createPortal ×${portal.length}` })
    if (outside.length && /\.contains\(/.test(text)) overlays.push({ file: rel, line: outside[0], what: `outside-click listener ×${outside.length}` })
  }
}

// ---------------------------------------------------------------- derive
const where = (c) => `${c.file}:${c.line}`
const rawButtons = controls.filter((c) => c.renderer !== null && !c.kit && /^(raw <button>|<a role=button>|<\w+ role=)/.test(c.renderer))
const CLOSE_ACTIONS = new Set(['close', 'stop'])
const closeControls = controls.filter((c) => CLOSE_ACTIONS.has(c.action) || (c.icons.includes('X') && ['remove', 'clear', 'delete', 'cancel', 'unlink', 'fit', null].includes(c.action)))
// Dialogs that draw the kit's own close (DialogContent without showCloseButton={false}).
const dialogClose = []
for (const rel of FILES) {
  const text = readFileSync(path.join(root, rel), 'utf8')
  for (const m of text.matchAll(/<DialogContent\b[^>]*?>/gs)) { const line = text.slice(0, m.index).split('\n').length; dialogClose.push({ file: rel, line, hidden: /showCloseButton=\{false\}/.test(m[0]) }) }
}
const variantOf = (c) => {
  const icon = c.icons.join('+') || 'no icon'
  if (c.renderer === 'CloseButton') return 'CloseButton (kit)'
  if (c.renderer === 'DialogControl') return `DialogControl ${icon}`
  if (c.renderer === 'IconButton' || c.renderer === 'ActionButton') return `${c.renderer} ${icon}`
  if (c.renderer === 'Button') return `Button ${icon}${c.phrases.length && !c.labelled ? ' + text' : ''}`
  return `${c.renderer} ${icon}`
}
const closeVariants = new Map()
for (const c of closeControls) { const v = `${c.action === 'close' || c.action === 'stop' ? 'close' : `X as ${c.action ?? '?'}`}: ${variantOf(c)}`; if (!closeVariants.has(v)) closeVariants.set(v, []); closeVariants.get(v).push(c) }

const UNDO_ACTIONS = new Set(['undo', 'redo', 'history', 'restore'])
const UNDO_ICONS = new Set(['Undo2', 'Undo', 'Redo2', 'Redo', 'RotateCcw', 'RotateCw', 'History'])
const undoControls = controls.filter((c) => UNDO_ACTIONS.has(c.action) || c.icons.some((i) => UNDO_ICONS.has(i)))
const undoToasts = toastActions.filter((a) => UNDO_ACTIONS.has(a.action))
const undoVariants = new Map()
for (const c of undoControls) { const v = `${c.action}: ${variantOf(c)}`; if (!undoVariants.has(v)) undoVariants.set(v, []); undoVariants.get(v).push(c) }
if (undoToasts.length) undoVariants.set(`undo: toast action (ToastHost draws Undo2)`, undoToasts)

// Icon by action.
const byAction = new Map()
for (const c of controls) {
  if (!c.action) continue
  const m = byAction.get(c.action) ?? new Map()
  for (const i of c.icons.length ? c.icons : ['(text only)']) { if (!m.has(i)) m.set(i, []); m.get(i).push(c) }
  byAction.set(c.action, m)
}
// An action is inconsistent when it is drawn with more than one ACTION icon. Object icons next to an action ("Add a child" with Baby,
// "Open the map" with Map) say what it acts on and are listed, not counted; text-only uses are not an icon.
const ACTION_ICONS = new Set([...Object.keys(BY_ICON), 'Clock', 'CircleX', 'Trash'])
const iconConflicts = [...byAction].map(([a, m]) => ({ action: a, icons: [...m.keys()].filter((i) => ACTION_ICONS.has(i)) })).filter((r) => r.icons.length > 1)
// And an icon that means several actions.
const byIcon = new Map()
for (const c of controls) for (const i of c.icons) { if (!c.action || !ACTION_ICONS.has(i)) continue; const s = byIcon.get(i) ?? new Map(); s.set(c.action, (s.get(c.action) ?? 0) + 1); byIcon.set(i, s) }
const iconOverloads = [...byIcon].filter(([, s]) => s.size > 1).map(([i, s]) => ({ icon: i, actions: Object.fromEntries(s) }))

const nonKitInputs = inputs.filter((i) => i.purpose !== '(hidden)' && !/type=(file|hidden|range|color)/.test(i.what))

// The cards and rows the owner named, by file: what each renders by hand.
const CARDS = [
  ['Person card header and menu', /^components\/person-panel\.tsx$/],
  ['Person card: facts, sources, tags (person-details)', /^components\/person-details\.tsx$/],
  ['Person card: fields, family, photos, stories, pages', /^components\/person-(fields|family|photos|stories|pages|avatar|extras)\.tsx$/],
  ['Element / marker cards (genogram, marker list, marker editor)', /^components\/(genogram|marker-[\w-]+|genogram-chart)\.tsx$/],
  ['Relationship cards (ties, link panel, tie link bar)', /^components\/(genogram-ties|link-panel|tie-linkbar)\.tsx$/],
  ['Event / chronicle cards', /^components\/chronicle-[\w-]+\.tsx$/],
  ['History rows', /^components\/side-panels\.tsx$/],
  ['Review rows', /^components\/review-panel\.tsx$/],
  ['Place cards', /^components\/(map-place-card|places-tab|point-guesses|map-gaps)\.tsx$/],
  ['Pages (tree, editor, menu, crumbs, subpages)', /^components\/page-[\w-]+\.tsx$/],
]

// ---------------------------------------------------------------- headline numbers
const totals = {
  controls: controls.length,
  rawButtons: rawButtons.length,
  rawButtonFiles: new Set(rawButtons.map((c) => c.file)).size,
  closeControls: closeControls.length,
  closeVariants: closeVariants.size,
  undoControls: undoControls.length + undoToasts.length,
  undoVariants: undoVariants.size,
  actionsWithSeveralIcons: iconConflicts.length,
  iconsWithSeveralActions: iconOverloads.length,
  handBuiltOverlays: overlays.length,
  nonKitInputs: nonKitInputs.length,
  registryActions: Object.keys(REGISTRY).length,
}

if (args.includes('--json')) {
  console.log(JSON.stringify({ totals, rawButtons, closeVariants: Object.fromEntries([...closeVariants].map(([k, v]) => [k, v.map(where)])), undoVariants: Object.fromEntries([...undoVariants].map(([k, v]) => [k, v.map(where)])), iconConflicts, iconOverloads, overlays, nonKitInputs }, null, 1))
  process.exit(0)
}

// ---------------------------------------------------------------- the report
const md = []
const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ')
const name = (c) => esc(c.phrases[0] ?? '') || '(no name)'
md.push('# UI kit: what is still not reused')
md.push('')
md.push(`Generated by \`node scripts/ui-reuse-audit.mjs\` from the code (${FILES.length} .tsx files in components, app, lib; the gallery in components/dev and app/dev is left out). Re-run it after a migration; the numbers must only go down. Heuristics: the action of a control comes from its English phrase (aria-label, title, label, text, \`t('…')\`), then from its icon; the lists are a lower bound, and the top inconsistencies were checked by reading the files. The plan and the decisions are in [UI-KIT.md](UI-KIT.md#actions-and-surfaces).`)
md.push('')
md.push('## Headline')
md.push('')
md.push('| Number | Now |')
md.push('|---|---|')
const T = [
  ['controls found (buttons, menu items, kit controls, closes, removable chips)', totals.controls],
  ['raw `<button>` / `role=button|menuitem|option` outside the kit', `${totals.rawButtons} in ${totals.rawButtonFiles} files`],
  ['close controls (close, dismiss, stop, and X used for something else)', totals.closeControls],
  ['different close variants (renderer + icon)', totals.closeVariants],
  ['undo / redo / history / restore controls (incl. toast actions)', totals.undoControls],
  ['different undo / redo variants', totals.undoVariants],
  ['actions drawn with more than one icon', totals.actionsWithSeveralIcons],
  ['icons that mean more than one action', totals.iconsWithSeveralActions],
  ['hand-built overlays (role=menu/dialog/listbox, portals, outside clicks, select/datalist)', totals.handBuiltOverlays],
  ['text inputs, textareas, selects not drawn by the kit', totals.nonKitInputs],
  ['actions in the registry (components/ui/actions.ts)', totals.registryActions],
]
for (const [k, v] of T) md.push(`| ${k} | ${v} |`)
md.push('')

md.push('## What is left, and what stays')
md.push('')
md.push('Done in wave 2: the app\'s confirm dialog is the kit\'s `ConfirmDialog` (an alertdialog); the pages area, the chart view menu and bars, the settings navigation, the person card\'s claim rows, the tie bar and the tag pill use `Button`, `IconButton`, `Chip`, `Input` (`variant="pill"`), `MenuRow` and `PersonRow onClick`; the map place card, the marker list and the link panel are kit `Panel`s; 19 `!important` that only fought Tailwind utilities went.')
md.push('')
md.push('Done in wave 3: (1) the 12 hidden file choosers and the crop slider are the kit\'s `FileInput` and `Range`; the remaining raw `<button>`s that are the clickable area of a row, a card or a picture are the kit `Button variant="bare"` (no look of its own: the row draws it; the look is unchanged). That is the honest size of this step: 37 buttons now go through the kit\'s one element (same type, same data attributes, one place to add a focus or touch rule), but they still carry their own CSS (`chronicle-*`, `geno-row`, `marker-kind-fields` swatches and icon grid, `family-overview` histogram bins, `genogram-parts` empty add, `map-layers` kind rows, `person-avatar`, `story-ask`, `tell-screen`): a `Row`, `PersonRow` or `Chip` there would change the look (heights, radii, the years column), so they wait for a design decision, not a refactor. (2) `components/ui/overlay.tsx`: one `Portal` and one `useOutsidePress` for the boxes that follow a point on the chart (`tie-linkbar`, `marker-list`, the place card, the canvas menu, the pinned tie tip, the page tree\'s drag ghost); the about popover no longer repeats Radix\'s own `role="dialog"`. (4) 10 `!important` lines (18 declarations, 28 to 10) went by specificity (`.bn-editor.bn-editor code`, `html .bn-suggestion-menu.bn-suggestion-menu`, `.leaflet-marker-icon.map-face.map-yield`, the editor padding and the chart\'s focus opacity); the computed styles of the editor, its inline code, its menu and its padding were read in a browser before and after and are equal.')
md.push('')
md.push('Done in wave 4: the chronicle rows (relative lines, the entry list, the phone switch) are kit `Row`, `RowMain` and `Chip`; the marker list rows (`geno-row`) are `Row`, `RowMain` and `RowBadge`; the marker and page icon grids and the colour swatches are `IconGrid`, `IconGridItem` and `ColorSwatch` (on `IconButton`); the chronicle toolbar is `IconButton` and `Button`. About 30 lines of one-off CSS went (339 to 316 classes). Still `Button variant="bare"` with their own look: the histogram bins and month cells of the family overview (chart bars whose height is data), `genogram-parts` empty add, `map-layers` and `genogram-chart` layer rows, `person-avatar`, `story-ask`, `tell-screen`.')
md.push('')
md.push('Stay as they are, with the reason: the chart canvas (`graph-parts`: the cards, the + handle you drag, the fold toggles; they are drawn for every card on every frame of a pan, so they stay plain elements), the map\'s and the chart\'s `role=button` groups (`fan-chart`, `mention-menu`), `retry-screen` (draws with inline styles when the app\'s CSS could not load, so it cannot import the kit), the editor\'s caret-bound suggestion lists (`mention-menu`, `page-menu`, BlockNote\'s slash menu), the page tree (`role=tree` with its own keyboard model), the native `<datalist>` of model names (a kit Input with `list`: the platform\'s own suggestions). Floating boxes over the chart stay hand-placed (`ui/overlay.tsx`): Radix places a popover from a trigger one frame late with its own collision rules, and these are measured against the cards under them every frame of a pan or a zoom; Radix\'s own `Portal` mounts after a layout effect, so the box could not be measured on its first frame. The 10 `!important` declarations left (5 lines): `.bottom-row`, `.view-tools` and `.side-sheet` (they fight the inline `left`, `right` and `width` the code writes), the reduced-motion reset (must beat every animation), the map atlas label (Leaflet writes its size inline).')
md.push('')
md.push('## (a) Raw buttons outside the kit, by file')
md.push('')
md.push('Each is a raw `<button>` or an element with a button-like role. Action = what the audit reads it as; the migration target is `ActionButton action=…`, `IconButton action=…`, `CloseButton`, `Button` or a `Menu` item.')
md.push('')
const byFile = new Map(); for (const c of rawButtons) { if (!byFile.has(c.file)) byFile.set(c.file, []); byFile.get(c.file).push(c) }
for (const [f, list] of [...byFile].sort((a, b) => b[1].length - a[1].length)) {
  md.push(`- **${f}** (${list.length}): ` + list.map((c) => `:${c.line} ${c.action ?? '?'} «${name(c)}»${c.icons.length ? ` [${c.icons.join(',')}]` : ''}`).join('; '))
}
md.push('')

md.push('## (b) Close controls and who renders them')
md.push('')
md.push(`Dialogs that draw the kit's own close (\`DialogContent\`): ${dialogClose.filter((d) => !d.hidden).length}; with it hidden (\`showCloseButton={false}\`, they draw their own): ${dialogClose.filter((d) => d.hidden).length} (${dialogClose.filter((d) => d.hidden).map((d) => `${d.file}:${d.line}`).join(', ')}).`)
md.push('')
md.push('| Variant | Count | Where |')
md.push('|---|---|---|')
for (const [v, list] of [...closeVariants].sort((a, b) => b[1].length - a[1].length)) md.push(`| ${esc(v)} | ${list.length} | ${list.map((c) => `${where(c)} «${name(c)}»`).join(', ')} |`)
md.push('')

md.push('## (c) Undo, redo, history and restore')
md.push('')
md.push('| Variant | Count | Where |')
md.push('|---|---|---|')
for (const [v, list] of undoVariants) md.push(`| ${esc(v)} | ${list.length} | ${list.map((c) => `${where(c)}${c.phrases?.[0] ? ` «${esc(c.phrases[0])}»` : ''}`).join(', ')} |`)
md.push('')
md.push('Keyboard hints written in the UI: ' + (undoHints.map((h) => `${h.file}:${h.line}`).join(', ') || 'none') + '.')
md.push('')

md.push('## (d) Icon by action')
md.push('')
md.push('Every control the audit could name, grouped by action: which Lucide icons draw it (with the number of uses and examples) and the one icon to use. **Bold** rows draw the same action with more than one icon.')
md.push('')
md.push('| Action | Icons in use (uses: examples) | Use |')
md.push('|---|---|---|')
const order = Object.keys(RECOMMENDED)
for (const [a, m] of [...byAction].sort((x, y) => (order.indexOf(x[0]) + 999) % 999 - (order.indexOf(y[0]) + 999) % 999)) {
  const icons = [...m].sort((x, y) => y[1].length - x[1].length).map(([i, list]) => `${i} ${list.length}: ${list.slice(0, 3).map(where).join(', ')}`).join('; ')
  const bad = iconConflicts.some((r) => r.action === a)
  md.push(`| ${bad ? `**${a}**` : a} | ${esc(icons)} | ${REGISTRY[a] ?? RECOMMENDED[a] ?? '?'} |`)
}
md.push('')
md.push('Icons that mean more than one action today:')
md.push('')
for (const o of iconOverloads) md.push(`- ${o.icon}: ${Object.entries(o.actions).map(([a, n]) => `${a} ×${n}`).join(', ')}`)
md.push('')

md.push('## (e) Hand-built overlays, menus, listboxes')
md.push('')
md.push('| Where | What | Could be |')
md.push('|---|---|---|')
const suggest = (o) => /role=menu/.test(o.what) ? '`Menu` / `ContextMenu` (Radix DropdownMenu, ContextMenu)' : /role=dialog/.test(o.what) ? '`Panel` (floating card) or `Dialog`' : /role=listbox/.test(o.what) ? 'stays: an editor suggestion list bound to the caret (or `Command`)' : /role=tooltip/.test(o.what) ? 'the kit `Hints` / `Tooltip`' : /role=tree/.test(o.what) ? 'stays: a tree with its own keyboard model' : /role=combobox/.test(o.what) ? 'kit `Select`' : /datalist/.test(o.what) ? '`Combobox` (Command in Popover)' : /createPortal/.test(o.what) ? '`Popover` / `Panel` (Radix portal)' : /outside-click/.test(o.what) ? '`Popover` (Radix handles outside clicks and Escape)' : '?'
for (const o of overlays) md.push(`| ${o.file}:${o.line} | ${esc(o.what)} | ${suggest(o)} |`)
md.push('')

md.push('## (f) Inputs, textareas and selects not drawn by the kit')
md.push('')
md.push('Hidden file inputs, ranges and colours are left out (the kit has no file or range control).')
md.push('')
for (const i of nonKitInputs) md.push(`- ${i.file}:${i.line} ${esc(i.what)}${i.purpose ? ` «${esc(i.purpose)}»` : ''}`)
const skipped = inputs.filter((i) => !nonKitInputs.includes(i))
md.push('')
md.push(`Left out: ${skipped.length} (${skipped.map((i) => `${i.file}:${i.line} ${i.what}`).join(', ')}).`)
md.push('')

md.push('## (g) Cards and their action buttons')
md.push('')
for (const [title, re] of CARDS) {
  const list = controls.filter((c) => re.test(c.file) && c.action)
  if (!list.length) continue
  const hand = list.filter((c) => !c.kit)
  md.push(`### ${title}`)
  md.push('')
  md.push(`${list.length} named controls, ${hand.length} raw. ` + list.map((c) => `${c.file.replace('components/', '')}:${c.line} ${c.action} ${c.renderer}${c.icons.length ? ` ${c.icons.join(',')}` : ''}`).join('; '))
  md.push('')
}

const report = md.join('\n') + '\n'
if (!args.includes('--no-write')) {
  writeFileSync(path.join(root, 'docs/UI-KIT-REMAINING.md'), report)
  // The baseline of tests/ui-reuse.test.ts: these numbers only go down.
  writeFileSync(path.join(root, 'docs/ui-reuse-baseline.json'), JSON.stringify(totals, null, 1) + '\n')
}
console.log('ui-reuse-audit', JSON.stringify(totals))
