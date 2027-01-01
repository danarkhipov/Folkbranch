'use client'
// What the file will look like: a small drawing made by the export's own code, redrawn when a setting changes and drawn
// finer when looked at closely. Until it is ready, a blank sheet of the same shape stands in its place.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { IconButton } from '@/components/ui/icon-button'
import { frameUp } from '../ui/window-swap'
import { Loader } from '@/components/ui/loader'
import { cn } from '@/lib/utils'
import { ExportCancelled } from '@/lib/export/progress'
import { Notice } from '@/components/ui/notice'

export interface PreviewJob {
  /** Whom and what it is a drawing of. A drawing of other people, or of another way of saving, is never left standing in. */
  of: readonly unknown[]
  /** The whole drawing at scale 1, in the chart's units or the paper's points. */
  width: number
  height: number
  /** Never drawn finer than this when it is looked at whole: the file itself is not. Close up, a part is drawn as fine as the screen shows it. */
  maxScale: number
  /** No background of its own: shown over a chequered ground. */
  transparent?: boolean
  /** The whole drawing at `scale` pixels a unit, or only `view` of it (in the drawing's units) at the same scale. */
  draw: (scale: number, signal: AbortSignal, view?: { x: number; y: number; w: number; h: number }) => Promise<Blob>
}

/** The largest drawing made for looking at: iOS refuses a canvas near 16.7 million pixels. */
const MAX_SIDE = 4096, MAX_AREA = 10_000_000
const PAD = 12, MAX_ZOOM = 8
/** Looked at closer than this, the part in view is drawn again at the size it is seen, over the whole drawing. */
const CLOSE = 1.1
/** The part drawn reaches this far past what is in view (of its width and height) on each side, so a small move needs no new drawing. */
const AROUND = 0.35
const CHEQUERED = 'repeating-conic-gradient(#e6e0d2 0 25%, #fff 0 50%) 0 0 / 16px 16px'

/** Scales in eighth-octave steps (9%), so a window resized by a few pixels is not drawn again and a drawing is never more than 9% coarser than the screen. */
const step = (v: number) => 2 ** (Math.ceil(Math.log2(v) * 8 - 1e-9) / 8)

type Rect = { x: number; y: number; w: number; h: number }
const covers = (a: Rect, b: Rect) => a.x <= b.x + 1e-6 && a.y <= b.y + 1e-6 && a.x + a.w >= b.x + b.w - 1e-6 && a.y + a.h >= b.y + b.h - 1e-6

/** The whole drawing of the newest `job` at `scale`, and the job whose drawing failed. Nothing is begun while `paused`. */
function useWholeDrawing(job: PreviewJob, scale: number, paused: boolean) {
  const [drawn, setDrawn] = useState<{ url: string; job: PreviewJob; scale: number } | null>(null)
  const [failed, setFailed] = useState<PreviewJob | null>(null)
  const first = useRef(true)
  // What the drawing on the screen was made from: after a pause, nothing is drawn again that is still up to date.
  const done = useRef<{ job: PreviewJob; scale: number } | null>(null)
  useEffect(() => {
    if (!scale || paused || (done.current?.job === job && done.current.scale === scale)) return
    const stop = new AbortController()
    // A few changes in a row (a slider of a colour, a window being turned) make one drawing, not each its own.
    // The first one has nothing to wait for.
    const timer = setTimeout(() => {
      first.current = false
      job.draw(scale, stop.signal).then((blob) => {
        if (stop.signal.aborted) return
        done.current = { job, scale }
        setDrawn({ url: URL.createObjectURL(blob), job, scale })
        setFailed(null)
      }).catch((error) => {
        if (!stop.signal.aborted && !(error instanceof ExportCancelled)) setFailed(job)
      })
    }, first.current ? 0 : 180)
    return () => { clearTimeout(timer); stop.abort() }
  }, [job, scale, paused])
  useEffect(() => () => { if (drawn) URL.revokeObjectURL(drawn.url) }, [drawn])
  return { drawn, failed }
}

export function PrintPreview({ job, label, words, geometry, className, fitHeight, paused = false }: {
  job: PreviewJob
  label: string
  words: { drawing: string; failed: string; zoomIn: string; zoomOut: string; whole: string }
  /** Where the page, the chart and the key stand, for the browser checks. */
  geometry: string
  className?: string
  /** The box is as tall as the drawing needs at its width (within the class's limits), not as tall as its place. */
  fitHeight?: boolean
  /** A file is being made: no drawing is begun or finished meanwhile, for the two at once made the file twice as slow.
   *  What is on the screen stays, and what is out of date is drawn after. */
  paused?: boolean
}) {
  const [swapped] = useState(frameUp)
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = box.current!
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const fit = Math.max(0, Math.min((size.w - 2 * PAD) / job.width, (size.h - 2 * PAD) / job.height))
  const w = job.width * fit, h = job.height * fit

  const [view, setView] = useState({ z: 1, x: 0, y: 0 })
  // A drawing of another shape is looked at whole again.
  const shape = `${Math.round(job.width)} ${Math.round(job.height)}`
  const [seen, setSeen] = useState(shape)
  if (seen !== shape) { setSeen(shape); setView({ z: 1, x: 0, y: 0 }) }

  const dpr = typeof window === 'undefined' ? 1 : Math.min(3, window.devicePixelRatio || 1)
  // The whole drawing is made for looking at it whole.
  const scale = fit ? Math.min(job.maxScale, step(fit * dpr), MAX_SIDE / Math.max(job.width, job.height), Math.sqrt(MAX_AREA / (job.width * job.height))) : 0

  const { drawn, failed } = useWholeDrawing(job, scale, paused)
  const ready = drawn?.job === job && drawn.scale === scale
  // While the new drawing is made, the last one stays only if it is of the same people in the same shape (a colour or a
  // texture changed): otherwise it would pass for the new choice, or be stretched into it.
  const kept = drawn && (drawn.job === job || (drawn.job.of.every((v, i) => v === job.of[i]) && Math.abs(drawn.job.width / drawn.job.height - job.width / job.height) < 0.005)) ? drawn : null
  const broken = failed === job

  // The part in view, in the drawing's units: what a close look needs to be drawn finer than the whole is.
  const inView: Rect | null = fit && size.w ? (() => {
    const half = (extent: number, around: number, stage: number) => [stage / 2 + (-extent / 2 - around) / view.z, stage / 2 + (extent / 2 - around) / view.z]
    const [x0, x1] = half(size.w, view.x, w), [y0, y1] = half(size.h, view.y, h)
    const l = Math.max(0, x0), t = Math.max(0, y0), r = Math.min(w, x1), b = Math.min(h, y1)
    return r > l && b > t ? { x: l / fit, y: t / fit, w: (r - l) / fit, h: (b - t) / fit } : null
  })() : null
  // How fine the screen shows it, a unit of the drawing to this many pixels.
  const need = fit * view.z * dpr
  const close = view.z > CLOSE && !!inView && ready
  const [detail, setDetail] = useState<{ url: string; job: PreviewJob; scale: number; wanted: number; at: Rect } | null>(null)
  const have = detail && detail.job === job && (detail.scale >= need * 0.99 || detail.wanted >= need * 0.99) && inView && covers(detail.at, inView) ? detail : null
  useEffect(() => {
    if (!close || have || !inView || paused) return
    const stop = new AbortController()
    // Drawn when the move is over: a pinch or a drag is not drawn at every step.
    const timer = setTimeout(() => {
      // The scale the screen needs, never past what one canvas holds: a window of this many units, as large as fits, around the view.
      const cap = Math.min(MAX_SIDE, 8192)
      let s = step(need)
      const fits = (k: number, a: number) => Math.min(job.width, inView.w * (1 + 2 * a)) * k <= cap && Math.min(job.height, inView.h * (1 + 2 * a)) * k <= cap && Math.min(job.width, inView.w * (1 + 2 * a)) * Math.min(job.height, inView.h * (1 + 2 * a)) * k * k <= MAX_AREA
      let a = AROUND
      while (a > 0 && !fits(s, a)) a = Math.max(0, a - 0.1)
      while (!fits(s, 0) && s > need / 2) s /= 2 ** 0.125
      const grow = (v: number, extent: number, whole: number) => { const from = Math.max(0, v - extent * a), to = Math.min(whole, v + extent * (1 + a)); return [from, to] as const }
      const [fx, tx] = grow(inView.x, inView.w, job.width), [fy, ty] = grow(inView.y, inView.h, job.height)
      // Edges on whole pixels, so the drawing lies on the screen's pixels and is not smoothed over them.
      const at = { x: Math.floor(fx * s) / s, y: Math.floor(fy * s) / s, w: 0, h: 0 }
      at.w = Math.min(job.width - at.x, Math.ceil((tx - at.x) * s) / s)
      at.h = Math.min(job.height - at.y, Math.ceil((ty - at.y) * s) / s)
      job.draw(s, stop.signal, at).then((blob) => {
        if (stop.signal.aborted) return
        setDetail({ url: URL.createObjectURL(blob), job, scale: s, wanted: need, at })
      }).catch(() => { /* the whole drawing stays: only its sharpness is missing */ })
    }, 160)
    return () => { clearTimeout(timer); stop.abort() }
    // `inView` is a new object on every render: what it holds is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [close, have, job, need, inView?.x, inView?.y, inView?.w, inView?.h, paused])
  useEffect(() => () => { if (detail) URL.revokeObjectURL(detail.url) }, [detail])
  const closeUp = close && detail && detail.job === job ? detail : null

  /** Zoom to `z` keeping the point of the drawing under the pointer (from the middle of the box) where it is. */
  const zoomed = (from: { z: number; x: number; y: number }, z: number, px: number, py: number, dx = 0, dy = 0) => {
    const next = Math.min(MAX_ZOOM, Math.max(1, z))
    const k = next / from.z
    const maxX = Math.max(0, (w * next - size.w) / 2 + PAD), maxY = Math.max(0, (h * next - size.h) / 2 + PAD)
    const hold = (v: number, max: number) => Math.min(max, Math.max(-max, v))
    return { z: next, x: hold(px - (px - from.x) * k + dx, maxX), y: hold(py - (py - from.y) * k + dy, maxY) }
  }
  const at = (clientX: number, clientY: number) => {
    const r = box.current!.getBoundingClientRect()
    return { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 }
  }
  const zoomRef = useRef(zoomed)
  useEffect(() => { zoomRef.current = zoomed })
  useEffect(() => {
    const el = box.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const p = at(e.clientX, e.clientY)
      setView((v) => zoomRef.current(v, v.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), p.x, p.y))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const pressed = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const down = (e: ReactPointerEvent) => {
    if (e.button !== 0 || (e.target as Element).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    fingers.current.set(e.pointerId, at(e.clientX, e.clientY))
    pressed.current = fingers.current.size === 1 ? { x: e.clientX, y: e.clientY, moved: false } : null
  }
  const move = (e: ReactPointerEvent) => {
    const was = fingers.current.get(e.pointerId)
    if (!was) return
    const now = at(e.clientX, e.clientY)
    const others = [...fingers.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p)
    fingers.current.set(e.pointerId, now)
    if (pressed.current && Math.hypot(e.clientX - pressed.current.x, e.clientY - pressed.current.y) > 6) pressed.current.moved = true
    const other = others[0]
    if (other) {
      const before = Math.hypot(was.x - other.x, was.y - other.y), after = Math.hypot(now.x - other.x, now.y - other.y)
      const mx = (now.x + other.x) / 2, my = (now.y + other.y) / 2
      if (before > 0) setView((v) => zoomed(v, v.z * (after / before), mx, my, (now.x - was.x) / 2, (now.y - was.y) / 2))
    } else if (view.z > 1) setView((v) => zoomed(v, v.z, 0, 0, now.x - was.x, now.y - was.y))
  }
  const up = (e: ReactPointerEvent) => {
    if (!fingers.current.delete(e.pointerId)) return
    const tap = pressed.current
    pressed.current = null
    // A press that did not drag looks closer at that place, or back at the whole.
    if (tap && !tap.moved && e.type === 'pointerup') {
      const p = at(e.clientX, e.clientY)
      setView((v) => (v.z > 1 ? { z: 1, x: 0, y: 0 } : zoomed(v, 3, p.x, p.y)))
    }
  }

  const stage = { width: w, height: h, left: (size.w - w) / 2, top: (size.h - h) / 2 }
  return (
    <div
      ref={box} role="group" aria-label={label} aria-busy={!ready && !broken}
      data-print="preview" data-preview={ready ? 'ready' : broken ? 'failed' : 'busy'} data-geometry={geometry} data-zoom={view.z.toFixed(2)} data-detail={!close ? 'none' : have ? 'ready' : 'busy'}
      className={cn('relative touch-none select-none overflow-hidden rounded-lg border border-border bg-paper', view.z > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in', className)}
      style={fitHeight ? { aspectRatio: `${job.width} / ${job.height}` } : undefined}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
    >
      {fit > 0 && (
        <div className="absolute shadow-sm" style={{ ...stage, transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, background: job.transparent ? CHEQUERED : '#fff' }} data-print="page">
          {/* A drawing made in this browser, never a file of the server: next/image has nothing to do for it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {kept && <img src={kept.url} alt="" draggable={false} data-print="drawing" data-scale={kept.scale.toFixed(3)} className={cn('pointer-events-none block size-full [-webkit-touch-callout:none]', kept.job !== job && 'opacity-60')} />}
          {/* Over the whole drawing, the part in view drawn as fine as the screen shows it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {closeUp && <img src={closeUp.url} alt="" draggable={false} data-print="detail" data-scale={closeUp.scale.toFixed(3)} className="pointer-events-none absolute max-w-none [-webkit-touch-callout:none]" style={{ left: `${(closeUp.at.x / job.width) * 100}%`, top: `${(closeUp.at.y / job.height) * 100}%`, width: `${(closeUp.at.w / job.width) * 100}%`, height: `${(closeUp.at.h / job.height) * 100}%` }} />}
        </div>
      )}
      {/* Not while paused: nothing is being drawn then, and its turning mark would slow the file down. */}
      {!ready && !broken && !paused && (!swapped || kept) && (
        // Over the blank sheet the first time, in the corner afterwards, so what is there stays readable.
        <div className={cn('pointer-events-none absolute flex items-center gap-2 text-xs text-ink-soft', kept ? 'left-2 top-2 rounded-md bg-background/90 px-2 py-1 shadow-sm' : 'inset-0 flex-col justify-center')}>
          <Loader label={words.drawing} size={kept ? 20 : 40} />
        </div>
      )}
      {broken && (
        // An inline message of the preview itself, not a toast: it stays as long as the drawing is missing.
        <div className="pointer-events-none absolute inset-x-2 top-2 rounded-md bg-background/95 px-2 py-1 text-center">
          <Notice>{words.failed}</Notice>
        </div>
      )}
      <div className="absolute bottom-2 right-2 flex gap-0.5 rounded-lg border border-border bg-white text-xs shadow-sm">
        {/* Looking at the whole, only "closer" has anything to do: the others stay out of the drawing's way. */}
        {view.z > 1 && <IconButton action="zoomOut" size="xs" aria-label={words.zoomOut} title={words.zoomOut} onClick={() => setView((v) => zoomed(v, v.z / 1.6, 0, 0))} />}
        <IconButton action="zoomIn" size="xs" aria-label={words.zoomIn} title={words.zoomIn} disabled={view.z >= MAX_ZOOM} onClick={() => setView((v) => zoomed(v, v.z * 1.6, 0, 0))} />
        {view.z > 1 && <IconButton action="fit" size="xs" aria-label={words.whole} title={words.whole} onClick={() => setView({ z: 1, x: 0, y: 0 })} />}
      </div>
    </div>
  )
}
