import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SoftLines } from '../components/chart-views/soft-lines'
import { crossedPlates } from '../lib/graph/crossed-plates'
import { layoutFamily } from '../lib/graph/layout'
import type { Layout } from '../lib/graph/layout'
import type { Graph, Person } from '../lib/types'

const person = (id: string) => ({ id, sex: 'M', givenName: id, surname: '', birthYear: null }) as unknown as Person
const people = new Map(['a', 'b', 'c'].map((id) => [id, person(id)]))
const cards: Layout['cards'] = new Map([['a', { id: 'a', x: 0, y: 0 }], ['b', { id: 'b', x: 178, y: 0 }], ['c', { id: 'c', x: 0, y: 400 }]])
const under = (d: string) => [...crossedPlates({ cards, edges: [], unions: [] }, [{ d }], people).keys()].sort()

describe('whose name a line runs behind', () => {
  it('takes a slanting line across one name and leaves the neighbours', () => {
    expect(under('M-30 60L-200 230')).toEqual(['a'])
    expect(under('M89 34L89 300')).toEqual([])
  })
  it('sees a long run that passes over names between its ends', () => expect(under('M-900 90H900')).toEqual(['a', 'b']))
  it('follows a curve, not its chord', () => {
    expect(under('M-300 34C-300 160 300 160 300 34')).toEqual(['a', 'b'])
    expect(under('M-300 90C-300 330 300 330 300 90')).toEqual([])
  })
  it('ignores a line that ends at the portrait', () => expect(under('M0 300L0 398')).toEqual([]))
  it('takes a single parent, whose line of descent leaves through the name, and not a couple', () => {
    const graph = (parents: string[]) => ({
      persons: [person('a'), person('b'), person('c')], unions: parents.length > 1 ? [{ id: 'u', aId: 'a', bId: 'b', kind: 'marriage', certainty: 'known' }] : [],
      parentChild: parents.map((p) => ({ id: p, parentId: p, childId: 'c', kind: 'birth', certainty: 'known' })),
    }) as unknown as Graph
    expect([...crossedPlates(layoutFamily(graph(['a'])), [], people).keys()]).toEqual(['a'])
    expect([...crossedPlates(layoutFamily(graph(['a', 'b'])), [], people).keys()]).toEqual([])
  })
  it('is quick on a family of two thousand', () => {
    const many: Layout['cards'] = new Map(Array.from({ length: 2000 }, (_, i) => [`p${i}`, { id: `p${i}`, x: (i % 100) * 178, y: Math.floor(i / 100) * 320 }]))
    const ties = Array.from({ length: 2000 }, (_, i) => ({ d: `M${(i % 100) * 178} ${Math.floor(i / 100) * 320 + 34}C${(i % 90) * 178} 900 400 700 ${((i * 7) % 100) * 178} ${Math.floor(i / 100) * 320 + 354}` }))
    const began = performance.now()
    // A fast return that drops a large layout must not pass the timing check.
    const hit = crossedPlates({ cards: many, edges: [], unions: [] }, [...ties, { d: 'M17622 6080V6200' }], new Map())
    expect(hit.has('p0')).toBe(true)
    expect(hit.has('p1999')).toBe(true)
    expect(performance.now() - began).toBeLessThan(1500)
  })
})

describe('what is drawn soft behind a name', () => {
  const tie = (d: string, line: object = { rails: 1, dash: 'solid', zigzag: false }) => ({ d, kind: { color: 'moss', line } }) as never
  const behind = (ties: never[], more: object = {}) => crossedPlates({ cards, edges: [], unions: [], ...more } as never, ties, people)
  it('is the piece of the line at that plate, from the top middle of the plate', () => {
    // The plate of a starts at y 74 and is 144 wide; past it the piece goes on for the reach of the blur, not to the end of the line.
    expect(behind([tie('M-900 90H60')]).get('a')).toEqual([{ look: 'tie c-moss', ink: .7 * 1.6, d: 'M-86 16L60 16' }])
  })
  it('keeps a curve in one stroke, so that no joint shows', () => {
    const [{ d }] = behind([tie('M-300 34C-300 160 300 160 300 34')]).get('a')!
    expect(d.match(/M/g)).toHaveLength(1)
    expect(d.match(/L/g)!.length).toBeGreaterThan(3)
  })
  it('gives each neighbour its own piece of a long line', () => {
    const found = behind([tie('M-900 90H900')])
    expect(found.get('a')![0].d).toBe('M-86 16L86 16')
    expect(found.get('b')![0].d).toBe('M-86 16L86 16')
  })
  it('draws a line of descent shared by several children once, and leaves out the tail that only takes the press', () => {
    const edge = (id: string) => ({ id, path: 'M0 34V300', tail: 'M0 300V398' })
    expect(behind([], { edges: [edge('1'), edge('2')] }).get('a')).toEqual([expect.objectContaining({ look: 'soft-line', d: expect.stringMatching(/^M0 -14L0 [\d.]+$/) })])
  })
  it('leaves more colour for a double or jagged line and less for a dotted one', () => {
    const ink = (line: object) => behind([tie('M-900 90H60', line)]).get('a')![0].ink, solid = ink({ rails: 1, dash: 'solid', zigzag: false })
    expect(ink({ rails: 2, dash: 'solid', zigzag: false })).toBeGreaterThan(solid)
    expect(ink({ rails: 1, dash: 'solid', zigzag: true })).toBeGreaterThan(solid)
    expect(ink({ rails: 1, dash: 'dotted', zigzag: false })).toBeLessThan(solid)
  })
  it('is plain strokes, faint and out of the way of a screen reader, with no filter in any browser', () => {
    const html = renderToStaticMarkup(createElement(SoftLines, { lines: behind([tie('M-900 90H60')]).get('a')! }))
    expect(html).toMatch(/^<svg class="soft" aria-hidden="true">/)
    expect(html.match(/<path /g)).toHaveLength(5)
    expect(html).not.toMatch(/filter|opacity="1"/)
    const css = readFileSync('app/styles/card-words-tools.css', 'utf8')
    for (const rule of css.match(/[^{}]*\.(?:cap|soft)[^{}]*\{[^}]*\}/g)!) expect(rule).not.toMatch(/(?:^|[\s;{-])filter:/)
  })
})
