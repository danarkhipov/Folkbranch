'use client'
// What the card's lists point at on the chart: the relationship (and its two people) or the marker a row is hovered,
// keyboard-focused or touched on. One tiny store, so the panel's rows set it and the chart reads it without either side
// re-rendering the other. The chart's root gets data-focus plus data-focus-hit on what stays lit (see applyChartFocus), and
// the dimming is plain CSS (app/globals.css, "chart focus"): opacity on layers, no filters, no layout. Nothing here moves the view.
import { useCallback, useEffect, useRef, useSyncExternalStore, type FocusEvent } from 'react'

export type ChartFocus =
  | { kind: 'tie'; id: string; people: readonly string[] }
  | { kind: 'marker'; person: string; marker: string }
  | null

let current: ChartFocus = null
const listeners = new Set<() => void>()
const same = (a: ChartFocus, b: ChartFocus) => a === b || (!!a && !!b && JSON.stringify(a) === JSON.stringify(b))
const set = (next: ChartFocus) => {
  if (same(current, next)) return
  current = next
  for (const fn of [...listeners]) fn()
}

export const subscribeChartFocus = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
export const chartFocus = () => current

/** Points at one relationship and the people it connects (`people`: the two ends), or at nothing with null. */
export const focusTie = (id: string | null, people: readonly string[] = []) => set(id ? { kind: 'tie', id, people } : null)
/** Points at one marker kind on a person's card, or at nothing with null. */
export const focusMarker = (person: string | null, marker?: string) => set(person && marker ? { kind: 'marker', person, marker } : null)
export const clearChartFocus = () => set(null)

/** The relationship now pointed at, or null; re-renders only what reads it. */
export const useFocusedTie = () => useSyncExternalStore(subscribeChartFocus, () => (current?.kind === 'tie' ? current.id : null), () => null)

const esc = (s: string) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(s) : s.replace(/["\\]/g, '\\$&'))

/**
 * Writes the focus onto the chart's root as attributes, outside React's render: data-focus="tie|marker" on the root and
 * data-focus-hit on what stays lit. When nothing it names is on the chart (the people are off it), nothing is written,
 * so the chart is left exactly as it was. Returns what it set, so it can be taken off again.
 */
export function applyChartFocus(root: HTMLElement, f: ChartFocus): () => void {
  if (!f) return () => {}
  const lit: Element[] = []
  if (f.kind === 'tie') {
    const line = root.querySelector(`[data-tie-line="${esc(f.id)}"]`)
    const ends = f.people.map((id) => root.querySelector(`[data-person="${esc(id)}"]`)).filter((x): x is Element => !!x)
    if (!line && !ends.length) return () => {}
    // A line with no people on the chart, or people with no line, is still shown as far as it goes.
    if (line) lit.push(line)
    lit.push(...ends)
  } else {
    const card = root.querySelector(`[data-person="${esc(f.person)}"]`)
    if (!card) return () => {}
    lit.push(card)
    lit.push(card.querySelector(`.geno-dot[data-kind="${esc(f.marker)}"]`) ?? card.querySelector('.geno-mark') ?? card)
  }
  root.setAttribute('data-focus', f.kind)
  for (const el of lit) el.setAttribute('data-focus-hit', '')
  return () => {
    root.removeAttribute('data-focus')
    for (const el of lit) el.removeAttribute('data-focus-hit')
  }
}

/**
 * The chart's side: keeps the root's attributes in step with the store without re-rendering the chart. `rootRef` is the
 * element that holds the cards and the lines. A card that appears later (a pan brings it in) is picked up on the next change.
 */
export function useChartFocusDom(rootRef: { current: HTMLElement | null }) {
  useEffect(() => {
    let undo = () => {}
    const sync = () => {
      undo()
      const root = rootRef.current
      undo = root ? applyChartFocus(root, current) : () => {}
    }
    sync()
    const off = subscribeChartFocus(sync)
    return () => { off(); undo() }
  }, [rootRef])
}

/**
 * The panel's side: handlers for the row that points at something: the pointer on it (a finger pressing it too), the
 * keyboard on it, and nothing once it leaves, loses focus or unmounts. `point` is called with nothing to point at.
 */
export function useRowChartFocus(point: () => void) {
  const mine = useRef(false)
  const pointer = useRef(point)
  useEffect(() => { pointer.current = point })
  const on = useCallback(() => { mine.current = true; pointer.current() }, [])
  const off = useCallback(() => { if (mine.current) { mine.current = false; clearChartFocus() } }, [])
  useEffect(() => () => { if (mine.current) clearChartFocus() }, [])
  return {
    onPointerEnter: on,
    onPointerLeave: off,
    onPointerCancel: off,
    onFocus: (e: FocusEvent) => { if ((e.target as Element).matches?.(':focus-visible')) on() },
    onBlur: (e: FocusEvent) => { if (!(e.currentTarget as Element).contains(e.relatedTarget as Node | null)) off() },
  }
}
