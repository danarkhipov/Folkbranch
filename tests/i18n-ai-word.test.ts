// The owner's word for artificial intelligence is "AI" in every language of the interface: never the local abbreviation.
// Only the abbreviation is refused, as a whole word in capitals: "Alicia", "Italia", "Kiel", "Si" and a name stay what they are.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { LANGS } from '../lib/languages'
import { readTable } from '../scripts/i18n-lib'

/** The abbreviations of "artificial intelligence" as each language would write them. */
const LOCAL: Record<string, string[]> = { ru: ['ИИ'], uk: ['ШІ'], es: ['IA'], ca: ['IA'], fr: ['IA'], it: ['IA'], 'pt-BR': ['IA'], de: ['KI'], pl: ['SI'] }

/** A whole word in capitals: no letter or digit on either side. "KI-Assistent" and "d'IA" are caught, "SIE" and "MARIA" are not. */
const banned = (lang: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${LOCAL[lang].join('|')})(?![\\p{L}\\p{N}])`, 'u')

/** Every file that holds words a person reads, apart from the locale files: the pairs kept beside the code and the demo family. */
const WRITTEN = ['lib/agent/labels.ts', 'lib/gedcom-read.ts', 'lib/demo-data/demo-text-a.ts', 'lib/demo-data/demo-text-b.ts', 'lib/demo-data/demo-text-c.ts', 'lib/demo-data/demo-text-stories.ts']

/** The release notes still to be published, one file per language: the site's pages are made from the published ones. */
const NOTES = readdirSync(path.resolve(__dirname, '..', 'docs/releases')).filter((version) => version !== '1.12.0').flatMap((version) => Object.keys(LOCAL).map((lang) => ({ lang, file: `docs/releases/${version}/${lang}.md` })))

describe('"AI" in every language', () => {
  it('has a rule for every language but English', () => {
    expect(Object.keys(LOCAL).sort()).toEqual(LANGS.filter((l) => l !== 'en').sort())
  })

  it('writes "AI", never ИИ, ШІ, IA, KI or SI, in any phrase', () => {
    const found = Object.keys(LOCAL).flatMap((lang) => Object.entries(readTable(lang)).filter(([, line]) => banned(lang).test(line)).map(([key, line]) => `${lang} "${key}": ${line}`))
    expect(found).toEqual([])
  })

  it('writes it in the words kept outside locales/ too', () => {
    const anyLanguage = /(?<![\p{L}\p{N}])(?:ИИ|ШІ|IA|KI)(?![\p{L}\p{N}])/u
    const found = WRITTEN.filter((file) => anyLanguage.test(readFileSync(path.resolve(__dirname, '..', file), 'utf8')))
    expect(found).toEqual([])
  })

  it('writes it in the translated release notes', () => {
    const found = NOTES.filter(({ lang, file }) => { try { return banned(lang).test(readFileSync(path.resolve(__dirname, '..', file), 'utf8')) } catch { return false } }).map(({ file }) => file)
    expect(found).toEqual([])
  })

  it('leaves ordinary words and names alone', () => {
    for (const [lang, line] of [['es', 'Alicia y la biografía'], ['it', 'ITALIA, la famiglia di Lucia'], ['de', 'Die Kinder aus Kiel, KINDER'], ['pl', 'Siostra, SIERPIEŃ, Si'], ['fr', 'Alice AI'], ['ru', 'Марии и ИИИ'], ['uk', 'ШІСТЬ']] as const) expect(banned(lang).test(line), line).toBe(false)
    for (const [lang, line] of [['es', 'de IA.'], ['fr', 'l’IA'], ['de', 'KI-Assistent'], ['uk', 'ШІ-асистент'], ['ru', 'сервису ИИ']] as const) expect(banned(lang).test(line), line).toBe(true)
  })
})
