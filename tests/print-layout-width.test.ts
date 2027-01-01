// A chart on paper is as large as it is narrow: the demo family's printed chart must not be wider than the one the print
// window was designed with (15 December: 3,100 units across, names about 5.4 pt on A3). The straightening of lines and the
// tighter order of rows, both made for the screen, had widened it by a fifth.
import { describe, expect, it } from 'vitest'
import { layoutFamily } from '../lib/graph/layout'
import { bigDemoGraph } from './layout-metrics'

describe('the printed chart is kept narrow', () => {
  const g = bigDemoGraph()
  it('is no wider than the designed print on the demo family, and flatter than 3 to 1', () => {
    const { bounds } = layoutFamily(g, { print: true })
    expect(bounds.w).toBeLessThan(3200)
    expect(bounds.w / bounds.h).toBeLessThan(3)
  })
  it('leaves the screen chart as it is', () => {
    const shown = layoutFamily(g, {})
    const paper = layoutFamily(g, { print: true })
    expect(shown.bounds.w).toBeGreaterThan(paper.bounds.w)
  })
})
