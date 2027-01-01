// The one icon vocabulary: Lucide. Whatever a page's icon field holds (an emoji written by an older version, a name, nothing, garbage)
// reads as a Lucide icon, and no emoji is ever the answer.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { findIcons, knownIcon } from '../lib/icon-search'
import { DEFAULT_PAGE_ICON, emojiToLucide, iconName, normalizeIcon, PAGE_ICON_CHOICES } from '../lib/icons'
import { TEXTS } from '../lib/demo-data/demo-text'

const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u
const DEFAULT = `lucide:${DEFAULT_PAGE_ICON}`

// Every emoji the repository's own pages and the old picker used, before this change.
const OLD_PICKER = ['📖', '🎖️', '✉️', '📜', '🏠', '📷', '🎓', '⚓', '🌾', '🛠️', '❤️', '🗺️', '📄']
const OLD_DEMO = ['🧵', '⚓', '📚', '🪚', '🔧', '🩺', '🏭', '🎖️', '✉️', '🪵', '🧳', '🛠️', '🕯️', '📔', '🏠', '🎒', '✂️', '⚡', '🪡', '🪑', '🧾', '🧺', '🧸', '🧶', '🧮', '🧪', '🤝', '🛞', '🛒', '🛍️', '🚢', '🚉', '🕊️', '🔩', '🔨', '🔑', '📷', '📮', '📨', '📦', '📞', '📖', '📓', '📒', '📎', '💊', '🏪', '🏦', '🏛️', '🎼', '🎩', '🎓', '🍲', '🍎', '🌼', '🌲', '⚙️', '⌨️', '📝', '🪡']

describe('normalizeIcon', () => {
  it.each([...new Set([...OLD_PICKER, ...OLD_DEMO])])('reads %s as a Lucide icon that exists', (emoji) => {
    const out = normalizeIcon(emoji)
    expect(out, emoji).toMatch(/^lucide:[a-z0-9-]+$/)
    expect(knownIcon(out.slice(7)), `${emoji} -> ${out}`).toBe(true)
    expect(EMOJI.test(out)).toBe(false)
  })

  it('maps the old picker to what it meant', () => {
    expect(normalizeIcon('📖')).toBe('lucide:book-open')
    expect(normalizeIcon('🎖️')).toBe('lucide:medal')
    expect(normalizeIcon('🧵')).toBe('lucide:spool')
    expect(normalizeIcon('📄')).toBe('lucide:file-text')
  })

  it('sees the same emoji with or without a variation selector, and with any skin tone', () => {
    expect(normalizeIcon('🎖')).toBe(normalizeIcon('🎖️'))
    expect(normalizeIcon('✉')).toBe(normalizeIcon('✉️'))
    expect(normalizeIcon('👶🏽')).toBe('lucide:baby')
    expect(normalizeIcon('🤝🏿')).toBe('lucide:handshake')
  })

  it('reads joined and flag sequences as one thing, never as several', () => {
    expect(normalizeIcon('👨‍👩‍👧')).toBe('lucide:users')
    expect(normalizeIcon('👨‍👩‍👧‍👦')).toBe('lucide:users')
    expect(normalizeIcon('🇷🇺')).toBe('lucide:flag')
    expect(normalizeIcon('1️⃣')).toBe(DEFAULT)
  })

  it('takes an unknown emoji for the default page icon', () => {
    expect(normalizeIcon('🦄')).toBe(DEFAULT)
    expect(normalizeIcon('🫠')).toBe(DEFAULT)
  })

  it('leaves a Lucide icon as it is, takes a bare name, and brings an older name to its current one', () => {
    expect(normalizeIcon('lucide:scroll-text')).toBe('lucide:scroll-text')
    expect(normalizeIcon('scroll-text')).toBe('lucide:scroll-text')
    expect(normalizeIcon('  lucide:Scroll-Text ')).toBe('lucide:scroll-text')
    expect(normalizeIcon('lucide:alert-circle')).toBe('lucide:circle-exclamation-point')
    expect(normalizeIcon(normalizeIcon('lucide:medal'))).toBe('lucide:medal')
  })

  it('keeps no icon as no icon, and anything else it cannot read as the default', () => {
    for (const none of ['', '   ', null, undefined]) expect(normalizeIcon(none)).toBe('')
    for (const junk of [42, {}, [], true]) expect(normalizeIcon(junk)).toBe('')
    for (const junk of ['lucide:', 'lucide:no-such-icon', 'no such icon', 'abc', '???', 'x'.repeat(5000), '🧵'.repeat(100), '\0', '‮', 'lucide:' + 'a'.repeat(5000)]) {
      expect(normalizeIcon(junk), junk.slice(0, 20)).toBe(DEFAULT)
    }
  })

  it('never lets markup through', () => {
    for (const s of ['<script>alert(1)</script>', '"><img src=x onerror=alert(1)>', 'lucide:<svg onload=1>', "javascript:alert('x')", '</span><b>', '{{7*7}}', "'; drop table pages; --", 'url(javascript:1)']) {
      expect(normalizeIcon(s), s).toMatch(/^lucide:[a-z0-9-]+$/)
      expect(iconName(s), s).toMatch(/^[a-z0-9-]+$/)
    }
  })

  it('is stable: what it returns, it returns again', () => {
    for (const e of [...OLD_PICKER, ...OLD_DEMO, '🦄', 'junk', '']) expect(normalizeIcon(normalizeIcon(e))).toBe(normalizeIcon(e))
  })

  it('draws the default when there is no icon', () => {
    expect(iconName('')).toBe(DEFAULT_PAGE_ICON)
    expect(iconName(undefined)).toBe(DEFAULT_PAGE_ICON)
  })
})

describe('emojiToLucide', () => {
  it('knows text from emoji', () => {
    expect(emojiToLucide('hello')).toBeUndefined()
    expect(emojiToLucide('')).toBeUndefined()
    expect(emojiToLucide('📖')).toBe('book-open')
  })
})

describe('the icons offered for pages', () => {
  it('are all Lucide icons, and the picker finds them by their words', () => {
    expect(PAGE_ICON_CHOICES.length).toBeGreaterThanOrEqual(150)
    expect(PAGE_ICON_CHOICES.length).toBeLessThanOrEqual(250)
    for (const n of PAGE_ICON_CHOICES) expect(knownIcon(n), n).toBe(true)
    expect(new Set(PAGE_ICON_CHOICES).size).toBe(PAGE_ICON_CHOICES.length)
    for (const must of ['file-text', 'scroll-text', 'spool', 'medal', 'flag', 'graduation-cap', 'briefcase', 'house', 'heart', 'baby', 'church', 'plane', 'ship', 'map-pin', 'camera', 'palette', 'wheat', 'hammer', 'stethoscope']) {
      expect(PAGE_ICON_CHOICES, must).toContain(must)
    }
    expect(findIcons('медал', 20, 'ru').names).toContain('medal')
  })

  it('include the generated component set, one for one', () => {
    const set = readFileSync(path.resolve('components/page-icon-set.ts'), 'utf8')
    for (const n of PAGE_ICON_CHOICES) expect(set, n).toContain(`"${n}":`)
  })
})

describe('the demo family', () => {
  it('writes every page icon in the stored Lucide form', () => {
    const all = Object.values(TEXTS).flatMap((t) => t.pages.map((p) => p.icon))
    expect(all.length).toBeGreaterThan(20)
    for (const icon of all) expect(normalizeIcon(icon), icon).toBe(icon)
    expect(all.some((i) => i === DEFAULT)).toBe(false)
  })
})

// The guard: no emoji drawn anywhere in the app's own screens or words.
// Text symbols that are not emoji (arrows, the genders, ornaments the genogram prints) are allowed one by one.
describe('no emoji in the app', () => {
  const TEXT_SYMBOLS = new Set([...'↔↕↖↗↘↙↩↪▶◀▪▫♂♀♡♛♥❦❧☮⚭⚮✎✓✗†‡∞⌂©®™'.split('')])
  const find = (s: string) => [...s].filter((c) => (EMOJI.test(c)) && !TEXT_SYMBOLS.has(c))
  // Comments are for the people who read the code; only what is shown or stored counts. A catalogue entry's `glyph` is a
  // one-letter text hint that is never drawn (the badge is its Lucide icon), so it is not an icon either.
  const code = (s: string) => s.replace(/glyph: "[^"]*"/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
  const walk = (dir: string, ext: RegExp): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    return e.isDirectory() ? walk(p, ext) : ext.test(e.name) ? [p] : []
  })
  // lib/icons.ts is the mapping from the emoji older versions stored; that is its whole job.
  const ALLOWED = new Set(['lib/icons.ts'])

  it('components and lib draw none', () => {
    const files = [...walk('components', /\.tsx?$/), ...walk('lib', /\.tsx?$/), ...walk('app', /\.tsx?$/)].filter((f) => !ALLOWED.has(f))
    const found = files.flatMap((f) => find(code(readFileSync(f, 'utf8'))).map((c) => `${f}: ${c} U+${c.codePointAt(0)!.toString(16)}`))
    expect(found).toEqual([])
  })

  it('no language file has one in its words', () => {
    const found = walk('locales', /\.json$/).flatMap((f) => find(readFileSync(f, 'utf8')).map((c) => `${f}: ${c}`))
    expect(found).toEqual([])
  })

  it('the guard itself sees an emoji and lets a plain arrow be', () => {
    expect(find('a 📍 b ⚠ c 🧵')).toEqual(['📍', '⚠', '🧵'])
    expect(find('a → b ↔ c © ™ ✓ ♂ ♀ †')).toEqual([])
  })
})
