import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error a plain .mjs script
import { build, inline, parseChangelog } from '../scripts/gen-landing-changelog.mjs'

describe('the website changelog, generated from CHANGELOG.md', () => {
  it('reads released sections only, with their groups, wrapped lines and intro', () => {
    const md = '# Changelog\n\n## Unreleased\n\n### Added\n\n- draft\n\n## 1.10.0 - 2026-12-09\n\nIntro line\nsecond.\n\n### Added\n\n- **One.** First,\n  wrapped.\n- Two.\n\n### Fixed\n\n- Three.\n\n## 1.9.0 - 2026-12-01\n\n### Fixed\n\n- Old.\n'
    const s = parseChangelog(md)
    expect(s.map((x: { version: string }) => x.version)).toEqual(['1.10.0', '1.9.0'])
    expect(s[0].intro).toEqual(['Intro line second.'])
    expect(s[0].groups[0]).toEqual({ name: 'Added', items: ['**One.** First, wrapped.', 'Two.'] })
  })
  it('escapes HTML and links only https addresses', () => {
    expect(inline('a <b> & `c<d>` **bold** [x](https://e.test/p?a=1&b=2) [y](javascript:alert(1))')).toBe('a &lt;b&gt; &amp; <code>c&lt;d&gt;</code> <strong>bold</strong> <a href="https://e.test/p?a=1&amp;b=2">x</a> [y](javascript:alert(1))')
  })
  it('is up to date on disk: the pages, the sitemap and version.json match CHANGELOG.md', () => {
    for (const [file, text] of Object.entries(build() as Record<string, string>)) expect(readFileSync(`landing/site/${file}`, 'utf8'), file).toBe(text)
    const latest = parseChangelog(readFileSync('CHANGELOG.md', 'utf8'))[0]
    expect(JSON.parse(readFileSync('landing/site/version.json', 'utf8'))).toMatchObject({ version: latest.version, released: latest.date })
  })
  it('publishes one localized highlight and a matching GitHub release link per version', () => {
    const releases = parseChangelog(readFileSync('CHANGELOG.md', 'utf8'))
    const pictures = new Map<string, string>()
    for (const lang of ['', 'ru/', 'es/', 'ca/']) {
      const html = readFileSync(`landing/site/${lang}changelog/index.html`, 'utf8')
      const cards = [...html.matchAll(/<section class="release"[^>]*>([\s\S]*?)<\/section>/g)]
      expect(cards.length).toBe(releases.length)
      cards.forEach(([, card], i) => {
        expect(card).toContain(`/releases/tag/v${releases[i].version}"`)
        expect(card).toContain(`datetime="${releases[i].date}"`)
        const drawing = card.match(/<svg class="drawing"[^>]*>[\s\S]*?<\/svg>/)?.[0]
        expect(drawing).toBeTruthy()
        expect(drawing).not.toMatch(/<text|foreignObject|[а-яё]/i)
        const images = [...drawing!.matchAll(/<image [^>]*href="([^"]+)"/g)].map(m => m[1])
        expect(images).toEqual(releases[i].version === '1.1.0' ? ['/assets/logo.svg'] : [])
        expect(card).toMatch(/<div class="when"><a [^>]*><svg [^>]*><path d="[^"]+"/)
        const version = releases[i].version
        if (version === '1.12.0' || version === '1.13.0') {
          const notes = readFileSync(`docs/releases/${version}/${lang.slice(0, -1) || 'en'}.md`, 'utf8')
          const headings = [...notes.matchAll(/^### (.+)$/gm)].slice(0, 3).map(m => m[1])
          expect([...card.matchAll(/<h3>(.+)<\/h3>/g)].map(m => m[1])).toEqual(headings)
        }
        if (version === '1.12.0') expect(card).toContain('<code>dpolyakov</code>')
        if (lang === '') pictures.set(version, drawing!)
        else expect(drawing, version).toBe(pictures.get(version))
        expect(card).toMatch(lang === 'ru/' ? /<h2>[^<]*[а-я]/ : /<h2>[A-ZÁÉÍÓÚÑ¿¡][^<]+<\/h2>/)
        expect(card).toMatch(/<p>[^<]{20,}<\/p>/)
      })
    }
    expect(new Set(pictures.values()).size).toBe(releases.length)
  })
  it('lets the browser read version.json from another origin', () => {
    expect(readFileSync('landing/nginx.conf', 'utf8')).toMatch(/location = \/version\.json \{[^}]*Access-Control-Allow-Origin "\*"/)
  })
})
