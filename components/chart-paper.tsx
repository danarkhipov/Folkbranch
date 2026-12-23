'use client'
import { memo, type Ref } from 'react'
import type { SheetPattern } from '@/lib/chart-sheet'
import { GRID_SHEETS, PAPER_SHEETS, sheetAt, sheetSize, type PaperSheet } from '@/lib/graph/paper'

const sheetsOf = (pattern?: string) => (pattern === 'grid' ? GRID_SHEETS : PAPER_SHEETS)

/**
 * The dotted (or squared) paper under the chart. It is moved and scaled by the very transform of the chart (movePaper), so the two go
 * together in every frame, a button's animated zoom included. Each row of dots is a dotted stroke, not a repeated picture:
 * Safari rounds the step of anything it repeats (a background, an SVG pattern) to a pixel, and the dots tremble as it zooms.
 */
export const ChartPaper = memo(function ChartPaper({ ref, pattern = 'dots' }: { ref: Ref<HTMLDivElement>; pattern?: SheetPattern }) {
  return (
    <div ref={ref} className="paper" data-pattern={pattern} aria-hidden>
      {sheetsOf(pattern).map(({ step, dot }, i) => <svg key={i} strokeWidth={dot} strokeDasharray={pattern === 'grid' ? undefined : `0 ${step}`} />)}
    </div>
  )
})

/** A sheet that is not seen is hidden, not only transparent: it then takes no memory. */
const seen = (opacity: number) => ({ opacity: String(opacity), visibility: opacity ? 'visible' : 'hidden' })
type Look = ReturnType<typeof seen> & { transform: string }

interface View { x: number; y: number; k: number }
/** What the next move of a paper has to know: the fades under way, to be stopped, and which sheets are drawn, for what size, and how the seen ones lie. */
const papers = new WeakMap<HTMLElement, { pattern?: string; fades: Animation[]; drawn: Set<number>; shown: Map<number, Look>; w: number; h: number }>()
const FADE_STEPS = 24
const BAND = 6

/**
 * Puts the paper where the chart goes: the same transform, and the same transition while the chart has one. Call it before the
 * chart's own transform is set. `room` is the canvas's size, handed in: asking the page for it here would lay it out once more a frame.
 */
export function movePaper(paper: HTMLElement, world: HTMLElement, room: { w: number; h: number }, to: View) {
  const { pattern } = paper.dataset
  if (pattern === 'none') return
  const PAPER = sheetsOf(pattern), apart = PAPER[0].step, squares = pattern === 'grid'
  const { w: W, h: H } = room, w = sheetSize(W, apart), h = sheetSize(H, apart)
  const sheets = [...paper.children] as SVGSVGElement[]
  const state = papers.get(paper) ?? { fades: [], drawn: new Set<number>(), shown: new Map<number, Look>(), w: 0, h: 0 }
  papers.set(paper, state)
  if (state.pattern !== pattern) { Object.assign(state, { pattern, drawn: new Set(), shown: new Map() }); for (const s of sheets) s.style.visibility = 'hidden' }
  if (state.w !== w || state.h !== h) { Object.assign(state, { w, h }); state.drawn.clear() }
  const animate = world.classList.contains('animate')
  paper.classList.toggle('animate', animate)
  paper.classList.toggle('fit-move', world.classList.contains('fit-move'))
  let from = to, timing: { duration: number; easing: string } | null = null
  if (animate) {
    // Where the paper really is: a press during a move starts from the middle of it.
    const now = getComputedStyle(paper)
    if (now.transform !== 'none') { const m = new DOMMatrix(now.transform); from = { x: m.e, y: m.f, k: m.a } }
    timing = { duration: parseFloat(now.transitionDuration) * 1000, easing: now.transitionTimingFunction }
  }
  for (const fade of state.fades) fade.cancel()
  state.fades = []
  // A sheet is drawn when it is first needed. In bands of rows: the browser then
  // draws only the bands in view, and there are few of them to restyle with the cards when the chart's label size steps.
  const draw = (i: number) => {
    if (state.drawn.has(i)) return
    state.drawn.add(i)
    const { step } = PAPER[i]
    sheets[i].setAttribute('width', String(w)); sheets[i].setAttribute('height', String(h))
    const bands = (length: number, line: (at: number) => string) => Array.from({ length: Math.ceil(length / step / BAND) }, (_, band) =>
      `<path d="${Array.from({ length: BAND }, (_, row) => line((band * BAND + row + 0.5) * step)).join('')}"/>`).join('')
    sheets[i].innerHTML = bands(h, (y) => `M${squares ? 0 : step / 2} ${y}H${w}`) + (squares ? bands(w, (x) => `M${x} 0V${h}`) : '')
  }
  const look = (sheet: PaperSheet, { x, y, k }: View): Look => ({
    ...seen(sheet.opacity(k)),
    transform: `translate(${sheetAt(sheet, (W / 2 - x) / k, w, apart)}px,${sheetAt(sheet, (H / 2 - y) / k, h, apart)}px) scale(${sheet.scale})`,
  })
  paper.style.transform = `translate(${to.x}px,${to.y}px) scale(${to.k})`
  PAPER.forEach((sheet, i) => {
    const shown = sheet.opacity(to.k) > 0
    if (shown) draw(i)
    if (!shown && !state.shown.has(i)) return
    // Only what is new: a frame of a zoom mostly changes nothing here.
    const next = look(sheet, to), was = state.shown.get(i), s = sheets[i].style
    if (next.opacity !== was?.opacity) { s.opacity = next.opacity; s.visibility = next.visibility }
    if (next.transform !== was?.transform) s.transform = next.transform
    if (shown) state.shown.set(i, next)
    else state.shown.delete(i)
  })
  if (!timing || (from.x === to.x && from.y === to.y && from.k === to.k)) return
  // On the way the sheets fade, and keep under the view, by the moment's zoom and place, which the chart's transition changes
  // evenly under its easing. In jumps: a sheet may only be moved by whole steps of its dots.
  const way = Array.from({ length: FADE_STEPS + 1 }, (_, n): View => { const f = n / FADE_STEPS; return { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f, k: from.k + (to.k - from.k) * f } })
  state.fades = PAPER.flatMap((sheet, i) => {
    if (!way.some((v) => sheet.opacity(v.k))) return []
    draw(i)
    return [sheets[i].animate(way.map((v) => ({ ...look(sheet, v), easing: 'step-end' })), timing)]
  })
}
