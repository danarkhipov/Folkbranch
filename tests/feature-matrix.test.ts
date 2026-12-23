import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// A guard for the release stack: every feature the owner asked for has its code and its browser check in the tree, and every
// browser check is registered to run. When a feature is lost in a rebase, a restack or a revert, this names it.
const root = path.resolve(__dirname, '..')
const FEATURES: [string, string[]][] = [
  ['genogram: markers, ties, tab, legend, marker list', ['lib/genogram-catalogue.ts', 'components/genogram-ties.tsx', 'components/genogram.tsx', 'components/legend-panel.tsx', 'components/marker-list.tsx']],
  ['fit everyone, date format, link panel, one toast, card rows', ['lib/graph/fit.ts', 'lib/dates-format.ts', 'components/link-panel.tsx', 'components/ui/toast.tsx', 'components/ui/card-row.tsx']],
  ['docked AI chat and its on/off setting', ['components/assistant-dock.ts', 'lib/assistant-pref.ts', 'tests/ui/assistant-dock.mjs', 'tests/ui/assistant-toggle.mjs']],
  ['pages: crumbs, links, single root, @ mentions, side menu, marks', ['components/page-crumbs.tsx', 'lib/page-root.ts', 'tests/page-mentions.test.ts', 'components/editor-first-line.ts', 'tests/ui/pages-root.mjs', 'tests/ui/pages-ux.mjs', 'tests/ui/mention-pages.mjs']],
  ['one icon set and its migration', ['lib/icons.ts', 'components/page-icon.tsx', 'components/editor-icons.tsx', 'tests/migration-published-versions.test.ts', 'docs/ICONS.md']],
  ['saving: queue, sync engine, shared editing, update safety, indicator', ['lib/save-queue.ts', 'lib/sync/engine.ts', 'lib/sync-server/doc-store.ts', 'lib/sync/version.ts', 'components/update-banner.tsx', 'lib/sync/indicator.ts', 'tests/ui/editor-save.mjs', 'tests/ui/sync-collab.mjs', 'tests/ui/update-safety.mjs', 'tests/ui/save-indicator.mjs']],
  ['About card, one legend, print key, overview', ['components/about-popover.tsx', 'lib/legend-symbols.ts', 'lib/chart-svg.ts', 'components/family-overview.tsx', 'tests/ui/legend-one.mjs', 'tests/ui/print-legend.mjs']],
  ['dates: guard and compact input', ['lib/ops/date-range.ts', 'lib/date-segments.ts', 'components/ui/date-input.tsx', 'tests/ui/fields-look.mjs']],
  ['UI kit and modularity guards', ['lib/ui-tokens.ts', 'components/ui/button.tsx', 'components/ui/chip.tsx', 'components/ui/field.tsx', 'tests/ui-inventory.test.ts', 'tests/modularity.test.ts', 'docs/MODULES.md']],
  ['migrations and agents docs', ['docs/MIGRATIONS.md', 'docs/EDITOR-SAVE.md', 'docs/UPDATE-SAFETY.md', 'docs/AGENT-COVERAGE.md']],
]

describe('the owner\'s features are all in the tree', () => {
  for (const [name, files] of FEATURES) {
    it(name, () => {
      const missing = files.filter((f) => !existsSync(path.join(root, f)))
      expect(missing, `missing: ${missing.join(', ')}`).toEqual([])
    })
  }
})

describe('browser checks', () => {
  it('every check file is registered to run', () => {
    const registry = readFileSync(path.join(root, 'tests/ui/checks.mjs'), 'utf8')
    const helpers = new Set(['lib.mjs', 'serve.mjs', 'checks.mjs', 'browser-guard.mjs', 'geo.mjs', 'ink.mjs', 'model-stub.mjs', 'perf-lib.mjs', 'print-window.mjs', 'shift-probe.mjs'])
    const loose = readdirSync(path.join(root, 'tests/ui')).filter((f) => f.endsWith('.mjs') && !helpers.has(f) && !registry.includes(`tests/ui/${f}`))
    expect(loose, `not registered in tests/ui/checks.mjs: ${loose.join(', ')}`).toEqual([])
  })
})
