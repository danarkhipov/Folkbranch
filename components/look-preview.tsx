'use client'
// A look of the chart on real people: the chart's own cards and lines, drawn small and not to be pressed, so what is seen
// here is what the chart will be. Only the few people it is given are laid out, whatever the size of the family.
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '@/lib/client'
import { useChartLayers } from '@/lib/chart-layers'
import { chartStyleOf, type ChartLook } from '@/lib/chart-look'
import { CAPTION_W, CARD_W } from '@/lib/graph/metrics'
import { layoutAside, type Layout } from '@/lib/graph/layout'
import type { Graph } from '@/lib/types'
import { cn } from '@/lib/utils'
import { lookAt } from './chart-cards'
import { lineScale } from './chart-view'
import { frameProps } from './chart-frame'
import { sheetProps } from './chart-style'
import { CARD_FULL, Lines, PersonCard, type ChartActions } from './graph-parts'
import { FamilyDots, UnionEndMarks } from './graph-hits'

/** A card with a name of two lines and its years, from its top to the last line. */
const CARD_TALL = 161
const AIR = 14
/** Under the label in the corner. */
const TOP = 26
const NO_PAIRS: ReadonlySet<string> = new Set()
const NO_IDS: string[] = []

const boxOf = (layouts: Layout[]) => {
  const cards = layouts.flatMap((l) => [...l.cards.values()])
  const xs = cards.map((c) => c.x), ys = cards.map((c) => c.y)
  const x = Math.min(...xs) - CAPTION_W / 2, y = Math.min(...ys) - 8
  return { x, y, w: Math.max(...xs) + CAPTION_W / 2 - x, h: Math.max(...ys) + CARD_TALL - y }
}

export function LookPreview({ graph, look, label, compact = false, maxZoom = 1, className }: { graph: Graph; look: ChartLook; /** Said under the picture's corner and to a screen reader. */ label: string; compact?: boolean; maxZoom?: number; className?: string }) {
  const { rootsBelow, lang, dates } = useApp()
  const layers = useChartLayers()
  const ground = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ground.current!
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const style = chartStyleOf(look)
  const layout = useMemo(() => layoutAside(graph, { rootsBelow, print: compact, style }), [graph, rootsBelow, compact, style])
  // The room both ways of leading the lines need: choosing between them moves the people, never the whole picture.
  const box = useMemo(() => {
    return boxOf([true, false].map((straight) => layoutAside(graph, { rootsBelow, print: compact, style: { straight } })))
  }, [graph, compact, rootsBelow])
  const k = Math.max(0.05, Math.min(maxZoom, (size.w - 2 * AIR) / box.w, (size.h - AIR - TOP) / box.h))
  const x = (size.w - box.w * k) / 2 - box.x * k, y = TOP + (size.h - TOP - AIR - box.h * k) / 2 - box.y * k
  const { detail, lbl, mk, face } = lookAt(k)
  const far = detail !== CARD_FULL
  // Nothing here is pressed (the picture is inert), so no handler is ever asked for.
  const acts = useRef({} as ChartActions)
  const families = useMemo(() => [...Map.groupBy(layout.edges, (e) => e.familyKey)], [layout])
  const frame = frameProps(layout.style), sheet = sheetProps(style.sheet)
  return (
    <div ref={ground} role="img" aria-label={label} data-look-preview {...sheet} className={cn('look-sheet min-h-0 min-w-0', className)}
      style={{ ...sheet.style, '--k': k, '--tx': `${x}px`, '--ty': `${y}px` } as React.CSSProperties}>
      {size.w > 0 && (
        <div inert {...frame} className={cn('world', far && 'far', !layers.dates && 'no-dates', 'no-kin')}
          style={{ ...frame.style, transform: `translate(${x}px, ${y}px) scale(${k})`, '--ln': lineScale(k) } as React.CSSProperties}>
          <svg className="links" width="1" height="1">
            <Lines families={families} unions={layout.unions} active={null} hotPairs={NO_PAIRS as Set<string>} lightMode="none" selIds={NO_PAIRS as Set<string>} hoverIds={NO_IDS} wave={null} chart={layout.style} />
          </svg>
          {graph.persons.map((p) => {
            const c = layout.cards.get(p.id)
            return c && <PersonCard key={p.id} p={p} left={c.x - CARD_W / 2} top={c.y} className={cn('pcard', `sex-${p.sex}`, !p.living && 'dead', p.certainty === 'assumed' && 'assumed', p.hidden && 'hidden-p')} selected={false} canEdit={false} rootsBelow={rootsBelow} lang={lang} dates={dates} acts={acts} detail={detail} lbl={lbl} mk={mk} face={face} still photo={layers.photos} faces={layout.style.faces} />
          })}
          <svg className="hits" width="1" height="1"><FamilyDots unions={layout.unions} dotR={layout.style.dotR} active={null} canEdit={false} acts={acts} drop={null} /></svg>
          <svg className="union-marks" width="1" height="1"><UnionEndMarks unions={layout.unions} scale={layout.style.endMarkScale} canEdit={false} acts={acts} /></svg>
        </div>
      )}
    </div>
  )
}
