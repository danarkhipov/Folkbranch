'use client'
// The chart's layers and the legend of its genogram markers. The layers sit in the view's corner where the map keeps
// its own, and work the same way: each row changes the chart at once, and the choice stays on this device.
// The legend lists only what the chart now shows: the markers of the people in
// view, in the categories left on. What a reader may not see never reaches the page, so it never reaches the legend.
import { SelectionActions } from '@/components/ui/selection-actions'
import { memo, useMemo } from 'react'
import { Layers } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { SwitchRow } from '@/components/ui/switch'
import { useApp, useT } from '@/lib/client'
import { chartLayersChanged, resetChartLayers, setChartLayers, useChartLayers, useVisibleTieLegend } from '@/lib/chart-layers'
import { chartMarks, colorOf, catalogueCategory, legendOf, MARKER_CATEGORIES, OWN_COLOR, type MarkerColor } from '@/lib/genogram'
import { tieSwatch, TIE_SWATCH_W, TIE_SWATCH_H } from '@/lib/graph/ties'
import { useTieWords } from './tie-controls'

import { LegendGroup, LegendPanel, LegendRow, SymbolMark, type LegendTabDef } from './legend-panel'
import { useLegendOpen, useLegendTab } from '@/lib/legend-open'
import { SYMBOLS, symbolInStyle } from '@/lib/legend-symbols'
import { chartColorVars } from '@/lib/graph/edge-paths'
import { useChartStyle } from './chart-style'
import { peopleWords } from '@/lib/names'
import { translate } from '@/lib/i18n'

import { useMarkerKinds, useMarkerWords } from './use-marker-kinds'
import { MarkerBadge } from './marker-badge'
import { Button } from '@/components/ui/button'
import { CheckMark } from '@/components/ui/checkbox'

/** The categories that the cards this person can see carry, in catalogue order, then the archive's own. */
function useCategoriesInUse() {
  const { graph } = useApp()
  const { byId } = useMarkerKinds()
  return useMemo(() => {
    const used = new Map<string, MarkerColor>()
    for (const p of graph.persons) for (const m of p.markers ?? []) { const k = byId.get(m.kind); if (k) used.set(k.category, k.color) }
    const order = (c: string) => { const i = MARKER_CATEGORIES.findIndex((x) => x.id === c); return i < 0 ? MARKER_CATEGORIES.length : i }
    return [...used].sort(([a], [b]) => order(a) - order(b))
  }, [graph, byId])
}

export function ChartLayers({ phone }: { phone: boolean }) {
  const t = useT()
  const layers = useChartLayers()
  const words = useMarkerWords()
  const categories = useCategoriesInUse().filter(([id]) => id !== 'health')
  const ids = categories.map(([id]) => id)
  const other = layers.hidden.filter(id => !ids.includes(id))
  const changed = chartLayersChanged(layers)
  const toggle = (c: string) => setChartLayers({ hidden: layers.hidden.includes(c) ? layers.hidden.filter((x) => x !== c) : [...layers.hidden, c] })
  return (
    <Popover surface="view">
      <PopoverTrigger asChild>
        <Button type="button" variant="bar" className="relative" aria-label={t('Chart layers')} title={changed && !layers.rowYears ? t('Chart layers: something is turned off') : t('Chart layers')} data-hint={t('The genogram, the legend, photos, years and kinship on the chart.')}>
          <Layers size={16} />
        </Button>
      </PopoverTrigger>
      <PopoverContent side={phone ? "bottom" : "left"} align="end" collisionPadding={8} className="chart-layers max-h-[min(var(--radix-popover-content-available-height),calc(var(--app-h)-16px))] overflow-y-auto p-3 text-sm">
        <div className="mb-1 flex items-baseline justify-between gap-2">
          <h3 className="font-serif text-base text-ink">{t('Chart layers')}</h3>
          {changed && <Button type="button" variant="link" size="sm" onClick={resetChartLayers}>{t('Reset')}</Button>}
        </div>
        <div className="flex flex-col divide-y divide-border">
          <SwitchRow title={t('Genogram')} description={t('Markers beside each portrait and the relationship lines between people')} checked={layers.markers} onChange={(on) => setChartLayers({ markers: on })} />
          {layers.markers && <SwitchRow title={t('Relationship lines')} checked={layers.ties} onChange={(on) => setChartLayers({ ties: on })} />}
          {layers.markers && <SwitchRow title={t('Health')} checked={!layers.hidden.includes('health')} onChange={() => toggle('health')} />}
          <SwitchRow title={t('Photos')} description={t('Off: a drawn portrait instead of the photo')} checked={layers.photos} onChange={(on) => setChartLayers({ photos: on })} />
          <SwitchRow title={t('Life dates')} checked={layers.dates} onChange={(on) => setChartLayers({ dates: on })} />
          <SwitchRow title={t('Birth years by row')} description={t('From the earliest to the latest known birth in each row')} checked={layers.rowYears} onChange={(rowYears) => setChartLayers({ rowYears })} />
          <SwitchRow title={t('Kinship words')} description={t('Who someone is to the person in focus, and to you')} checked={layers.kinship} onChange={(on) => setChartLayers({ kinship: on })} />
        </div>
        {layers.markers && categories.length > 0 && (
          <>
            <h3 className="mb-1 mt-3 font-serif text-base text-ink">{t('Which markers to show')}</h3>
            <SelectionActions count={ids.filter(id => !layers.hidden.includes(id)).length} total={ids.length}
              onAll={() => setChartLayers({ hidden: other })} onClear={() => setChartLayers({ hidden: [...other, ...ids] })} />
            <ul role="group" aria-label={t('Which markers to show')} className="flex flex-col">
              {categories.map(([c, color]) => {
                const on = !layers.hidden.includes(c)
                return (
                  <li key={c}>
                    <Button variant="bare" type="button" role="checkbox" aria-checked={on} disabled={!layers.markers} onClick={() => toggle(c)} className="flex w-full items-center gap-2 py-1.5 text-left disabled:opacity-50">
                      <CheckMark checked={on} />
                      <span className="size-3 flex-none rounded-full border" style={{ background: colorOf(color).bg, borderColor: colorOf(color).fg }} aria-hidden />
                      <span className={on ? 'text-ink' : 'text-ink-soft'}>{words.category(c)}</span>
                    </Button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** Marks a phrase the translation tables must have: the words are looked up where they are shown. */
const i18n = (phrase: string) => phrase
const KEYS = [['Tab', i18n('to the next person')], ['← ↑ → ↓', i18n('through the family: parents, children, spouse, siblings')], ['Enter', i18n('open the card')], ['+ − 0', i18n('larger, smaller, whole chart')], ['⌘K', i18n('search')], ['⌘J', i18n('assistant')], ['⌘Z', i18n('undo the last change')]] as const

/**
 * The legend on the chart, one panel in two tabs. "Lines & symbols": what the chart's own marks mean (people, marriage,
 * divorce, adoption, uncertainty), the relationship lines in view with how many there are, and a few tips and keys.
 * "Markers": the genogram markers of the people in view, grouped by category, with how many cards carry each. It lists
 * only what the chart shows, so with the genogram turned off the markers tab holds nothing. Opened by the legend
 * button on the right rail; its summary says how many markers, people and relationships it holds.
 */
/** With no props and drawn by the shell, it would otherwise be drawn anew at every change of what is open or chosen. */
export const GenogramLegend = memo(function GenogramLegend() {
  const { t, view, lang } = useApp()
  const layers = useChartLayers()
  const { byId } = useMarkerKinds()
  const words = useMarkerWords()
  const tieWords = useTieWords()
  const marks = useMemo(() => chartMarks(view.persons, byId, layers), [view, byId, layers])
  const groups = useMemo(() => legendOf(marks), [marks])
  const chartStyle = useChartStyle()
  const visibleTies = useVisibleTieLegend()
  const ties = layers.markers && layers.ties ? visibleTies : []
  const open = useLegendOpen('chart')
  const tab = useLegendTab('chart', groups.length ? 'markers' : 'symbols')
  const total = groups.reduce((n, g) => n + g.kinds.length, 0)
  const people = [...marks.values()].filter((k) => k.length).length
  const lines = ties.reduce((n, x) => n + x.count, 0)
  const fine = typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches
  const keys = (/Mac/.test(typeof navigator === 'undefined' ? '' : navigator.platform) ? (k: string) => k : (k: string) => k.replaceAll('⌘', 'Ctrl+'))
  const tabs: LegendTabDef[] = [
    { id: 'symbols', label: t('Lines & symbols'), content: (
      <div style={chartStyle.colors && chartColorVars(chartStyle.colors)}>
        <LegendGroup title={t('Symbols')}>
          {SYMBOLS.filter((s) => symbolInStyle(s.id, chartStyle)).map((s) => <LegendRow key={s.id} wideMark mark={<SymbolMark swatch={s.swatch} />} label={t(s.label)} />)}
        </LegendGroup>
        {ties.length > 0 && <LegendGroup title={t('Relationships')}>
          {ties.map(({ kind, count, direction }) => {
            const ink = tieSwatch(kind.line, direction)
            const label = tieWords.label(kind)
            return <LegendRow key={kind.id} label={label} count={count} wideMark title={`${label} — ${tieWords.description(kind)}`}
              mark={<svg className={`tie c-${kind.color} overflow-visible`} width={28} height={10} viewBox={`0 0 ${TIE_SWATCH_W} ${TIE_SWATCH_H}`} aria-hidden="true">
                {ink.strokes.map(({ d, width, dash }, i) => <path key={i} d={d} className="tie-stroke" strokeWidth={width} strokeDasharray={dash?.join(' ')} />)}
                {ink.fills.map((d, i) => <path key={i} d={d} className="tie-fill" />)}
              </svg>} />
          })}
        </LegendGroup>}
        <div className="legend-tips mb-1 mt-2 border-t border-border pt-2 text-sm leading-snug text-ink-soft">
          <p>{t('Click a person to open their card.')}</p>
          <p className="mt-1">{t('The + next to a person adds a relative.')}</p>
          {fine && <p className="mt-1">{t('Drag the + to another person to link them.')}</p>}
          {fine && <p className="mt-1">{t('Drag a person\'s caption to move their card.')}</p>}
          {fine && <p className="mt-1">{t('To remove a link, click the line and press Delete.')}</p>}
          {fine && <>
            <h4 className="mb-1 mt-2 text-sm font-medium">{t('From the keyboard')}</h4>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              {KEYS.map(([k, what]) => <div key={k} className="contents"><dt><kbd>{keys(k)}</kbd></dt><dd>{t(what)}</dd></div>)}
            </dl>
          </>}
        </div>
      </div>
    ) },
    { id: 'markers', label: t('Markers'), content: (
      <>
        {!groups.length && <p className="py-1 text-[13px] leading-snug text-ink-soft">{layers.markers ? t('Nothing on the chart to explain yet.') : t('The genogram is turned off in the chart layers.')}</p>}
        {groups.map((g) => (
          <LegendGroup key={g.category} title={words.category(g.category)} color={colorOf(catalogueCategory(g.category)?.color ?? g.color ?? OWN_COLOR).fg}>
            {g.kinds.map(({ kind, cards }) => (
              <LegendRow key={kind.id} mark={<MarkerBadge kind={kind} size={20} />} label={words.label(kind)} count={cards} countTitle={t('People with this marker')}
                title={[words.label(kind), words.description(kind)].filter(Boolean).join(' — ')} />
            ))}
          </LegendGroup>
        ))}
      </>
    ) },
  ]
  return (
    <LegendPanel open={open} view="chart" className="chart-legend" tabs={tabs} tab={tab}
      summary={[total && translate(lang, '{count} markers', { count: total }), total && peopleWords(people, lang), lines && translate(lang, '{count} relationships', { count: lines })].filter(Boolean).join(' · ')} />
  )
})
