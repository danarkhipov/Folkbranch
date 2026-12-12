// The ratchet of the module structure (docs/MODULARITY.md, docs/MODULES.md): copied code, import cycles, files over 600
// lines and imports across the module boundaries only go down. The committed docs/modularity-baseline.json is the
// baseline; this runs scripts/audit-modules.mjs --json and fails when a number is higher. A change that lowers one
// updates the baseline in the same commit:
//   node scripts/audit-modules.mjs --baseline
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.resolve(__dirname, '..')
const baseline = JSON.parse(fs.readFileSync(path.join(root, 'docs/modularity-baseline.json'), 'utf8')).totals as Record<string, number>
const report = JSON.parse(execFileSync('node', ['scripts/audit-modules.mjs', '--json'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }))
const now = report.totals as Record<string, number | null>

const RATCHET: Array<[string, string]> = [
  ['duplicatedPercent', 'share of lines in copied blocks (jscpd, 3+ lines and 40+ tokens): move the shared part into one function (docs/MODULES.md, "Where shared logic goes")'],
  ['importCycles', 'groups of files that import each other: move what both need into a third file'],
  ['filesOver600', 'files over 600 lines: split out hooks, parts or pure functions'],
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
        : key === 'layeringViolations' ? `\n${report.violations.map((v: { rule: string; from: string; to: string }) => `${v.rule}: ${v.from} -> ${v.to}`).join('\n')}`
          : key === 'filesOver600' ? `\n${report.largest.filter((x: { lines: number }) => x.lines > 600).map((x: { file: string; lines: number }) => `${x.file} ${x.lines}`).join('\n')}` : ''
      expect(now[key], `${what}: ${now[key]} now, ${baseline[key]} in docs/modularity-baseline.json. If you lowered it, run node scripts/audit-modules.mjs --baseline and commit the file.${detail}`).toBeLessThanOrEqual(baseline[key])
    })
  }
})
