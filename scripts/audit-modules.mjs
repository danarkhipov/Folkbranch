#!/usr/bin/env node
// How modular the app is, in numbers (docs/MODULARITY.md, docs/MODULES.md). Offline: the TypeScript compiler API reads the
// imports, the jscpd devDependency (a self-contained binary) finds copied code.
//   node scripts/audit-modules.mjs              print the summary
//   node scripts/audit-modules.mjs --json       print everything as JSON
//   node scripts/audit-modules.mjs --baseline   write the ratcheted totals to docs/modularity-baseline.json
//
// What it measures over app/, components/ and lib/ (.ts and .tsx):
// - duplication: % of lines in exact clones (jscpd, at least 3 lines and 40 tokens), the largest clones;
// - import cycles: groups of files that import each other at run time (type-only imports do not count, as for madge);
// - size: the largest files, files over 600 lines, "god files" (big, and many exports or many imports);
// - fan-in: files imported from many places (the de facto public surface);
// - layering: lib importing components or app, the kit importing feature components, UI importing the database,
//   modules only the server may load that a 'use client' file reaches;
// - domains: files and lines per domain (the map in docs/MODULES.md), and the imports that cross domains.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { builtinModules, createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ts = createRequire(import.meta.url)('typescript')
const args = new Set(process.argv.slice(2))

export const BIG_FILE = 600
// The limits that may only be met or tightened: a file that crosses LONG_FILE or a function that crosses LONG_FUNCTION is
// recorded with its size, and only shrinks.
const LONG_FILE = 400, LONG_FUNCTION = 150
const FAN_IN = 15
const DIRS = ['app', 'components', 'lib']

// ---- files ----
const walk = (dir, out = []) => {
  let names = []
  try { names = readdirSync(path.join(root, dir)) } catch { return out }
  for (const n of names) {
    const rel = path.posix.join(dir, n)
    const st = statSync(path.join(root, rel))
    if (st.isDirectory()) { if (n !== 'node_modules') walk(rel, out) } else if (/\.tsx?$/.test(n) && !n.endsWith('.d.ts')) out.push(rel)
  }
  return out
}
const files = DIRS.flatMap((d) => walk(d)).sort()
const fileSet = new Set(files)

// ---- domains: the first matching rule wins (keep in step with docs/MODULES.md) ----
const DOMAINS = [
  ['ui-kit', /^components\/ui\//],
  ['dev', /^(components|app)\/dev\//],
  ['shared', /^lib\/(util\/|utils\.ts|types\.ts|op-error\.ts)/],
  ['demo', /(^|\/)demo[-.]|^lib\/demo|^lib\/browser-demo\/|^app\/api\/demo\//],
  ['sync', /^lib\/(sync|sync-server)\/|^lib\/(save-queue|autosave|live|use-live)\.|^components\/(save-status|save-trouble|sync-status)\.|^lib\/api\/routes\/sync\.|^app\/api\/events\//],
  ['i18n', /^lib\/(i18n|languages)/],
  ['assistant', /^lib\/(agent|ai)\/|^lib\/(chat-store|mcp)\.|^components\/(assistant-|ai-elements\/|model-prompt|review-panel|suggest-dialog)|^lib\/ops\/(tools|proposals|suggest|guide|agent-guide-text|ai-config|outputs)\.|^app\/api\/(agent|mcp)\/|^components\/settings\/(assistant|ai-overview|custom-provider|data-terms)\./],
  ['smart', /^lib\/(smart|faces|transcribe)\/|^lib\/faces\.|^components\/(face-review|transcribe-button|dictate-button)\.|^components\/settings\/(smart|cloud-faces|cloud-speech)\./],
  ['genogram', /genogram|^lib\/(marker-|tie-)|^lib\/ops\/marker-|^components\/(marker-|tie-|use-marker-list)|^lib\/ops\/ties\.|legend/],
  ['map-chronicle', /^components\/(map\/|map-|chronicle-)|^lib\/(map\/|map-|chronicle|land\.)|^lib\/ops\/chronicle|^components\/settings\/map\./],
  ['places', /^lib\/(places|place-guess)\.|^lib\/ops\/(places|place-guesses|gaps)\.|^components\/(places-tab|place-map|point-guesses)\./],
  ['pages', /^components\/(page-|editor\/|editor-|mention-menu|text-dialog)|^lib\/(page-|markdown|linkify|textformat|icon-search|icons|lucide)|^components\/(lucide-icon)|^lib\/ops\/(pages|page-root)\.|^lib\/sync-server\//],
  ['stories', /\bstory\b|^components\/(tell-screen|person-stories)\.|^lib\/use-recorder|^app\/(tell|api\/tell)\//],
  ['print-export', /^lib\/(print-|chart-image|chart-svg)|^components\/print(\/|-dialog)|^lib\/graph\/print-plan/],
  ['import-export', /^lib\/(gedcom|gramps|import-|zip-guard)|^lib\/ops\/(gedcom|archive|family-file|auto-backup|disk)|^lib\/db\/restore|^components\/(import-dialog)|^components\/settings\/(archive|restore-form|files|recovery)\.|^app\/api\/(archive|family-file)\//],
  ['chart', /^components\/(graph-|chart-|fan-chart|family-overview|genogram-chart|scope-note)|^lib\/graph\/|^lib\/(chart-|selection|overview-stats)|^lib\/ops\/(views|registry-chart)\./],
  ['relations', /^lib\/kinship|^lib\/ops\/kinship-case|^components\/settings\/kinship-case|^components\/(merge-dialog|link-panel)\.|^lib\/ops\/merge-people/],
  ['people', /^components\/(person-|quick-add|card-host|check-lists)|^lib\/(photos\/|names|name-match|avatar|fact-kinds|claims|card-tab|person-sheet|family-dates|date-|dates-)|^lib\/search\/|^lib\/ops\/(people|people-search|contacts|search|date-range|dates-input|media|history-text)\.|^components\/photo-dialog|^components\/settings\/date-format/],
  ['access', /^lib\/(auth|api-auth|sign-in|sign-out|telegram-login|owner-email|setup-code|same-origin|sealed|server-secret|secret-file|dev-login)|^lib\/ops\/(share|tokens|privacy|setup-status)\.|^components\/(auth-screens|sign-in-buttons|collaborators)\.|^components\/settings\/(access|account|roles|share-links|sign-in-methods|tokens|story-requests)\.|^app\/(login|invite|setup|share|dev-login|api\/auth|api\/share)\//],
  ['settings', /^components\/settings\/|^lib\/ops\/(settings|app-config)\.|^lib\/(update-check|self-update|site-version|about-|stats)/],
  ['ops-core', /^lib\/ops\/|^lib\/list-writes\./],
  ['server', /^lib\/(db|api)\/|^lib\/(storage)\.|^app\/api\//],
  ['shell', /./],
]
const domainOf = (f) => DOMAINS.find(([, re]) => re.test(f))[0]

// ---- parse ----
const builtins = new Set(builtinModules.flatMap((m) => [m, `node:${m}`]))
// A module a 'use client' file must never reach: the database, the file system, server secrets.
const SERVER_PACKAGES = new Set(['better-sqlite3', 'sharp', 'server-only', 'next/headers', 'nodemailer', 'yauzl', 'yazl', 'drizzle-orm/better-sqlite3', '@modelcontextprotocol/sdk/server/mcp.js'])
const resolve = (from, spec) => {
  let base
  if (spec.startsWith('@/')) base = spec.slice(2)
  else if (spec.startsWith('.')) base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec))
  else return null
  base = base.replace(/\.js$/, '')
  for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) if (fileSet.has(c)) return c
  return null
}
const pkgName = (spec) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0])

const info = new Map()
for (const f of files) {
  const text = readFileSync(path.join(root, f), 'utf8')
  const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true, f.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const imports = [] // { spec, to, type: bool, dynamic: bool }
  let exportsCount = 0
  let directive = null
  for (const st of sf.statements) {
    if (ts.isExpressionStatement(st) && ts.isStringLiteral(st.expression)) { if (/^use (client|server)$/.test(st.expression.text)) directive = st.expression.text; continue }
    break
  }
  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st)) {
      const c = st.importClause
      const typeOnly = !!c && (c.isTypeOnly || (!c.name && c.namedBindings && ts.isNamedImports(c.namedBindings) && c.namedBindings.elements.length > 0 && c.namedBindings.elements.every((e) => e.isTypeOnly)))
      imports.push({ spec: st.moduleSpecifier.text, type: typeOnly, dynamic: false })
    } else if (ts.isExportDeclaration(st)) {
      exportsCount += st.exportClause && ts.isNamedExports(st.exportClause) ? st.exportClause.elements.length : 1
      if (st.moduleSpecifier) imports.push({ spec: st.moduleSpecifier.text, type: st.isTypeOnly, dynamic: false })
    } else if (ts.isExportAssignment(st)) exportsCount++
    else if (st.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) exportsCount += ts.isVariableStatement(st) ? st.declarationList.declarations.length : 1
  }
  const visit = (n) => {
    if (ts.isCallExpression(n) && n.arguments.length && ts.isStringLiteralLike(n.arguments[0]) && (n.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(n.expression) && n.expression.text === 'require'))) imports.push({ spec: n.arguments[0].text, type: false, dynamic: true })
    ts.forEachChild(n, visit)
  }
  visit(sf)
  for (const i of imports) i.to = resolve(f, i.spec)
  const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0)
  const serverOnly = imports.some((i) => !i.type && !i.to && (builtins.has(i.spec) || SERVER_PACKAGES.has(i.spec) || SERVER_PACKAGES.has(pkgName(i.spec))))
  info.set(f, { file: f, lines, exports: exportsCount, imports, directive, serverOnly, domain: domainOf(f) })
}

// ---- graph ----
const runtimeEdges = new Map(files.map((f) => [f, [...new Set(info.get(f).imports.filter((i) => i.to && !i.type).map((i) => i.to))]]))
const fanIn = new Map(files.map((f) => [f, new Set()]))
for (const f of files) for (const i of info.get(f).imports) if (i.to && i.to !== f) fanIn.get(i.to).add(f)

// Tarjan's strongly connected components over run-time imports: each group of 2+ files is one knot of cycles.
const sccs = []
{
  let index = 0
  const idx = new Map(), low = new Map(), onStack = new Set(), stack = []
  const strong = (v) => {
    idx.set(v, index); low.set(v, index); index++; stack.push(v); onStack.add(v)
    for (const w of runtimeEdges.get(v)) {
      if (!idx.has(w)) { strong(w); low.set(v, Math.min(low.get(v), low.get(w))) } else if (onStack.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)))
    }
    if (low.get(v) === idx.get(v)) {
      const comp = []
      let w
      do { w = stack.pop(); onStack.delete(w); comp.push(w) } while (w !== v)
      if (comp.length > 1) sccs.push(comp.sort())
    }
  }
  for (const f of files) if (!idx.has(f)) strong(f)
}
// One concrete cycle per knot, for the report.
const cycleIn = (comp) => {
  const set = new Set(comp)
  const start = comp[0]
  const prev = new Map([[start, null]])
  const queue = [start]
  while (queue.length) {
    const v = queue.shift()
    for (const w of runtimeEdges.get(v)) {
      if (!set.has(w)) continue
      if (w === start) { const p = [v]; let u = v; while ((u = prev.get(u))) p.unshift(u); return [...p, start] }
      if (!prev.has(w)) { prev.set(w, v); queue.push(w) }
    }
  }
  return comp
}
const cycles = sccs.map((c) => ({ files: c, path: cycleIn(c), dynamicOnly: c.every((f) => info.get(f).imports.filter((i) => c.includes(i.to) && !i.type).every((i) => i.dynamic)) }))

// What a 'use client' file pulls into the browser (static and dynamic run-time imports).
const clientRoots = files.filter((f) => info.get(f).directive === 'use client')
const clientReach = new Map() // file -> the client file that first reached it
{
  const queue = clientRoots.map((f) => [f, f])
  while (queue.length) {
    const [v, from] = queue.shift()
    if (clientReach.has(v)) continue
    clientReach.set(v, from)
    for (const w of runtimeEdges.get(v)) if (!clientReach.has(w)) queue.push([w, v])
  }
}
const isDb = (f) => /^lib\/db\//.test(f)
const isServerLib = (f) => isDb(f) || /^lib\/sync-server\//.test(f) || /-server\.tsx?$/.test(f) || info.get(f).serverOnly

const violations = []
const add = (rule, from, i) => violations.push({ rule, from, to: i.to ?? i.spec, type: i.type })
for (const f of files) {
  for (const i of info.get(f).imports) {
    const to = i.to
    if (f.startsWith('lib/') && to && /^(components|app)\//.test(to)) add('lib-imports-ui-or-app', f, i)
    if (f.startsWith('components/ui/') && to && to.startsWith('components/') && !to.startsWith('components/ui/')) add('kit-imports-feature-component', f, i)
    if (f.startsWith('components/') && to && to.startsWith('app/')) add('components-import-app', f, i)
    if (f.startsWith('components/') && to && isDb(to) && !i.type) add('ui-imports-db', f, i)
  }
}
const clientServer = []
for (const [f, from] of clientReach) if (isServerLib(f)) clientServer.push({ file: f, reachedFrom: from })
const libReact = files.filter((f) => f.startsWith('lib/') && info.get(f).imports.some((i) => !i.type && (i.spec === 'react' || i.spec === 'react-dom' || i.spec.startsWith('@tanstack/react'))))

// ---- long functions ----
const longFunctions = {}
for (const f of files) {
  const sf = ts.createSourceFile(f, readFileSync(path.join(root, f), 'utf8'), ts.ScriptTarget.Latest, true)
  const measure = (n) => {
    if (ts.isFunctionLike(n) && n.body) {
      const size = sf.getLineAndCharacterOfPosition(n.end).line - sf.getLineAndCharacterOfPosition(n.getStart()).line + 1
      const name = n.name?.getText() ?? n.parent?.name?.getText() ?? 'anonymous'
      if (size > LONG_FUNCTION) longFunctions[`${f}#${name}`] = Math.max(size, longFunctions[`${f}#${name}`] ?? 0)
    }
    ts.forEachChild(n, measure)
  }
  measure(sf)
}

// ---- duplication (jscpd) ----
let dup = { percentage: null, duplicatedLines: null, lines: null, clones: null, top: [] }
const jscpd = path.join(root, 'node_modules/.bin/jscpd')
if (existsSync(jscpd)) {
  const out = mkdtempSync(path.join(os.tmpdir(), 'audit-modules-'))
  try {
    execFileSync(jscpd, ['--min-lines', '3', '--min-tokens', '40', '--format', 'typescript,tsx', '--ignore', '**/node_modules/**', '--reporters', 'json', '--output', out, '--silent', ...DIRS], { cwd: root, stdio: 'ignore' })
    const r = JSON.parse(readFileSync(path.join(out, 'jscpd-report.json'), 'utf8'))
    const t = r.statistics.total
    dup = {
      percentage: Math.round(t.percentage * 100) / 100,
      duplicatedLines: t.duplicatedLines,
      lines: t.lines,
      clones: t.clones,
      top: r.duplicates.sort((a, b) => b.lines - a.lines || a.firstFile.name.localeCompare(b.firstFile.name)).slice(0, 25).map((d) => ({
        lines: d.lines,
        a: `${d.firstFile.name}:${d.firstFile.start}-${d.firstFile.end}`,
        b: `${d.secondFile.name}:${d.secondFile.start}-${d.secondFile.end}`,
      })),
    }
  } finally { rmSync(out, { recursive: true, force: true }) }
}

// ---- size ----
const byLines = [...info.values()].sort((a, b) => b.lines - a.lines || a.file.localeCompare(b.file))
const importCount = (f) => new Set(info.get(f).imports.map((i) => i.to ?? i.spec)).size
const godFiles = byLines.filter((x) => x.lines >= 400 && (x.exports >= 15 || importCount(x.file) >= 25 || fanIn.get(x.file).size >= 25))
  .map((x) => ({ file: x.file, lines: x.lines, exports: x.exports, imports: importCount(x.file), importedBy: fanIn.get(x.file).size }))

// ---- domains ----
const domains = {}
for (const [name] of DOMAINS) domains[name] = { files: 0, lines: 0, dependsOn: {} }
for (const x of info.values()) { domains[x.domain].files++; domains[x.domain].lines += x.lines }
let crossDomainImports = 0
// Imports from one area into another, area by area. The foundations everyone builds on are not an area of the app.
const FOUNDATION = (f) => ['ui-kit', 'shared', 'i18n'].includes(info.get(f).domain) || /^lib\/(client\.tsx|query-keys\.ts|util\/|utils\.ts|types\.ts|op-error\.ts)/.test(f)
const areaImports = {}
for (const f of files) for (const to of runtimeEdges.get(f)) {
  const a = info.get(f).domain, b = info.get(to).domain
  if (a !== b) { crossDomainImports++; domains[a].dependsOn[b] = (domains[a].dependsOn[b] ?? 0) + 1; if (!FOUNDATION(to)) areaImports[`${a} -> ${b}`] = (areaImports[`${a} -> ${b}`] ?? 0) + 1 }
}

/** Files standing loose in components/ and lib/ rather than in an area's folder. */
const loose = { components: files.filter((f) => /^components\/[^/]+$/.test(f)).length, lib: files.filter((f) => /^lib\/[^/]+$/.test(f)).length }
const sizes = {
  longFiles: Object.fromEntries(byLines.filter((x) => x.lines > LONG_FILE).map((x) => [x.file, x.lines]).sort()),
  longFunctions: Object.fromEntries(Object.entries(longFunctions).sort()),
  looseFiles: loose,
  areaImports: Object.fromEntries(Object.entries(areaImports).sort()),
}

const totals = {
  files: files.length,
  lines: byLines.reduce((s, x) => s + x.lines, 0),
  duplicatedPercent: dup.percentage,
  duplicatedLines: dup.duplicatedLines,
  clones: dup.clones,
  importCycles: cycles.length,
  filesOver600: byLines.filter((x) => x.lines > BIG_FILE).length,
  filesOver400: byLines.filter((x) => x.lines > 400).length,
  godFiles: godFiles.length,
  layeringViolations: violations.length,
  clientReachesServer: clientServer.length,
  libFilesUsingReact: libReact.length,
  crossDomainImports,
}
const report = {
  totals,
  sizes,
  cycles,
  largest: byLines.slice(0, 25).map((x) => ({ file: x.file, lines: x.lines, exports: x.exports, imports: importCount(x.file), importedBy: fanIn.get(x.file).size })),
  godFiles,
  mostImported: files.map((f) => ({ file: f, importedBy: fanIn.get(f).size })).filter((x) => x.importedBy > FAN_IN).sort((a, b) => b.importedBy - a.importedBy || a.file.localeCompare(b.file)),
  violations,
  clientReachesServer: clientServer,
  libFilesUsingReact: libReact,
  duplication: dup,
  domains,
}

if (args.has('--json')) { console.log(JSON.stringify(report, null, 1)); process.exit(0) }
if (args.has('--baseline')) {
  const keep = ['duplicatedPercent', 'importCycles', 'filesOver600', 'layeringViolations', 'clientReachesServer']
  writeFileSync(path.join(root, 'docs/modularity-baseline.json'), JSON.stringify({ note: 'Ratchet of tests/modularity.test.ts: these may only go down. Lower them with node scripts/audit-modules.mjs --baseline after a change that improves them.', totals: Object.fromEntries(keep.map((k) => [k, totals[k]])), sizes }, null, 1) + '\n')
}

const pad = (s, n) => String(s).padEnd(n)
console.log(`Modules: ${totals.files} files, ${totals.lines} lines in app/, components/, lib/`)
console.log(`duplicated: ${totals.duplicatedPercent ?? '?'}% of lines (${totals.duplicatedLines} lines in ${totals.clones} clones)   import cycles: ${totals.importCycles}   files over ${BIG_FILE} lines: ${totals.filesOver600}   god files: ${totals.godFiles}`)
console.log(`layering violations: ${totals.layeringViolations}   server modules reached from 'use client': ${totals.clientReachesServer}   lib files using React: ${totals.libFilesUsingReact}   imports across domains: ${totals.crossDomainImports}`)
if (cycles.length) { console.log('\n== Import cycles =='); for (const c of cycles) console.log(`${c.path.join(' > ')}${c.dynamicOnly ? '  (dynamic import only)' : ''}`) }
if (violations.length) { console.log('\n== Layering violations =='); for (const v of violations) console.log(`${pad(v.rule, 30)} ${v.from} -> ${v.to}${v.type ? ' (type)' : ''}`) }
if (clientServer.length) { console.log("\n== Server modules reached from 'use client' =="); for (const v of clientServer) console.log(`${v.file}  (via ${v.reachedFrom})`) }
console.log('\n== Largest files (lines / exports / imports / imported by) ==')
for (const x of report.largest) console.log(`${pad(x.file, 52)}${String(x.lines).padStart(5)}${String(x.exports).padStart(5)}${String(x.imports).padStart(5)}${String(x.importedBy).padStart(5)}`)
console.log(`\n== Imported from more than ${FAN_IN} files ==`)
for (const x of report.mostImported) console.log(`${pad(x.file, 52)}${String(x.importedBy).padStart(5)}`)
console.log('\n== Domains (files / lines / run-time imports into other domains) ==')
for (const [name, d] of Object.entries(domains)) console.log(`${pad(name, 15)}${String(d.files).padStart(4)}${String(d.lines).padStart(7)}  ${Object.entries(d.dependsOn).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' ')}`)
if (dup.top.length) { console.log('\n== Largest clones =='); for (const d of dup.top) console.log(`${String(d.lines).padStart(4)}  ${d.a}  ==  ${d.b}`) }
