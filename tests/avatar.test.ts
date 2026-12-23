import { describe, expect, it } from 'vitest'
import { drawnAvatar, farAvatar, waitingAvatar } from '../lib/avatar'

const svg = (id: string, sex: 'M' | 'F' | 'U') => decodeURIComponent(drawnAvatar({ id, sex }).split(',')[1])
const ids = Array.from({ length: 300 }, (_, i) => `person-${i}`)

describe('drawn portraits', () => {
  it('keeps the same portrait for the same person', () => {
    expect(svg('abc', 'F')).toBe(svg('abc', 'F'))
  })
  it('differ between people, even with similar ids', () => {
    expect(new Set(ids.map((id) => svg(id, 'M'))).size).toBeGreaterThan(150)
    expect(new Set(ids.map((id) => svg(id, 'F'))).size).toBeGreaterThan(150)
  })
  it('change when the sex is corrected', () => {
    expect(svg('abc', 'M')).not.toBe(svg('abc', 'F'))
  })
  it('have a stand-in while a photo is on its way: one quiet tone, no features, the same picture for everyone of that sex', () => {
    for (const sex of ['M', 'F', 'U'] as const) {
      const shape = decodeURIComponent(waitingAvatar(sex))
      expect(new Set(shape.match(/#[0-9a-f]{6}/g)).size).toBe(2)
      expect(shape).not.toContain('stroke')
      expect(waitingAvatar(sex)).toBe(waitingAvatar(sex))
    }
    expect(waitingAvatar('F')).not.toBe(waitingAvatar('M'))
  })
  it('are valid svg with no outside references', () => {
    for (const sex of ['M', 'F', 'U'] as const) {
      expect(svg('abc', sex)).toMatch(/^<svg .*<\/svg>$/)
      expect(svg('abc', sex).replace('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:/)
    }
  })
})

describe('drawn portraits seen from afar', () => {
  it('are few enough to be shared by a large family', () => {
    for (const sex of ['M', 'F', 'U'] as const) expect(new Set(ids.map((id) => farAvatar({ id, sex }))).size).toBeLessThanOrEqual(120)
  })
  it('keep the background of the portrait seen near', () => {
    for (const id of ids.slice(0, 50)) {
      const back = (uri: string) => decodeURIComponent(uri.split(',')[1]).match(/<rect [^>]*fill="([^"]+)"/)![1]
      expect(back(farAvatar({ id, sex: 'F' }))).toBe(back(drawnAvatar({ id, sex: 'F' })))
    }
  })
  it('do not replace the portrait seen near', () => {
    expect(farAvatar({ id: 'abc', sex: 'M' })).not.toBe(drawnAvatar({ id: 'abc', sex: 'M' }))
  })
})
