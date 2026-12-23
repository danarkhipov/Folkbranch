// The loader's look has one source (components/ui/loader-css.ts). The layout puts it inline in the head, the retry
// screen brings it along, and the demo router (served without the app) keeps a copy that must stay equal to it.
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { FIRST, SECOND } from '../lib/brand'
import { LOADER_CSS, TURN_MS, WORD_MS, WORDS, WORDS_AFTER_MS } from '../components/ui/loader-css'
import { PROGRESS_JS, progressNames, STEP } from '../components/ui/loader-progress'
import { openingWords, windowWords } from '../components/ui/loader-words'
import { translate } from '../lib/i18n'
import { LANGUAGES, type Lang } from '../lib/languages'
// @ts-expect-error plain JavaScript, run by Node as it is
import { LOADER_CSS as DEMO_CSS, MARK_FIRST, MARK_SECOND, noticePage, startPage } from '../demo/router-lib.mjs'

const turnOf = (css: string) => [...css.matchAll(/fb-turn ([\d.]+)s (linear|cubic-bezier\([^)]+\)|ease[a-z-]*)/g)].map((m) => `${m[1]}s ${m[2].replace(/\s/g, '')}`)
const fadeOf = (css: string) => [...css.matchAll(/fb-fade ([\d.]+s ease-in-out)/g)].map((m) => m[1])
const keyframes = (css: string, name: string) => css.match(new RegExp(`@keyframes ${name}\\{([^@]*?\\})\\}`))?.[1] ?? ''

describe('the loader', () => {
  it('distinguishes every progress label by its first word in every language', () => {
    const english = progressNames((key) => key)
    for (const lang of Object.keys(LANGUAGES) as Lang[]) {
      const names = progressNames((key) => translate(lang, key))
      expect(new Set(names.map((name) => name.split(' ')[0])).size, lang).toBe(names.length)
      if (lang !== 'en') expect(names.filter((name, i) => name === english[i]), lang).toEqual([])
    }
  })

  it('uses resource bytes before startup and waits for real archive and chart work', () => {
    let now = 0, frame = () => {}
    const sizes = [1024, 1024, 1024, 0, 0, 0]
    const window = {} as { __fbProgress: { log: [number, string, number][]; step: (i: number, done: number, total: number) => void } }
    runInNewContext(PROGRESS_JS, {
      window,
      document: {
        querySelector: () => ({}),
        querySelectorAll: (selector: string) => selector === '.fb-progress' ? [] : sizes.map((_, i) => ({ src: String(i) })),
      },
      performance: { now: () => now, getEntriesByName: (url: string) => sizes[+url] ? [{ responseEnd: now, decodedBodySize: sizes[+url] }] : [] },
      requestAnimationFrame: (fn: () => void) => { frame = fn; return 1 },
    })
    const tick = () => { now += 1000; frame() }
    const engine = window.__fbProgress
    tick() // Half the requests, but only 3 KiB.
    sizes[3] = 300_000
    tick()
    sizes[4] = 900_000
    tick()
    sizes[5] = 1
    tick()
    for (const [step, done] of [[STEP.data, 0], [STEP.people, 0], [STEP.people, 1], [STEP.faces, 0]]) {
      engine.step(step, done, 2)
      tick()
    }
    const names = progressNames((key) => key)
    expect(engine.log.filter(([, event]) => event === 'name').map(([, , i]) => names[i])).toEqual([
      'Loading libraries', 'Preparing tools', 'Applying styles', 'Opening the archive',
      'Getting the data', 'Tracing family ties', 'Placing the people', 'Bringing in the faces',
    ])
  })

  it('has one source: the app styles carry none of it, the layout inlines it, the demo copy begins with it', () => {
    expect(readFileSync('app/globals.css', 'utf8')).not.toMatch(/\.fb-loader|fb-turn|fb-appear/)
    expect(readFileSync('app/layout.tsx', 'utf8')).toMatch(/<style id="fb-loader-css" dangerouslySetInnerHTML=\{\{ __html: LOADER_CSS \}\}/)
    expect(readFileSync('components/ui/loader.tsx', 'utf8')).not.toMatch(/export const LOADER_CSS = `/)
    expect(DEMO_CSS.startsWith(LOADER_CSS)).toBe(true)
  })

  it('turns at one pace everywhere, and that pace is TURN_MS', () => {
    const turns = new Set([...turnOf(LOADER_CSS), ...turnOf(DEMO_CSS)])
    expect(turns.size).toBe(1)
    expect(Number([...turns][0].split('s')[0]) * 1000).toBe(TURN_MS)
  })

  it('stands still and fades when motion is reduced, everywhere', () => {
    for (const css of [LOADER_CSS, DEMO_CSS]) {
      expect(css).toMatch(/prefers-reduced-motion:\s?reduce\)\s*\{\s*\.fb-loader\s*\{\s*animation:\s*fb-fade/)
      expect(fadeOf(css)).toEqual(['2.6s ease-in-out', '2.6s ease-in-out'])
    }
  })

  it('moves only what the browser moves off the page\'s thread: a plain box, transform and opacity, fixed in size', () => {
    const box = LOADER_CSS.match(/\.fb-loader\{([^}]*)\}/)![1]
    expect(box).toMatch(/will-change:transform,opacity/)
    expect(box).not.toMatch(/contain:[^;]*paint/)
    expect(box).toMatch(/width:\d+px;height:\d+px/)
    expect(keyframes(LOADER_CSS, 'fb-appear').replace(/\s/g, '')).toBe('from{opacity:0}to{opacity:1}')
    // Nothing the artwork or its surroundings would have to redraw while it turns.
    expect(LOADER_CSS).not.toMatch(/filter|box-shadow|drop-shadow|animation[^;}]*(width|height|fill)/)
    expect(LOADER_CSS).toMatch(/\.fb-loader svg\{[^}]*overflow:visible/)
    // The parts of the drawing do not move: an animation inside an SVG waits for the page's thread.
    expect([...LOADER_CSS.matchAll(/([^{}]+)\{[^{}]*animation/g)].map((m) => m[1].trim()).filter((s) => /\.[ab]\b|svg|path/.test(s))).toEqual([])
  })

  it('gathers speed to the middle of each half-turn and slows to its end, twice a turn, without ever standing still', () => {
    const angles = [...keyframes(LOADER_CSS, 'fb-turn').matchAll(/([\d.%,]+)\{transform:rotate\((\d+)deg\)\}/g)].map((m) => ({ at: m[1], angle: +m[2] }))
    // The ease belongs to each stretch between two keyframes, so two equal stretches are two equal half-turns.
    expect(angles).toEqual([{ at: '0%', angle: 0 }, { at: '50%', angle: 180 }, { at: '100%', angle: 360 }])
    const [x1, y1, x2, y2] = LOADER_CSS.match(/fb-turn [\d.]+s cubic-bezier\(([^)]+)\)/)![1].split(',').map(Number)
    const curve = (t: number, p: number, q: number) => 3 * (1 - t) ** 2 * t * p + 3 * (1 - t) * t * t * q + t ** 3
    const ease = (x: number) => { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (curve(m, x1, x2) < x) lo = m; else hi = m } return curve(lo, y1, y2) }
    const half = TURN_MS / 2
    const angleAt = (ms: number) => 180 * (Math.floor(ms / half) + ease((ms % half) / half))
    const speed = Array.from({ length: 2 * TURN_MS / 10 }, (_, i) => (angleAt(i * 10 + 10) - angleAt(i * 10)) * 100)
    const peaks = speed.filter((v, i) => i > 0 && i < speed.length - 1 && v > speed[i - 1] && v >= speed[i + 1]).length
    expect(peaks).toBe(4) // two turns
    expect(Math.max(...speed)).toBeGreaterThan(6 * Math.min(...speed))
    // Where it is slowest it still moves visibly: several degrees in any 150 ms.
    for (let ms = 0; ms < TURN_MS; ms += 10) expect(angleAt(ms + 150) - angleAt(ms)).toBeGreaterThan(6)
    // The colours are the parts' own, and nothing changes them: only the box turns.
    expect(LOADER_CSS).toMatch(/\.fb-loader \.a\{fill:var\(--fb-a,var\(--ink,#2a2620\)\)\}\.fb-loader \.b\{fill:var\(--fb-b,var\(--accent,#a4502e\)\)\}/)
    expect(LOADER_CSS).not.toMatch(/@keyframes [^{]*\{[^@]*fill/)
    expect(new Set([...turnOf(LOADER_CSS), ...turnOf(DEMO_CSS)]).size).toBe(1)
  })

  it('says phrases one after another by an animation the page\'s thread has no part in, one at a time, each for 1.6 to 2.2 s', () => {
    expect(openingWords((s) => s)).toHaveLength(WORDS)
    expect(WORD_MS).toBeGreaterThanOrEqual(1600)
    expect(WORD_MS).toBeLessThanOrEqual(2200)
    expect(LOADER_CSS).toContain(`fb-word ${(WORDS * WORD_MS) / 1000}s linear infinite both`)
    expect(LOADER_CSS).toContain(`var(--from,${String(WORDS_AFTER_MS / 1000).replace('0.', '.')}s) + var(--i)*${WORD_MS / 1000}s`)
    const word = keyframes(LOADER_CSS, 'fb-word')
    expect(word.replace(/opacity|transform|animation-timing-function/g, '')).not.toMatch(/[a-z-]+:(?!cubic|translateY|ease)[a-z]/)
    // With reduced motion a phrase takes the place of the one before at once.
    expect(keyframes(LOADER_CSS, 'fb-word-still')).not.toContain('transform')
    expect(LOADER_CSS).toMatch(/prefers-reduced-motion:reduce\)\{\.fb-loader-words>span\{animation:fb-word-still [\d.]+s step-end/)
    // A phrase's block does not change size, whatever stands in it.
    expect(LOADER_CSS).toMatch(/\.fb-loader-words\{[^}]*height:3em/)
    expect(LOADER_CSS).toMatch(/\.fb-loader-words>span\{position:absolute/)
  })

  it('has every phrase in every language, short, all different, and a window says the same ones', () => {
    for (const code of (Object.keys(LANGUAGES) as Lang[]).filter((l) => l !== 'xx')) {
      const words = openingWords((s) => translate(code, s))
      expect(new Set(words).size, code).toBe(WORDS)
      if (code !== 'en') expect(words.filter((w, i) => w === openingWords((s) => s)[i]), code).toEqual([])
      for (const w of words) expect(w.length, `${code}: ${w}`).toBeLessThanOrEqual(42)
    }
    expect(windowWords((s) => s).toSorted()).toEqual(openingWords((s) => s).toSorted())
  })

  it('draws the brand mark on the demo pages, in the same box', () => {
    expect([MARK_FIRST, MARK_SECOND]).toEqual([FIRST, SECOND])
    const starting = noticePage('en', 'starting', 3)
    expect(starting).toContain('role="status"')
    expect(starting).toContain('aria-label="Loading"')
    expect(starting).toMatch(/<div class="fb-loader" style="width:67px;height:67px" aria-hidden="true"><svg viewBox="0 0 64 64">/)
    expect(noticePage('ru', 'starting', 3)).toContain('aria-label="Загрузка"')
    // Other notices are words only; the start page keeps the mark hidden until "Start" is pressed.
    expect(noticePage('en', 'broken', 5)).not.toContain('fb-loader"')
    expect(startPage('en')).toMatch(/id="fb-start-wait" hidden/)
  })
})
