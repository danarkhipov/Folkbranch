// What a row of the card's Genogram tab points at on the chart: the tiny store and how it is written onto the chart's root.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyChartFocus, chartFocus, clearChartFocus, focusMarker, focusTie, subscribeChartFocus } from '../lib/chart-focus'

/** A stand-in for the chart's root: elements found by selector, attributes kept in a map. */
const el = () => { const attrs = new Map<string, string>(); return { attrs, setAttribute: (k: string, v: string) => void attrs.set(k, v), removeAttribute: (k: string) => void attrs.delete(k), querySelector: (_: string): unknown => null } }
const chart = (found: Record<string, ReturnType<typeof el>>) => { const root = el(); root.querySelector = (s: string) => found[s] ?? null; return root as unknown as HTMLElement & ReturnType<typeof el> }

afterEach(() => clearChartFocus())

describe('chart focus store', () => {
  it('points at a tie with its people, and at nothing with null', () => {
    focusTie('t1', ['a', 'b'])
    expect(chartFocus()).toEqual({ kind: 'tie', id: 't1', people: ['a', 'b'] })
    focusTie(null)
    expect(chartFocus()).toBeNull()
  })

  it('tells subscribers once per real change, and not again for the same thing', () => {
    const seen = vi.fn()
    const off = subscribeChartFocus(seen)
    focusTie('t1', ['a', 'b'])
    focusTie('t1', ['a', 'b'])
    expect(seen).toHaveBeenCalledTimes(1)
    focusMarker('a', 'peacemaker')
    expect(chartFocus()).toEqual({ kind: 'marker', person: 'a', marker: 'peacemaker' })
    clearChartFocus()
    clearChartFocus()
    expect(seen).toHaveBeenCalledTimes(3)
    off()
    focusTie('t2')
    expect(seen).toHaveBeenCalledTimes(3)
  })

  it('a marker needs both a person and a kind', () => {
    focusMarker('a')
    expect(chartFocus()).toBeNull()
  })
})

describe('writing the focus onto the chart', () => {
  it('lights the line and both people, and takes it all off again', () => {
    const line = el(), a = el(), b = el()
    const root = chart({ '[data-tie-line="t1"]': line, '[data-person="a"]': a, '[data-person="b"]': b })
    const undo = applyChartFocus(root, { kind: 'tie', id: 't1', people: ['a', 'b'] })
    expect(root.attrs.get('data-focus')).toBe('tie')
    for (const x of [line, a, b]) expect(x.attrs.has('data-focus-hit')).toBe(true)
    undo()
    expect(root.attrs.has('data-focus')).toBe(false)
    for (const x of [line, a, b]) expect(x.attrs.has('data-focus-hit')).toBe(false)
  })

  it('does nothing when neither the line nor its people are on the chart', () => {
    const root = chart({})
    applyChartFocus(root, { kind: 'tie', id: 't1', people: ['a', 'b'] })
    expect(root.attrs.size).toBe(0)
    applyChartFocus(root, { kind: 'marker', person: 'a', marker: 'x' })
    expect(root.attrs.size).toBe(0)
  })

  it('lights a marker badge on the person\'s card, or the card\'s pill when the badge is not drawn', () => {
    const dot = el(), card = el()
    card.querySelector = (s: string) => (s.includes('.geno-dot[data-kind="peacemaker"]') ? dot : null)
    const root = chart({ '[data-person="a"]': card })
    applyChartFocus(root, { kind: 'marker', person: 'a', marker: 'peacemaker' })
    expect(root.attrs.get('data-focus')).toBe('marker')
    expect(card.attrs.has('data-focus-hit') && dot.attrs.has('data-focus-hit')).toBe(true)
  })
})
