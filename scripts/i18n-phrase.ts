// `pnpm i18n:phrase phrases.json`: adds new phrases to every language at once, so a phrase is written in one file and not
// opened in nine. The file is {"English phrase": {"ru": "…", "de": "…", …}}; every listed language needs a line, with the
// same {placeholders} and «quotes» as the English. Nothing is written unless everything passes; `pnpm i18n:check` after.
// A plural form or a context variant ("{count} years_one", "Deceased_female") is a phrase like any other.
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { LANGS, SOURCE_LANG } from '../lib/languages'
import { localesDir, PLURAL_SUFFIX, quotes, readTable, slots, type Table } from './i18n-lib'

export type Phrases = Record<string, Record<string, string>>

/** What stops the phrases from being added: a missing language, a lost placeholder or quote, a phrase already there. */
export function phraseProblems(phrases: Phrases, languages: string[], tables: Record<string, Table>): string[] {
  const problems: string[] = []
  for (const [phrase, lines] of Object.entries(phrases)) {
    const source = phrase.replace(PLURAL_SUFFIX, '')
    for (const lang of Object.keys(lines)) if (!languages.includes(lang)) problems.push(`"${phrase}": ${lang} is not a listed language`)
    for (const lang of languages) {
      const line = lines[lang]
      if (!line?.trim()) problems.push(`"${phrase}": no ${lang} line`)
      else if (slots(source).join() !== slots(line).join()) problems.push(`"${phrase}": ${lang} changes the placeholders ${slots(source).join(' ') || '–'}`)
      else if (quotes(source) > 0 && quotes(source) !== quotes(line)) problems.push(`"${phrase}": ${lang} loses the «quotes»`)
      else if (tables[lang]?.[phrase] !== undefined && tables[lang][phrase] !== line) problems.push(`"${phrase}": ${lang} already has another line; change it in locales/${lang}.json`)
    }
  }
  return problems
}

if (process.argv[1]?.endsWith('i18n-phrase.ts')) {
  const file = process.argv[2]
  if (!file) { console.error('Usage: pnpm i18n:phrase phrases.json  ({"English phrase": {"ru": "…", "de": "…"}})'); process.exit(1) }
  const phrases = JSON.parse(readFileSync(file, 'utf8')) as Phrases
  const languages: string[] = LANGS.filter((l) => l !== SOURCE_LANG)
  const tables = Object.fromEntries(languages.map((l) => [l, readTable(l)]))
  const problems = phraseProblems(phrases, languages, tables)
  if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
  for (const lang of languages) {
    const table = tables[lang]
    for (const [phrase, lines] of Object.entries(phrases)) table[phrase] = lines[lang]
    writeFileSync(path.join(localesDir, `${lang}.json`), JSON.stringify(table, null, 2) + '\n')
  }
  console.log(`Added ${Object.keys(phrases).length} phrase(s) to ${languages.join(', ')}. Now: pnpm i18n:check`)
}
