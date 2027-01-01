// The ratchet of the module structure (docs/MODULARITY.md, docs/MODULES.md): copied code, import cycles, imports across
// the module boundaries, files over 400 lines, functions over 150, loose files in components/ and lib/, and imports from
// one area of the app into another only go down. The committed docs/modularity-baseline.json is the
// baseline; this runs scripts/audit-modules.mjs --json and fails when a number is higher. A change that lowers one
// updates the baseline in the same commit:
//   node scripts/audit-modules.mjs --baseline
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.resolve(__dirname, '..')
const committed = JSON.parse(fs.readFileSync(path.join(root, 'docs/modularity-baseline.json'), 'utf8')) as { totals: Record<string, number>; sizes: Record<'longFiles' | 'longFunctions' | 'looseFiles' | 'areaImports', Record<string, number>> }
const baseline = committed.totals
const report = JSON.parse(execFileSync('node', ['scripts/audit-modules.mjs', '--json'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }))
const now = report.totals as Record<string, number | null>

const RATCHET: Array<[string, string]> = [
  ['duplicatedPercent', 'share of lines in copied blocks (jscpd, 3+ lines and 40+ tokens): move the shared part into one function (docs/MODULES.md, "Where shared logic goes")'],
  ['importCycles', 'groups of files that import each other: move what both need into a third file'],
  ['layeringViolations', 'imports across the module boundaries (lib -> components/app, the kit -> feature components, UI -> database)'],
  ['clientReachesServer', "server-only modules that a 'use client' file pulls into the browser"],
]

describe('module structure ratchet', () => {
  it('measured everything, with the jscpd devDependency installed', () => {
    for (const [k] of RATCHET) {
      expect(typeof baseline[k], `docs/modularity-baseline.json lacks totals.${k}: run node scripts/audit-modules.mjs --baseline`).toBe('number')
      expect(typeof now[k], `scripts/audit-modules.mjs did not measure ${k} (is jscpd installed? pnpm install)`).toBe('number')
    }
  })
  for (const [key, what] of RATCHET) {
    it(`${key} does not grow`, () => {
      const detail = key === 'importCycles' ? `\n${report.cycles.map((c: { path: string[] }) => c.path.join(' > ')).join('\n')}`
        : key === 'layeringViolations' ? `\n${report.violations.map((v: { rule: string; from: string; to: string }) => `${v.rule}: ${v.from} -> ${v.to}`).join('\n')}` : ''
      expect(now[key], `${what}: ${now[key]} now, ${baseline[key]} in docs/modularity-baseline.json. If you lowered it, run node scripts/audit-modules.mjs --baseline and commit the file.${detail}`).toBeLessThanOrEqual(baseline[key])
    })
  }
})

const SIZES: Array<[keyof typeof committed.sizes, string]> = [
  ['longFiles', 'a file over 400 lines grew, or a new one crossed 400: split it (hooks, parts, pure functions) into its area\'s folder'],
  ['longFunctions', 'a function over 150 lines grew, or a new one crossed 150: split it into stages or hooks'],
  ['looseFiles', 'more files loose in components/ or lib/: put a new file in its area\'s folder (docs/MODULES.md)'],
  ['areaImports', 'one area imports more from another: use what the area already offers, or move what both need down (docs/MODULES.md)'],
]
describe('sizes and imports between areas only go down', () => {
  for (const [key, what] of SIZES) {
    it(key, () => {
      const grown = Object.entries(report.sizes[key] as Record<string, number>).filter(([name, n]) => n > (committed.sizes[key][name] ?? 0)).map(([name, n]) => `${name}: ${n}, ${committed.sizes[key][name] ?? 'not'} recorded`)
      expect(grown, `${what}. When a change lowers numbers or moves files, run node scripts/audit-modules.mjs --baseline and commit docs/modularity-baseline.json.`).toEqual([])
    })
  }
})

describe('every module has one address', () => {
  it('no editor\'s leftover files, and no file that only passes another on', () => {
    // `lib/graph/layout.ts` is the entry of `lib/graph/family-layout/`, imported from all over.
    const ENTRIES = ['lib/graph/layout.ts']
    const files = ['app', 'components', 'lib'].flatMap((dir) => (fs.readdirSync(path.join(root, dir), { recursive: true }) as string[]).map((f) => path.posix.join(dir, f)))
    expect(files.filter((f) => /(^|\/)\.(?!DS_Store$)|~$|\.(orig|rej|swp)$/.test(f))).toEqual([])
    const passesOn = files.filter((f) => /\.tsx?$/.test(f) && !/\/index\.ts$/.test(f) && /^(?:[^\S\n]*(?:\/\/[^\n]*)?\n)*export (?:\*|\{[^}]*\}) from '[^']+';?\s*$/.test(fs.readFileSync(path.join(root, f), 'utf8')))
    expect(passesOn.filter((f) => !ENTRIES.includes(f)), 'import it by its own address').toEqual([])
  })
})
