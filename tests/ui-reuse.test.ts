// The reuse ratchet (docs/UI-KIT.md, "Actions and surfaces"): raw buttons, close and undo variants, actions drawn with several icons,
// hand-built overlays and inputs outside the kit only go down. The committed docs/ui-reuse-baseline.json is the baseline; this runs
// scripts/ui-reuse-audit.mjs --json on the sources. After a migration that lowers a number: node scripts/ui-reuse-audit.mjs, commit both files.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.resolve(__dirname, '..')
const baseline = JSON.parse(fs.readFileSync(path.join(root, 'docs/ui-reuse-baseline.json'), 'utf8')) as Record<string, number>
const report = JSON.parse(execFileSync('node', ['scripts/ui-reuse-audit.mjs', '--json'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 })) as { totals: Record<string, number>; undoVariants: Record<string, string[]> }
const now = report.totals

const RATCHET: Array<[string, string]> = [
  ['rawButtons', 'raw <button> or button-like role outside the kit: use Button, IconButton action, ActionButton, CloseButton or a Menu item'],
  ['closeVariants', 'different ways to draw a close or remove X: use CloseButton'],
  ['undoVariants', 'different ways to draw undo, redo, history or restore: use IconButton/ActionButton action'],
  ['actionsWithSeveralIcons', 'actions drawn with more than one icon: take the icon from components/ui/actions.ts'],
  ['handBuiltOverlays', 'menus, dialogs and popovers built by hand: use Menu, Panel, Popover or Dialog'],
  ['nonKitInputs', 'inputs, textareas and selects outside the kit: use Input, Textarea or Select'],
]

describe('UI reuse ratchet', () => {
  for (const [key, what] of RATCHET) {
    it(`${key} does not grow`, () => {
      expect(now[key], `${what}: ${now[key]} now, ${baseline[key]} in docs/ui-reuse-baseline.json`).toBeLessThanOrEqual(baseline[key])
    })
  }
  it('uses the standard row commands for undo and redo, with archive rollback in the menu', () => {
    for (const variant of ['undo: ActionButton Undo2', 'restore: MenuItem RotateCcw', 'redo: ActionButton Redo2']) {
      expect(report.undoVariants[variant]).toContainEqual(expect.stringMatching(/^components\/history\/actions\.tsx:\d+$/))
    }
  })
  it('every action of the registry is read', () => expect(now.registryActions).toBeGreaterThanOrEqual(48))
})
