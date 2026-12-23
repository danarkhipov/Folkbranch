// Every emoji a released version could offer, show or write as a page icon must come over as a SPECIFIC Lucide icon, not the
// fallback. tests/fixtures/old-icons/<tag>.json holds, per tag, the picker's list, what an empty page showed, and the icons the
// demo family wrote (scripts/make-old-icons-fixture.mjs takes them from the tag's own code).
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { lucideName } from '../lib/icon-search'
import { DEFAULT_PAGE_ICON, emojiTargets, iconFellBack, normalizeIcon } from '../lib/icons'

const dir = path.join(__dirname, 'fixtures/old-icons')
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
interface Old { tag: string; picker: string[]; shownWhenEmpty: string; demo: string[] }
const olds = files.map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as Old)

/**
 * Old values that have no better meaning than "a page". Each is a deliberate choice, not a gap: a document sheet IS the default
 * icon. Anything else landing on the fallback fails the test below. Keep this short.
 */
const NO_BETTER_MATCH = new Set<string>(['📄'])

describe('the icons old versions could store', () => {
  it('are kept for every tag from v0.1.0 (the first with pages) to v1.9.0', () => {
    expect(olds.map((o) => o.tag)).toContain('v0.1.0')
    expect(olds.map((o) => o.tag)).toContain('v1.9.0')
    for (const o of olds) expect(o.picker, o.tag).toHaveLength(12)
  })

  it.each(olds.map((o) => [o.tag, o] as const))('%s: every emoji of the picker, the empty page and the demo maps to a meaningful icon', (_t, o) => {
    for (const e of [...o.picker, o.shownWhenEmpty, ...o.demo]) {
      const n = normalizeIcon(e)
      expect(n, e).toMatch(/^lucide:[a-z0-9-]+$/)
      expect(lucideName(n.slice(7)), `${e} -> ${n}`).toBeDefined()
      if (!NO_BETTER_MATCH.has(e)) expect(n, `${e} fell to the fallback`).not.toBe(`lucide:${DEFAULT_PAGE_ICON}`)
      expect(iconFellBack(e), e).toBe(false)
    }
  })

  it('each reads the same with or without its variation selector, a skin tone or a joiner added', () => {
    const all = new Set(olds.flatMap((o) => [...o.picker, ...o.demo]))
    for (const e of all) {
      const bare = e.replace(/️/g, '')
      expect(normalizeIcon(bare), e).toBe(normalizeIcon(e))
      expect(normalizeIcon(`${bare}️`), e).toBe(normalizeIcon(e))
      expect(normalizeIcon(`${bare}\u{1F3FD}`), e).toBe(normalizeIcon(e))
      expect(normalizeIcon(`  ${e}  `), e).toBe(normalizeIcon(e))
    }
  })

  it('several people in one emoji, and a flag, read as users and a flag', () => {
    expect(normalizeIcon('👨‍👩‍👧‍👦')).toBe('lucide:users')
    expect(normalizeIcon('🇷🇺')).toBe('lucide:flag')
    expect(normalizeIcon('🏳️‍🌈')).toBe('lucide:flag')
  })

  it('what is no emoji, or no known emoji, is the fallback and says so', () => {
    for (const v of ['🦄', '<b>x</b>', 'plain text', 'x'.repeat(100), 'lucide:not-a-real-icon-name']) {
      expect(normalizeIcon(v), v).toBe(`lucide:${DEFAULT_PAGE_ICON}`)
      expect(iconFellBack(v), v).toBe(true)
    }
    expect(normalizeIcon('')).toBe('')
    expect(normalizeIcon(null)).toBe('')
  })
})

describe('the emoji table', () => {
  const installed = (name: string) => fs.existsSync(path.join(__dirname, '../node_modules/lucide-react/dist/esm/icons', `${name}.mjs`))
  it('answers only with names that exist in the installed Lucide', () => {
    const targets = emojiTargets()
    expect(targets.length).toBeGreaterThan(50)
    for (const t of targets) {
      expect(lucideName(t), t).toBe(t)
      expect(installed(t), `${t} is not in lucide-react`).toBe(true)
    }
  })
})
