// Both demos (the static one in the browser and the server one behind demo/router.mjs) open in the first of the browser's
// languages the app speaks; a language named outright comes first, and a browser that asks for none of them reads English.
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JavaScript, run by Node as it is
import { busyPage, endedPage, langOfHeader, noticePage, startPage } from '../demo/router-lib.mjs'
import { LANGS, demoPageLang } from '../lib/languages'

/** What a browser set to one language sends, for each the app speaks. */
const BROWSERS = { ru: 'ru-RU', en: 'en-GB', es: 'es-ES', ca: 'ca-ES', uk: 'uk-UA', de: 'de-DE', fr: 'fr-FR', it: 'it-IT', 'pt-BR': 'pt-BR', pl: 'pl-PL' } as const

describe('the language a demo opens in', () => {
  it('covers every language of the interface', () => {
    expect(Object.keys(BROWSERS).sort()).toEqual([...LANGS].sort())
  })

  it.each(Object.entries(BROWSERS))('is %s for a browser that asks for %s', (lang, tag) => {
    expect(demoPageLang('', [tag, lang])).toBe(lang)
    expect(langOfHeader(`${tag},${tag.split('-')[0]};q=0.9,en;q=0.8`)).toBe(lang)
  })

  it.each([['pt-PT', 'pt-BR'], ['uk-UA', 'uk'], ['de-AT', 'de'], ['zh-CN', 'en'], ['', 'en']])('reads %s as %s', (tag, lang) => {
    expect(demoPageLang('', tag ? [tag] : [])).toBe(lang)
    expect(langOfHeader(tag)).toBe(lang)
  })

  it('takes the first language of the list that the app speaks', () => {
    expect(demoPageLang('', ['zh-CN', 'pl', 'de'])).toBe('pl')
    expect(langOfHeader('zh-CN,pl;q=0.9,de;q=0.8')).toBe('pl')
  })

  it('puts ?lang= before the browser, and passes over a language it does not speak', () => {
    expect(demoPageLang('?lang=fr', ['ru-RU'])).toBe('fr')
    expect(demoPageLang('?lang=xx', ['ru-RU'])).toBe('ru')
    expect(demoPageLang('?lang=nl', ['nl-NL'])).toBe('en')
  })

  it.each(LANGS)('the server demo has its own pages in %s', (lang) => {
    for (const page of [startPage(lang), busyPage(lang, 3), endedPage(lang), noticePage(lang, 'starting'), noticePage(lang, 'already', undefined, 2)]) {
      expect(page).toContain(`<html lang="${lang}">`)
      expect(page).not.toContain('undefined')
    }
    if (lang !== 'en') expect(startPage(lang)).not.toContain('Start the demo')
  })
})
