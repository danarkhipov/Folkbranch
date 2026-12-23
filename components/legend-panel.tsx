'use client'
// One legend for the chart and the map: a panel beside the right rail, opened and closed by the legend button on it
// (LegendButton in chart-bars), in the same place in both views. Its header stays; the list unfolds under it.
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BookMarked } from 'lucide-react'
import { useEscape } from './hooks/use-escape'
import { useApp } from '@/lib/client'
import { cn } from '@/lib/utils'
import { useLegendRight } from './legend-anchor'
import { setLegendOpen, setLegendTab, type LegendTab, type LegendView } from '@/lib/legend-open'
import { CIVIL_DASH, endMarks, LINE_DASH, type Swatch } from '@/lib/legend-symbols'

export function useMedia(query: string) {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query), change = () => setOn(m.matches)
    change(); m.addEventListener('change', change)
    return () => m.removeEventListener('change', change)
  }, [query])
  return on
}

export interface LegendTabDef { id: LegendTab; label: string; content: ReactNode }

/** Closes the legend and gives focus back to its button on the rail. */
export function closeLegend(view: LegendView) {
  setLegendOpen(view, false)
  document.querySelector<HTMLElement>('.view-tools .legend-toggle')?.focus()
}

export function LegendPanel({ open, view, summary, className, tabs, tab, children }: {
  /** Opened and closed by the legend button on the right rail. */
  open: boolean
  view: LegendView
  /** What the legend holds, in a few words, under its title. */
  summary?: string
  className?: string
  /** Two or more tabs, with the one showing; a single section needs none and goes in `children`. */
  tabs?: LegendTabDef[]
  tab?: LegendTab
  children?: ReactNode
}) {
  const { t } = useApp()
  const right = useLegendRight()
  // A tap on the rail may leave keyboard focus on the canvas or body.
  useEscape((event) => {
    if (event.target instanceof Element && !event.target.matches('body, .canvas, .world')) return
    event.preventDefault()
    closeLegend(view)
  }, { enabled: open, ignoreHandled: true, unlessOpen: '[role=dialog], [role=menu], [role=listbox], [data-radix-popper-content-wrapper]' })
  const shown = tabs?.length ? tabs.find((x) => x.id === tab) ?? tabs[0] : null
  return (
    <section id="view-legend" className={cn('float legend-panel', className)} data-open={open || undefined} style={{ '--legend-right': `${right}px` } as React.CSSProperties} aria-label={t('Legend_panel')} inert={!open || undefined}
      onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); closeLegend(view) } }}>
      <div className="legend-body">
        <div className="min-h-0 overflow-hidden">
          <div className="legend-head flex items-center gap-2 py-2 pl-3 pr-3">
            <BookMarked size={16} className="flex-none text-ink-soft" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block font-serif text-[15px] font-medium leading-tight">{t('Legend_panel')}</span>
              {summary && <span className="legend-summary block text-sm leading-snug text-ink-soft">{summary}</span>}
            </span>
          </div>
          {tabs && tabs.length > 1 && (
            <Tabs value={shown?.id} onValueChange={(id) => setLegendTab(view, id as LegendTab)} className="gap-0">
              <TabsList aria-label={t('Legend_panel')} className="mx-3 mt-2 flex">
                {tabs.map((x) => (
                  <TabsTrigger key={x.id} value={x.id} id={`legend-tab-${view}-${x.id}`} aria-controls={`legend-tabpanel-${view}`} className="legend-tab h-auto min-h-(--h-xs) min-w-0 flex-1 basis-0 px-2 py-1 text-sm leading-snug font-normal whitespace-normal [overflow-wrap:anywhere]">{x.label}</TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
          <LegendList open={open} tabbed={!!tabs && tabs.length > 1} view={view} tabId={shown?.id}>{shown ? shown.content : children}</LegendList>
        </div>
      </div>
    </section>
  )
}

/** The list under the header: it scrolls, and fades at the bottom only while there is more below. */
function LegendList({ open, tabbed, view, tabId, children }: { open: boolean; tabbed: boolean; view: LegendView; tabId?: LegendTab; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  const shut = useRef(!open)
  useEffect(() => { shut.current = !open })
  const measure = () => { const el = box.current; if (el && !shut.current) setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 2) }
  // A closed legend is not looked at, so it is not measured (a read of its size lays the whole page out, on every render of the chart).
  // Opened, or changed while open, it is read in a frame of its own.
  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(measure)
    return () => cancelAnimationFrame(frame)
  })
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return <div ref={box} onScroll={measure} className="legend-list overflow-y-auto px-3 pt-1.5" data-more={more || undefined} inert={!open || undefined}
    {...(tabbed ? { role: 'tabpanel', id: `legend-tabpanel-${view}`, 'aria-labelledby': `legend-tab-${view}-${tabId}`, tabIndex: 0 } : {})}>{children}</div>
}

/** A heading inside a legend: a colour dot, when there is one, and the words. */
export function LegendGroup({ title, color, children }: { title: string; color?: string; children: ReactNode }) {
  return (
    <div className="mb-2 last:mb-0">
      <h4 className="mb-0.5 flex items-center gap-1.5 text-sm font-medium text-ink-soft">
        {color && <span className="size-2 flex-none rounded-full" style={{ background: color }} aria-hidden />}
        <span className="truncate">{title}</span>
      </h4>
      <ul className="flex flex-col">{children}</ul>
    </div>
  )
}

/**
 * One row: the mark as the view draws it, what it means, and a count when there is one. A long meaning wraps onto a
 * second line rather than losing its end; the mark and the count stay level with its middle.
 */
export function LegendRow({ mark, label, count, title, countTitle, wideMark = false }: { mark: ReactNode; label: string; count?: number; title?: string; countTitle?: string; /** Every row wraps now; kept so callers need not change. */ wrap?: boolean; wideMark?: boolean }) {
  return (
    <li className="flex min-h-7 items-center gap-2" title={title ?? label}>
      <span className={cn('flex flex-none justify-center', wideMark ? 'w-7' : 'w-5')}>{mark}</span>
      <span className="min-w-0 flex-1 py-0.5 text-sm leading-snug text-ink [overflow-wrap:anywhere]">{label}</span>
      {count !== undefined && <span className="min-w-5 text-right text-sm text-ink-soft tabular-nums" title={countTitle}>{count}</span>}
    </li>
  )
}

/** A symbol of the chart as the chart draws it: a portrait ring, or a stretch of line with its dashes, dot and slashes. */
export function SymbolMark({ swatch }: { swatch: Swatch }) {
  if ('ring' in swatch) return <span className={cn('legend-ring', `sex-${swatch.ring}`, swatch.assumed && 'assumed')} aria-hidden />
  const dash = (swatch.line === 'civil' ? CIVIL_DASH : LINE_DASH[swatch.line])?.join(' ')
  return (
    <svg width="28" height="14" viewBox="-14 -7 28 14" className="legend-svg" aria-hidden>
      <path d="M-13 0H13" className={swatch.union ? 'union' : 'line'} strokeDasharray={dash} />
      {swatch.dot && <circle cx="0" cy="0" r="4" className={cn('dot', swatch.dot === 'open' && 'open')} />}
      {swatch.slashes && <path d={endMarks(5, 0, swatch.slashes)} className="union-end" />}
    </svg>
  )
}
