// Thirteen groups, thirteen colours a person can tell apart, readable as text, the same on the cards and on the lines.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MARKER_CATEGORIES, MARKER_COLORS, MARKER_PALETTE } from '../lib/genogram'

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
const luminance = (hex: string) => { const [r, g, b] = rgb(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrast = (a: string, b: string) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
/** CIE Lab, D65. */
const lab = (hex: string) => {
  const [r, g, b] = rgb(hex)
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116)
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047), y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b), z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
/** The plain distance in Lab (CIE76). */
const apart = (a: string, b: string) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]))
const pairs = MARKER_COLORS.flatMap((a, i) => MARKER_COLORS.slice(i + 1).map((b) => [a, b] as const))

describe.each(['light', 'dark'] as const)('the %s palette', (mode) => {
  it('gives every group its own colour, far from the others', () => {
    expect(new Set(MARKER_CATEGORIES.map((c) => c.color)).size).toBe(MARKER_CATEGORIES.length)
    const near = pairs.filter(([a, b]) => apart(MARKER_PALETTE[a][mode].fg, MARKER_PALETTE[b][mode].fg) < 20 || apart(MARKER_PALETTE[a][mode].bg, MARKER_PALETTE[b][mode].bg) < 4.5)
    expect(near).toEqual([])
  })
  it('keeps the text colour readable on its background', () => {
    for (const c of MARKER_COLORS) expect(contrast(MARKER_PALETTE[c][mode].fg, MARKER_PALETTE[c][mode].bg), c).toBeGreaterThanOrEqual(4.5)
  })
})

it('draws each relationship line in its colour of the palette', () => {
  const css = fs.readFileSync('app/globals.css', 'utf8')
  for (const c of MARKER_COLORS) expect(css).toMatch(new RegExp(`\\.tie\\.c-${c} +\\{ --tie-light: ${MARKER_PALETTE[c].light.fg}; --tie-dark: ${MARKER_PALETTE[c].dark.fg}; \\}`))
})
