import { existsSync, readFileSync } from 'fs'
import path from 'path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

// What the chart's page loads before it can draw: everything its files import statically. The windows and the bars come as
// files of their own (components/lazy.tsx) and are fetched once the first screen stands. One plain import of such a file,
// or of something it alone needs, would bring it back in front of the chart without anything looking different.

/** The client parts of app/layout.tsx and app/page.tsx: the two are server components, which send no code of their own. */
const ENTRIES = ['components/providers.tsx', 'components/demo-banner.tsx', 'components/family-app.tsx', 'components/stats-consent.tsx', 'app/error.tsx']

const LATER: Record<string, RegExp> = {
  'the assistant': /^components\/(assistant-(panel|setup|composer|messages|steps|history|file|kept-chat)|ai-elements\/|dictate-button)|^npm:(ai|@ai-sdk\/.*|streamdown|use-stick-to-bottom)$/,
  'the page editor': /^components\/(page-editor|editor\/)|^npm:@blocknote\//,
  'the card and the settings': /^components\/(person-panel|settings\/settings-dialog)\.tsx$|^components\/full-backup\.tsx$/,
  'the sign-in screens': /^components\/(auth-screens|sign-in-buttons|brand-icons)\.tsx$/,
  'the map': /^components\/map\/(map-view|map-layers)\.tsx$|^npm:leaflet/,
  'the lists and their search': /^components\/(family-line-bar|tie-linkbar|ui\/select|ui\/picker-list|ui\/command)\.tsx$|^npm:cmdk/,
}

const resolve = (from: string, spec: string): string | null => {
  if (!spec.startsWith('@/') && !spec.startsWith('.')) return `npm:${spec}`
  const base = spec.startsWith('@/') ? spec.slice(2) : path.join(path.dirname(from), spec)
  for (const ext of ['.ts', '.tsx', '/index.ts', '/index.tsx', '']) if (existsSync(base + ext) && /\.tsx?$/.test(base + ext)) return base + ext
  return null
}

/** Whether a statement brings code along: not an import or export of types only. */
function specifier(st: ts.Statement): string | null {
  if (ts.isImportDeclaration(st)) {
    const clause = st.importClause
    if (clause?.isTypeOnly) return null
    const named = clause?.namedBindings
    if (clause && !clause.name && named && ts.isNamedImports(named) && named.elements.length && named.elements.every((e) => e.isTypeOnly)) return null
  } else if (!ts.isExportDeclaration(st) || st.isTypeOnly) return null
  return st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier) ? st.moduleSpecifier.text : null
}

/** Every file and package the entries load with them, each with the file that first asked for it. */
function firstLoad(entries: string[]) {
  const from = new Map<string, string | null>(entries.map((e) => [e, null]))
  const queue = [...entries]
  while (queue.length) {
    const file = queue.shift()!
    if (file.startsWith('npm:')) continue
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    for (const st of source.statements) {
      const spec = specifier(st)
      const next = spec ? resolve(file, spec) : null
      if (next && !from.has(next)) { from.set(next, file); queue.push(next) }
    }
  }
  return from
}

describe('the first load of the chart', () => {
  const from = firstLoad(ENTRIES)
  const chain = (file: string): string => (from.get(file) ? `${file} <- ${chain(from.get(file)!)}` : file)

  it('walks the app', () => {
    expect(from.has('components/graph-canvas.tsx')).toBe(true)
    expect(from.size).toBeGreaterThan(200)
  })

  for (const [what, files] of Object.entries(LATER)) {
    it(`does not bring ${what}`, () => {
      expect([...from.keys()].filter((f) => files.test(f)).map(chain)).toEqual([])
    })
  }
})
