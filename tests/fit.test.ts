import { describe, expect, it } from 'vitest'
import { clearOpening, contentBounds, fitView, MAX_FIT_ZOOM, MIN_ZOOM } from '@/lib/graph/fit'
import { AVATAR_CY, AVATAR_R, CARD_H } from '@/lib/graph/metrics'

const none = { left: 0, top: 0, right: 0, bottom: 0 }
/** Where a chart point lands on the screen. */
const at = (r: { x: number; y: number; k: number }, x: number, y: number) => ({ x: x * r.k + r.x, y: y * r.k + r.y })

describe('opening a cropped chart', () => {
  const origin = { x: 0, y: 0, k: 0.65 }
  const canvas = { w: 320, h: 460 }
  const bar = { x: 8, y: 402, w: 304, h: 52 }
  it('brings a portrait out from under the controls without zooming out or pushing it off screen', () => {
    const p = { x: 169, y: 653 }
    const r = clearOpening(origin, canvas, [bar], [p, { x: 246, y: 240 }])
    const face = at(r, p.x, p.y + AVATAR_CY)
    expect(r.k).toBe(origin.k)
    expect(face.y + AVATAR_R * r.k).toBeLessThan(bar.y)
    expect(at(r, p.x, p.y + CARD_H).y).toBeLessThan(bar.y)
    expect(face.y).toBeGreaterThan(canvas.h / 2)
    expect(r.x).toBe(origin.x)
  })
  it('among equal openings keeps the genogram badges within reach', () => {
    const k = origin.k, tall = { w: 914, h: 992 }, bars = [{ x: 13, y: 13, w: 575, h: 44 }]
    const under = { x: 300 / k, y: 12 / k - AVATAR_CY }, low = { x: 320 / k, y: 945 / k - AVATAR_CY }
    const badgeY = (r: typeof origin) => at(r, low.x, low.y + AVATAR_CY - 40).y
    const plain = clearOpening(origin, tall, bars, [under, low]), marked = clearOpening(origin, tall, bars, [under, { ...low, marked: true }])
    expect(badgeY(plain)).toBeGreaterThan(tall.h - 4)
    expect(badgeY(marked)).toBeLessThan(tall.h - 4)
    expect(at(marked, under.x, under.y + AVATAR_CY).y).toBeGreaterThan(57)
  })
  it('keeps the initial centre when the tools miss, or the only shift would hide a neighbour', () => {
    const p = { x: 170, y: 600 }
    expect(clearOpening(origin, canvas, [{ ...bar, w: 50 }], [p])).toEqual(origin)
    expect(clearOpening(origin, canvas, [bar, { ...bar, y: 0, h: 116 }], [p, { x: 170, y: 163 }])).toEqual(origin)
  })
})

describe('fitView', () => {
  it('keeps a chosen relative in a readable crop without pushing the short axis aside', () => {
    const r = fitView({ x: 100, y: 0, w: 2000, h: 500 }, { w: 390, h: 800 }, none, { minK: 0.65, anchor: { x: 190, y: 60 } })
    expect(r.fits).toBe(false)
    expect(at(r, 100, 250)).toEqual({ x: 28, y: 400 })
    expect(at(r, 190, 60).x).toBeCloseTo(86.5)
  })

  it('fits a wide chart by its width and centres it', () => {
    const r = fitView({ x: 0, y: 0, w: 4000, h: 400 }, { w: 1000, h: 800 }, none, { margin: 0 })
    expect(r.k).toBeCloseTo(0.25)
    expect(r.fits).toBe(true)
    expect(at(r, 0, 0).x).toBeCloseTo(0); expect(at(r, 4000, 400).x).toBeCloseTo(1000)
    expect(at(r, 0, 0).y).toBeCloseTo(350)
  })
  it('fits a tall chart by its height', () => {
    const r = fitView({ x: 0, y: 0, w: 300, h: 6000 }, { w: 1000, h: 600 }, none, { margin: 0 })
    expect(r.k).toBeCloseTo(0.1)
    expect(at(r, 0, 0).x).toBeCloseTo(485)
  })
  it('does not blow a tiny chart up past the largest fitting zoom', () => {
    const r = fitView({ x: 10, y: 10, w: 200, h: 100 }, { w: 1440, h: 900 }, none)
    expect(r.k).toBe(MAX_FIT_ZOOM)
    expect(at(r, 110, 60).x).toBeCloseTo(720); expect(at(r, 110, 60).y).toBeCloseTo(450)
  })
  it('goes below the old readable floor for a huge chart, so all of it fits', () => {
    const r = fitView({ x: 0, y: 0, w: 30000, h: 9000 }, { w: 1440, h: 900 }, none)
    expect(r.k).toBeLessThan(0.1)
    expect(r.k).toBeGreaterThanOrEqual(MIN_ZOOM)
    expect(r.fits).toBe(true)
    expect(at(r, 0, 0).x).toBeGreaterThanOrEqual(0); expect(at(r, 30000, 9000).x).toBeLessThanOrEqual(1440)
  })
  it('stops at the floor and says it does not fit', () => {
    const r = fitView({ x: 0, y: 0, w: 1e6, h: 1000 }, { w: 1000, h: 800 }, none)
    expect(r.k).toBe(MIN_ZOOM)
    expect(r.fits).toBe(false)
  })
  it('keeps clear of the insets and centres in what is left', () => {
    const insets = { left: 0, top: 70, right: 500, bottom: 100 }
    const r = fitView({ x: -200, y: 0, w: 2000, h: 1500 }, { w: 1400, h: 900 }, insets, { margin: 30 })
    const a = at(r, -200, 0), b = at(r, 1800, 1500)
    expect(a.x).toBeGreaterThanOrEqual(30 - 1e-6); expect(b.x).toBeLessThanOrEqual(900 - 30 + 1e-6)
    expect(a.y).toBeGreaterThanOrEqual(70 + 30 - 1e-6); expect(b.y).toBeLessThanOrEqual(800 - 30 + 1e-6)
    expect((a.x + b.x) / 2).toBeCloseTo(450); expect((a.y + b.y) / 2).toBeCloseTo(435)
  })
  it('is the same for a flipped chart (same bounds, mirrored rows)', () => {
    const up = { x: 0, y: 0, w: 3000, h: 1200 }
    expect(fitView(up, { w: 900, h: 900 }, none)).toEqual(fitView({ ...up }, { w: 900, h: 900 }, none))
  })
  it('survives an area smaller than its margins', () => {
    const r = fitView({ x: 0, y: 0, w: 500, h: 500 }, { w: 100, h: 100 }, { left: 0, top: 0, right: 90, bottom: 90 })
    expect(Number.isFinite(r.k) && Number.isFinite(r.x) && Number.isFinite(r.y)).toBe(true)
  })
})

describe('contentBounds', () => {
  it('grows the cards box by tie curves and padding', () => {
    expect(contentBounds({ x: 0, y: 0, w: 100, h: 50 }, [[-30, 10, 40, 90]], 5)).toEqual({ x: -35, y: -5, w: 140, h: 100 })
  })
  it('is the padded cards box with no extras', () => {
    expect(contentBounds({ x: 0, y: 0, w: 100, h: 50 }, [], 10)).toEqual({ x: -10, y: -10, w: 120, h: 70 })
  })
})
