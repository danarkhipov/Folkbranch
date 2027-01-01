import { describe, expect, it } from 'vitest'
import { yearAxis, YEAR_COLORS, type YearMark } from '../lib/graph/edge-paths'

const row = (y: number, text: string, top = y - 30, bottom = y + 30) => ({ x: 40, y, top, bottom, text })
const marks = (rows: ReturnType<typeof row>[]) => [...yearAxis({ rowYears: rows }, '#5c564a')]
const texts = (ms: YearMark[]) => ms.filter((m): m is Extract<YearMark, { k: 'text' }> => m.k === 'text')

describe('yearAxis', () => {
  it('draws nothing without rows', () => {
    expect(marks([])).toEqual([])
  })

  it('puts the first and last year above and below the centre, with a dot between them', () => {
    const ms = marks([row(100, '1882–1886')])
    const [above, below] = texts(ms)
    expect([above.text, below.text]).toEqual(['1882', '1886'])
    expect(above.x).toBe(40)
    expect(above.y).toBeLessThan(100)
    expect(below.y).toBeGreaterThan(100)
    expect(ms.filter((m) => m.k === 'dot')).toEqual([{ k: 'dot', x: 40, y: 100, r: 2, color: YEAR_COLORS[0] }])
  })

  it('shows one year alone on the centre, with no dot', () => {
    const ms = marks([row(100, '1909')])
    expect(texts(ms).map((t) => t.text)).toEqual(['1909'])
    expect(ms.some((m) => m.k === 'dot')).toBe(false)
  })

  it('alternates the colours by row', () => {
    const ms = marks([row(100, '1900'), row(200, '1901'), row(300, '1902'), row(400, '1903'), row(500, '1904')])
    expect(texts(ms).map((t) => t.color)).toEqual([YEAR_COLORS[0], YEAR_COLORS[1], YEAR_COLORS[2], YEAR_COLORS[3], YEAR_COLORS[0]])
  })

  it('runs one dashed line through the rows, cut around the dates and the dot', () => {
    const ms = marks([row(100, '1882–1886', 70, 130)])
    const lines = ms.filter((m): m is Extract<YearMark, { k: 'line' }> => m.k === 'line')
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.every((l) => l.x === 40 && l.dash.length === 2)).toBe(true)
    // Nothing of the line lies on a date or on the dot.
    for (const l of lines) for (const t of [...texts(ms), { y: 100 }]) expect(l.y1 >= t.y || l.y2 <= t.y).toBe(true)
    expect(lines[0].y1).toBe(70)
    expect(lines.at(-1)!.y2).toBe(130)
  })
})
