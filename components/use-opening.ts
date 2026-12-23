'use client'
// How the app opens under the loader: in steps, each short, so the page is never held long enough for the loader to be seen
// to wait, and a press or a scroll is answered. First the order of the chart's rows is found in a worker, then the bars and
// the tools are drawn, then the chart, its people a few at a time (useArrival). After the opening everything is drawn at once, as before.
import { startTransition, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { chartLayout } from '@/lib/graph/layout'
import { useChartStyle } from './chart-style'
import { orderAhead } from '@/lib/graph/order-ahead'
import type { Graph } from '@/lib/types'
import { progress, progressMark, STEP } from './ui/loader-progress'

/** Runs `fn` in a task of its own, after the frame that shows what has just been drawn. Returns how to call it off. */
export function afterPaint(fn: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const frame = requestAnimationFrame(() => { timer = setTimeout(fn, 0) })
  return () => { cancelAnimationFrame(frame); clearTimeout(timer) }
}

/** The steps in order: only the loader; the main bar; the tools around the chart; the chart too. */
const STEPS = ['wait', 'bar', 'tools', 'all'] as const

/** The step the opening is at, as `at(step)`: whether it has come that far. `chart` off (the map): everything at once. */
export function useOpening({ graph, pins, rootsBelow, chart }: { graph: Graph | undefined; /** Where cards were put by hand; undefined while not known yet. */ pins: Record<string, number> | undefined; rootsBelow: boolean; chart: boolean }) {
  const [step, setStep] = useState(0)
  const style = useChartStyle()
  useEffect(() => {
    if (step || !graph || !pins) return
    const stop = new AbortController()
    // The data is here: the loader's step of the people begins.
    progress(STEP.people, 0, PLACED, STEP_SHARE)
    void (chart ? orderAhead(graph, pins, stop.signal) : Promise.resolve()).then(() => { if (!stop.signal.aborted) startTransition(() => setStep(chart ? 1 : STEPS.length - 1)) })
    return () => stop.abort()
  }, [step, graph, pins, chart])
  const next = useEffectEvent(() => {
    // Between the tools and the chart: the chart is laid out now, so that drawing it is a step without it.
    if (STEPS[step] === 'tools' && graph && pins) chartLayout(graph, rootsBelow, pins, style)
    startTransition(() => setStep(step + 1))
  })
  useEffect(() => { if (step) { progressMark(STEPS[step]); progress(STEP.people, step * STEP_SHARE, PLACED, STEP_SHARE) } }, [step])
  useEffect(() => { if (step && step < STEPS.length - 1) return afterPaint(next) }, [step])
  return useCallback((name: (typeof STEPS)[number]) => step >= STEPS.indexOf(name), [step])
}

/** The loader's step of the people (components/ui/loader-progress.ts), in thousandths: the steps above take the first part, the people the rest. */
const PLACED = 1000, STEP_SHARE = 100, PEOPLE_FROM = (STEPS.length - 1) * STEP_SHARE

/** The work one step may be before the next brings fewer, and under which it brings more. */
const LONG_MS = 45, SHORT_MS = 25
const FIRST = 6
/** Where frames come seldom (a device saving power), steps alone would take long: after this, the rest come together. */
const STEPS_MS = 1200
let slowest = 0
/** The longest step of the opening so far, in ms: how the device copes (components/chart-reveal.ts). */
export const slowestStep = () => slowest

/**
 * How many of `total` are drawn now: all of them, unless `gradual`, when they come a few at a time, as many as the device
 * manages in a short step. `onAll` is called once they are all here.
 */
export function useArrival(total: number, gradual: boolean, onAll?: () => void) {
  const [count, setCount] = useState(gradual ? 0 : Infinity)
  const size = useRef(FIRST), since = useRef(0)
  // The last step: when it was asked for, and how long it took to render.
  const asked = useRef(0), drew = useRef(0)
  useLayoutEffect(() => {
    drew.current = performance.now() - asked.current
    if (gradual && count !== Infinity && total) progress(STEP.people, PEOPLE_FROM + Math.round((PLACED - PEOPLE_FROM) * Math.min(1, count / total)), PLACED, Math.max(1, Math.round((PLACED - PEOPLE_FROM) * size.current / total)))
  }, [count]) // eslint-disable-line react-hooks/exhaustive-deps
  const next = useEffectEvent((paint: number) => {
    const now = performance.now()
    if (!asked.current) since.current = now
    else {
      const took = drew.current + paint
      slowest = Math.max(slowest, took)
      size.current = took < SHORT_MS ? size.current * 2 : took > LONG_MS ? Math.max(FIRST, size.current >> 1) : size.current
    }
    if (count >= total) { progressMark('placed'); setCount(Infinity); onAll?.(); return }
    asked.current = now
    setCount(now - since.current > STEPS_MS ? total : count + size.current)
  })
  useEffect(() => {
    if (count === Infinity) return
    let timer: ReturnType<typeof setTimeout> | undefined
    // From the frame's start to a task after it: the style, layout and paint of what came last. Waiting for the frame is not work.
    const frame = requestAnimationFrame(() => { const at = performance.now(); timer = setTimeout(() => next(performance.now() - at), 0) })
    return () => { cancelAnimationFrame(frame); clearTimeout(timer) }
  }, [count, total])
  return count
}
