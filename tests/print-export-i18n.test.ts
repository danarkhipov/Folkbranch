// What a printed or exported chart says, in every language: the words come from the page's language, never from a fixed
// English (or Russian) phrase; and a close-up of the preview is the same drawing seen through a window.
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cardText } from '../lib/chart-style'
import { chartToImage, type ImageInput } from '../lib/chart-image'
import { chartToSheets, sheetsBox } from '../lib/chart-paper'
import { pictureCardsIn, sheetCardsIn } from '../lib/export/view-cards'
import { LANGS, langDef } from '../lib/languages'
import { layoutFamily } from '../lib/graph/layout'
import { planOneSheet } from '../lib/graph/print-plan'
import type { Person } from '../lib/types'

vi.mock('../lib/print-fonts', () => ({ loadPrintFonts: async () => undefined, measureLegendText: () => 10 }))
afterEach(() => { vi.unstubAllGlobals() })
// A canvas in a test has no Path2D of its own.
class FakePath { d?: string; constructor(d?: string) { this.d = d } }
const withPaths = () => vi.stubGlobal('Path2D', FakePath)

const living = (id: string): Person => ({ id, givenName: 'Анна', surname: 'Орлова', maidenName: '', patronymic: '', sex: 'F', birthDate: '1990-03-09', birthYear: 1990, deathDate: '', deathYear: null, living: true } as unknown as Person)
const reads = (lang: string, archive: string) => vi.stubGlobal('document', { documentElement: { lang, dataset: { archiveLang: archive } } })
const locale = (lang: string) => JSON.parse(readFileSync(new URL(`../locales/${lang}.json`, import.meta.url), 'utf8')) as Record<string, string>

describe('the words on an exported page follow the language the page is read in', () => {
  for (const lang of LANGS.filter((l) => l !== 'xx')) {
    it(`${lang}: a living person's range ends in this language's word, whatever the archive's language is`, () => {
      reads(lang, lang === 'ru' ? 'en' : 'ru')
      const years = cardText(living('a'), 'Living', true).years
      expect(years.endsWith(langDef(lang).openEnd)).toBe(true)
      if (lang !== 'ru') expect(years).not.toContain('н. в.')
    })
    it.skipIf(lang === 'en')(`${lang}: the signature on the picture has a translation of its own`, () => {
      const words = locale(lang)
      expect(words['Made with Folkbranch']).toBeTruthy()
      expect(words['Made with Folkbranch']).not.toBe('Made with Folkbranch')
    })
  }
})

/** A canvas that writes down what is drawn on it. */
function recorder() {
  const calls: { op: string; args: unknown[] }[] = []
  const ctx = new Proxy({}, {
    get: (_t, op: string) => (op === 'measureText' ? () => ({ width: 10 }) : op === 'createPattern' ? () => null : (...args: unknown[]) => { calls.push({ op, args }) }),
    set: () => true,
  })
  const canvas = { width: 0, height: 0, getContext: () => ctx, toBlob: (cb: (b: Blob) => void) => cb(new Blob(['x'], { type: 'image/png' })) }
  return { canvas: canvas as unknown as HTMLCanvasElement, calls }
}
const family = () => layoutFamily({ persons: [living('a')], parentChild: [], unions: [] }, { print: true })

describe('the picture', () => {
  const base = (over: Partial<ImageInput> = {}): ImageInput => ({ layout: family(), persons: [living('a')], title: 'Орловы', subtitle: 'Stammbaum', hiddenLabel: 'x', madeWith: 'Erstellt mit Folkbranch', ...over })
  it('signs itself with the translated line, not a bare name', async () => {
    withPaths()
    const r = recorder()
    await chartToImage({ ...base(), createCanvas: () => r.canvas })
    const said = r.calls.filter((c) => c.op === 'fillText').map((c) => c.args[0])
    expect(said).toContain('Erstellt mit Folkbranch')
    expect(said).not.toContain('Folkbranch')
  })
  it('a part of it is the same drawing moved into a window, at the scale asked', async () => {
    withPaths()
    const whole = recorder(), part = recorder()
    await chartToImage({ ...base(), scale: 2, createCanvas: () => whole.canvas })
    await chartToImage({ ...base(), scale: 2, view: { x: 100, y: 50, w: 200, h: 80 }, createCanvas: () => part.canvas })
    expect(part.canvas.width).toBe(400)
    expect(part.canvas.height).toBe(160)
    expect(part.calls.find((c) => c.op === 'setTransform')?.args).toEqual([2, 0, 0, 2, -200, -100])
    expect(whole.calls.find((c) => c.op === 'setTransform')?.args).toEqual([2, 0, 0, 2, 0, 0])
    expect(whole.canvas.width).toBeGreaterThan(part.canvas.width)
  })
})

describe('the printed sheets', () => {
  const planned = () => { const layout = family(); return { layout, plan: planOneSheet(layout, 'A4') } }
  it('a part of them is drawn through a window of the given points', async () => {
    const { layout, plan } = planned()
    withPaths()
    const r = recorder()
    await chartToSheets({ layout, persons: [living('a')], hiddenLabel: 'x', plan, title: 'Орловы', sheetLabels: [''], scale: 3, view: { x: 10, y: 20, w: 100, h: 50 }, createCanvas: () => r.canvas })
    expect(r.canvas.width).toBe(300)
    expect(r.canvas.height).toBe(150)
    expect(r.calls.find((c) => c.op === 'setTransform')?.args).toEqual([3, 0, 0, 3, -30, -60])
    expect(sheetsBox(plan).w).toBeGreaterThan(100)
  })
})

describe('a close look needs only the people in view', () => {
  const crowd = () => {
    const persons = Array.from({ length: 8 }, (_, i) => living(`p${i}`))
    return { persons, layout: layoutFamily({ persons, parentChild: [], unions: [] }, { print: true }) }
  }
  it('the picture: a window over one end holds fewer cards than the whole picture', () => {
    const { layout } = crowd()
    const all = pictureCardsIn(layout, undefined, { x: -1e6, y: -1e6, w: 2e6, h: 2e6 })
    const some = pictureCardsIn(layout, undefined, { x: 0, y: 0, w: 120, h: 400 })
    expect(all.size).toBe(8)
    expect(some.size).toBeGreaterThan(0)
    expect(some.size).toBeLessThan(8)
  })
  it('the sheets: a window of the first sheet holds the cards that are drawn on it', () => {
    const { layout } = crowd()
    const plan = planOneSheet(layout, 'A4')
    expect(sheetCardsIn(layout, plan, { x: 0, y: 0, w: plan.widthPt, h: plan.heightPt }).size).toBe(8)
    expect(sheetCardsIn(layout, plan, { x: 5000, y: 5000, w: 10, h: 10 }).size).toBe(0)
  })
})
