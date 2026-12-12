// The loader's look has one source (components/ui/loader-css.ts). The layout puts it inline in the head, the retry
// screen brings it along, and the demo router (served without the app) keeps a copy that must stay equal to it.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FIRST, SECOND } from '../lib/brand'
import { LOADER_CSS, TURN_MS } from '../components/ui/loader-css'
// @ts-expect-error plain JavaScript, run by Node as it is
import { LOADER_CSS as DEMO_CSS, MARK_FIRST, MARK_SECOND, noticePage, startPage } from '../demo/router-lib.mjs'

const turnOf = (css: string) => [...css.matchAll(/fb-turn ([\d.]+)s (cubic-bezier\([^)]+\))/g)].map((m) => `${m[1]}s ${m[2].replace(/\s/g, '')}`)
const fadeOf = (css: string) => [...css.matchAll(/fb-fade ([\d.]+s ease-in-out)/g)].map((m) => m[1])
const keyframes = (css: string, name: string) => css.match(new RegExp(`@keyframes ${name}\\{([^@]*?\\})\\}`))?.[1] ?? ''

describe('the loader', () => {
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
    expect(TURN_MS).toBe(1540)
    expect(keyframes(LOADER_CSS, 'fb-turn')).toContain('rotate(180deg)')
    expect(keyframes(LOADER_CSS, 'fb-turn')).toContain('rotate(360deg)')
    expect(keyframes(LOADER_CSS, 'fb-appear').replace(/\s/g, '')).toBe('from{opacity:0}to{opacity:1}')
    // Nothing the artwork or its surroundings would have to redraw while it turns.
    expect(LOADER_CSS).not.toMatch(/filter|box-shadow|drop-shadow|animation[^;}]*(width|height|fill)/)
    // Both hooks animate, and the drawing is allowed beyond the SVG viewport.
    expect(LOADER_CSS).toMatch(/\.fb-loader svg\{[^}]*overflow:visible/)
    expect(LOADER_CSS).toContain('fb-hook-a')
    expect(LOADER_CSS).toContain('fb-hook-b')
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
