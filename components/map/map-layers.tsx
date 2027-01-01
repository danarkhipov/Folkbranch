'use client'
// The map's layers, in the corner with the zoom, as map apps keep them. Every row is a switch or a check box that
// changes the map at once, so it is plain what is shown and what is not: people, event marks, routes, which past moves
// stay, and which kinds of event count at all (a place of birth, of marriage, of a move, of work, of death). Under it,
// what the map's own marks mean is the legend in the corner (MapLegend). The button says by a dot when something is off.
import { SelectionActions } from '@/components/ui/selection-actions'
import { useState } from 'react'
import { Layers } from 'lucide-react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { useQuery } from '@tanstack/react-query'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { SwitchRow } from '@/components/ui/switch'
import { SHELL_ID } from '@/lib/app-box'
import { api, useT } from '@/lib/client'
import type { ChronicleSwitches } from '@/lib/chronicle'
import { glyphSvg } from '@/lib/map/map-glyphs'
import { isChanged, KINDS, resetLayers, setLayers, useLayers } from '@/lib/map/map-layers'
import type { EventKind } from '@/lib/map/map-timeline'
import { useLegendOpen } from '@/lib/legend-open'
import { LegendGroup, LegendPanel, LegendRow } from '../legend-panel'
import { CloseButton } from '@/components/ui/icon-button'
import { Button } from '@/components/ui/button'
import { CheckMark } from '@/components/ui/checkbox'
import { qk } from '@/lib/query-keys'

const KIND_TEXT: Record<EventKind, string> = {
  birth: 'Births', union: 'Marriages and unions', move: 'Moves and places of residence', work: 'Work, service, study', death: 'Deaths', other: 'Other',
}

export function MapLayers({ phone }: { phone: boolean }) {
  const t = useT()
  const layers = useLayers()
  const switches = useQuery({ queryKey: qk.chronicleSwitches, queryFn: () => api<ChronicleSwitches>('chronicle/switches') })
  const changed = isChanged(layers)
  const shownKinds = KINDS.length - layers.hidden.length
  const toggleKind = (k: EventKind) => setLayers({ hidden: layers.hidden.includes(k) ? layers.hidden.filter((x) => x !== k) : [...layers.hidden, k] })
  const [topPad, setTopPad] = useState(8)
  // The timeline stands along the foot of the map: the panel ends above it, not over its words.
  const [foot, setFoot] = useState(12)
  const measureTop = () => {
    const shell = document.getElementById(SHELL_ID)?.getBoundingClientRect()
    setTopPad(Math.max(8, Math.ceil((shell?.top ?? 0) + 8)))
    setFoot(Math.max(12, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--map-timeline-top')) || 0))
  }
  return (
    <Popover surface="view" onOpenChange={(open) => { if (open) measureTop() }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="bar" className="relative" aria-label={t('Map layers')} title={changed ? t('Map layers: something is turned off') : t('Map layers')}>
          <Layers size={16} />
        </Button>
      </PopoverTrigger>
      <PopoverContent side={phone ? "bottom" : "left"} align="start" collisionPadding={{ top: topPad, bottom: foot, left: 8, right: 8 }} className="map-key max-h-[min(calc(var(--app-h)*.68),var(--radix-popover-content-available-height),calc(var(--app-h)-24px))] max-w-[min(calc(var(--app-w)-72px),calc(100vw-24px))] overflow-y-auto overscroll-contain p-3 pt-0 text-sm">
        {/* The title and the way out stay in view while the rows scroll: a phone has no click outside to close by. */}
        <div className="sticky top-0 z-10 -mx-3 mb-1 flex items-center justify-between gap-2 bg-popover px-3 pb-1 pt-2">
          <h3 className="font-serif text-base text-ink">{t('Map layers')}</h3>
          <div className="flex items-center gap-1">
            {changed && <Button type="button" variant="link" size="sm" onClick={resetLayers}>{t('Reset')}</Button>}
            <PopoverPrimitive.Close asChild><CloseButton /></PopoverPrimitive.Close>
          </div>
        </div>
        <div className="flex flex-col divide-y divide-border">
          <SwitchRow title={t('People')} description={t('People on the map')} checked={layers.people} disabled={layers.people && !layers.events} onChange={(on) => setLayers({ people: on })} />
          <SwitchRow title={t('Events')} description={t('Icons for births, marriages and other events')} checked={layers.events} disabled={layers.events && !layers.people} onChange={(on) => setLayers({ events: on })} />
          <SwitchRow title={t('Routes')} description={t('Move lines')} checked={layers.trails} onChange={(on) => setLayers({ trails: on })} />
          {(switches.data?.history || switches.data?.chronicle) && <SwitchRow title={t('Chronicle')} description={t('Show entries and historical shapes on this device.')} checked={layers.chronicle} onChange={(on) => setLayers({ chronicle: on })} />}
          <SwitchRow title={t('People who have died')} description={layers.departed ? t('On: a person stays on the map, faded, where they were last placed, with all their moves.') : t('Off: a person leaves the map, and their lines with them, when their life ends.')} checked={layers.departed} onChange={(on) => setLayers({ departed: on })} />
          <SwitchRow title={t('All past moves')} description={layers.routes === 'all' ? t('Every move builds up into a pattern that shows where the family spread.') : t('Off: each person\'s latest move stays visible for one generation, then disappears.')} checked={layers.routes === 'all'} disabled={!layers.trails} onChange={(on) => setLayers({ routes: on ? 'all' : 'recent' })} />
        </div>
        <h3 className="mb-1 mt-3 font-serif text-base text-ink">{t('Which places to show')}</h3>
        <SelectionActions count={shownKinds} total={KINDS.length} onAll={() => setLayers({ hidden: [] })} />
        <ul role="group" aria-label={t('Which places to show')} className="flex flex-col">
          {KINDS.map((k) => {
            const on = !layers.hidden.includes(k)
            const last = on && shownKinds === 1
            return (
              <li key={k}>
                <Button variant="bare" type="button" role="checkbox" aria-checked={on} disabled={last} title={last ? t('At least one kind must stay on') : undefined} onClick={() => toggleKind(k)} className={`flex w-full items-center gap-2 py-1.5 text-left ${last ? 'opacity-60' : ''}`}>
                  <CheckMark checked={on} />
                  <b className="map-key-glyph" aria-hidden dangerouslySetInnerHTML={{ __html: glyphSvg(k) }} />
                  <span className={on ? 'text-ink' : 'text-ink-soft'}>{t(KIND_TEXT[k])}</span>
                </Button>
              </li>
            )
          })}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

/**
 * The map's legend, in the same corner and of the same make as the chart's: the kinds of place shown, then what the
 * map's other marks mean. Folds by itself when a card takes the room.
 */
export function MapLegend() {
  const t = useT()
  const layers = useLayers()
  const open = useLegendOpen('map')
  const kinds = KINDS.filter((k) => !layers.hidden.includes(k))
  return (
    <LegendPanel open={open} view="map" className="map-legend !z-[15]" summary={t('What the marks on the map mean')}>
      {layers.events && (
        <LegendGroup title={t('Places')}>
          {kinds.map((k) => <LegendRow key={k} mark={<b className="map-key-glyph" aria-hidden dangerouslySetInnerHTML={{ __html: glyphSvg(k) }} />} label={t(KIND_TEXT[k])} />)}
        </LegendGroup>
      )}
      <LegendGroup title={t('Lines and people')}>
        <LegendRow wrap mark={<b className="map-key-stop" aria-hidden>2</b>} label={t('a stop in a life, in order')} />
        <LegendRow wrap mark={<span className="map-key-line ahead" aria-hidden />} label={t('a way the clock has not reached yet')} />
        <LegendRow wrap mark={<span className="map-key-face" aria-hidden />} label={t('where they went next is not known')} />
      </LegendGroup>
      <p className="mt-1 text-[11px] leading-snug text-ink-soft">{t('A line shows a move, not the road.')}</p>
    </LegendPanel>
  )
}
