// The ratchet of the UI kit (docs/UI-KIT.md): the number of raw controls and of one-off looks only goes down. The committed
// docs/ui-inventory.json is the baseline; this runs scripts/ui-inventory.mjs --json on the sources and fails when a count is
// higher than the baseline. A migration that lowers a count updates the baseline in the same commit:
//   node scripts/ui-inventory.mjs      (writes docs/ui-inventory.json)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.resolve(__dirname, '..')
const baseline = JSON.parse(fs.readFileSync(path.join(root, 'docs/ui-inventory.json'), 'utf8')).totals as Record<string, number>
const now = JSON.parse(execFileSync('node', ['scripts/ui-inventory.mjs', '--json'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 })).totals as Record<string, number>

// What may not grow: how many raw controls stand outside components/ui, how many different looks of a button, a chip, a class
// signature and how many forced `!important` the stylesheet needs.
const RATCHET: Array<[string, string]> = [
  ['rawControlsOutsideKit', 'raw <button>, <input>, <textarea>, <details> outside components/ui: use the kit (Button, IconButton, Chip, Input...)'],
  ['rawButtons', 'raw <button> elements'],
  ['rawButtonFlavours', 'different kinds of raw button'],
  ['buttonLooks', 'different looks of a button outside the kit'],
  ['chipPillLooks', 'different looks of a chip or pill'],
  ['distinctClassSignaturesAllJobs', 'one-off class families (distinct visual class signatures)'],
  ['cssImportant', '`!important` in app/globals.css'],
]

describe('UI kit ratchet', () => {
  it('has a baseline with every ratcheted number', () => {
    for (const [k] of RATCHET) expect(typeof baseline[k], `docs/ui-inventory.json lacks totals.${k}: run node scripts/ui-inventory.mjs`).toBe('number')
  })
  for (const [key, what] of RATCHET) {
    it(`${key} does not grow`, () => {
      expect(now[key], `${what}: ${now[key]} now, ${baseline[key]} in docs/ui-inventory.json. Use the kit component instead; if you removed some, run node scripts/ui-inventory.mjs and commit the file.`).toBeLessThanOrEqual(baseline[key])
    })
  }
})
