import { readFileSync } from 'node:fs'
import { LANG_NAMES } from '../lib/languages'
import { describe, expect, it } from 'vitest'
// @ts-expect-error a plain script with no types
import { buildNotes, parseSection, releaseDate, sectionOf } from '../scripts/release-notes.mjs'

const changelog = `# Changelog

## Unreleased

## 2.1.0 - 2026-01-02

Opening for people who do not read changelogs.

### Highlights

- **One thing.** What it does for you.

### Fixed

- A bug.

### Added

- A feature.

## 2.0.0 - 2025-12-01

Old.
`

describe('release notes', () => {
  it('places the 1.12.0 image from the release tag before the opening', () => {
    const notes = buildNotes({ version: '1.12.0', section: 'Opening' })
    expect(notes).toContain('# Folkbranch 1.12.0\n\n![The Folkbranch family tree on a laptop and a phone](https://raw.githubusercontent.com/danarkhipov/Folkbranch/v1.12.0/docs/images/release-1.12.0.png)\n\n> Opening')
  })

  it('links to a release document for each public translation', () => {
    const notes = buildNotes({ version: '1.12.0', section: 'Opening' })
    for (const [lang, name] of Object.entries(LANG_NAMES)) {
      if (lang === 'en') continue
      const file = `docs/releases/1.12.0/${lang}.md`
      expect(notes).toContain(`[${name}](https://github.com/danarkhipov/Folkbranch/blob/v1.12.0/${file})`)
      expect(readFileSync(file, 'utf8')).toContain('GEDCOM')
    }
    expect(notes).not.toContain('/xx.md')
  })

  it('matches a release heading literally', () => {
    expect(releaseDate(changelog, '2.1.0')).toBe('2026-01-02')
    expect(releaseDate(changelog, '2.1.*')).toBeUndefined()
  })
  it('take exactly one version section and split it into its parts', () => {
    const section = sectionOf(changelog, '2.1.0')
    expect(section).not.toContain('Old.')
    const { intro, blocks } = parseSection(section)
    expect(intro).toBe('Opening for people who do not read changelogs.')
    expect([...blocks.keys()]).toEqual(['Highlights', 'Fixed', 'Added'])
    expect(() => sectionOf(changelog, '9.9.9')).toThrow(/no section/)
  })

  it('lead with the opening and highlights, then upgrading, then the groups in a fixed order, then pull requests', () => {
    const text = buildNotes({
      version: '2.1.0', date: '2026-01-02', section: sectionOf(changelog, '2.1.0'),
      prs: [{ number: 9, title: 'second', author: 'bob' }, { number: 3, title: 'first', author: 'ann' }],
      contributors: [{ login: 'ann' }, { login: 'bob', first: true }], compare: 'https://example.test/compare/v2.0.0...v2.1.0',
    })
    const at = (s: string) => text.indexOf(s)
    expect(text.startsWith('# Folkbranch 2.1.0 · 2026-01-02\n\n> Opening')).toBe(true)
    const order = ['What is new for you', 'Upgrading', 'Everything that changed', '### ✨ Added', '### 🐛 Fixed', 'Merged pull requests', 'Contributors', 'Full changelog'].map(at)
    expect(order.every((n) => n >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((x, y) => x - y))
    expect(text.indexOf('#3 first by @ann')).toBeLessThan(text.indexOf('#9 second by @bob'))
    expect(text).toContain('@bob (first contribution)')
    expect(text).toContain('**Full changelog**: https://example.test/compare/v2.0.0...v2.1.0')
  })

  it('leave out the parts a release has nothing for, and still say how to upgrade', () => {
    const text = buildNotes({ version: '2.0.0', section: 'Old.\n\n### Fixed\n\n- x' })
    expect(text).not.toMatch(/What is new|Merged pull requests|Contributors|Full changelog/)
    expect(text).toContain('Upgrading')
  })
})

describe('the notes of 1.13.0', () => {
  it('tell those who exported GEDCOM with 1.10.0–1.12.0 to export again', () => {
    const upgrading = readFileSync('CHANGELOG.md', 'utf8').split('## 1.13.0 ')[1].split('### Upgrading')[1].split('###')[0]
    expect(upgrading).toMatch(/GEDCOM file with 1\.10\.0, 1\.11\.0 or 1\.12\.0, export it again/)
  })
})
