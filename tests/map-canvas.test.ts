import { describe, expect, it } from 'vitest'
import { CANVAS_PAD, canvasDimensions } from '../components/map/map-canvas'

describe('map canvas sizing', () => {
  it('keeps enough surrounding map for a 2× zoom-out', () => {
    expect(CANVAS_PAD).toBe(0.6)
    expect((1 + 2 * CANVAS_PAD) * 0.5).toBeGreaterThan(1)
  })

  it('holds the phone bitmap to its pixel budget by reducing density', () => {
    const { w, h, dpr, pw, ph } = canvasDimensions(600, 1100, 3, 3e6)
    expect(dpr).toBeLessThan(2)
    expect(pw * ph).toBeLessThanOrEqual(3e6)
    expect(w).toBeGreaterThan(600)
    expect(h).toBeGreaterThan(1100)
  })

  it('retains normal display density when the canvas fits the budget', () => {
    const { dpr, pw, ph } = canvasDimensions(300, 500, 2, 6e6)
    expect(dpr).toBe(2)
    expect(pw * ph).toBeLessThanOrEqual(6e6)
  })
})
