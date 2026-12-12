'use client'
// The map's layers, in the corner with the zoom, as map apps keep them. Every row is a switch or a check box that
// changes the map at once, so it is plain what is shown and what is not: people, event marks, routes, which past moves
// stay, and which kinds of event count at all (a place of birth, of marriage, of a move, of work, of death). Under it,
// what the map's own marks mean is the legend in the corner (MapLegend). The button says by a dot when something is off.
import { Check, Layers } from 'lucide-react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { useQuery } from '@tanstack/react-query'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { SwitchRow } from '@/components/ui/switch'
import { api, useApp } from '@/lib/client'
import type { ChronicleSwitches } from '@/lib/chronicle'
import { GLYPH } from '@/lib/map-glyphs'
import { isChanged, KINDS, resetLayers, setLayers, useLayers } from '@/lib/map-layers'
import type { EventKind } from '@/lib/map-timeline'
import { useLegendOpen } from '@/lib/legend-open'
import { LegendGroup, LegendPanel, LegendRow } from './legend-panel'
import { DialogControl } from '@/components/ui/icon-button'

const KIND_TEXT: Record<EventKind, string> = {
  birth: 'Births', union: 'Marriages and unions', move: 'Moves and places of residence', work: 'Work, service, study', death: 'Deaths', other: 'Other',
}

export function MapLayers() {
  const { t } = useApp()
  const layers = useLayers()
  const switches = useQuery({ queryKey: ['chronicle', 'switches'], queryFn: () => api<ChronicleSwitches>('chronicle/switches') })
  const changed = isChanged(layers)
  const shownKinds = KINDS.length - layers.hidden.length
  const toggleKind = (k: EventKind) => setLayers({ hidden: layers.hidden.includes(k) ? layers.hidden.filter((x) => x !== k) : [...layers.hidden, k] })
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="bar-btn relative" aria-label={t('Map layers')} title={changed ? t('Map layers: something is turned off') : t('Map layers')}>
          <Layers size={16} />
          {changed && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-accent ring-2 ring-paper" aria-hidden />}
        </button>
      </PopoverTrigger>
      <PopoverContent side="left" align="end" collisionPadding={8} className="map-key max-h-[min(68dvh,calc(100dvh-16px))] w-72 max-w-[calc(var(--app-w)-24px)] overflow-y-auto p-3 pt-0 text-sm">
        {/* The title and the way out stay in view while the rows scroll: a phone has no click outside to close by. */}
        <div className="sticky top-0 z-10 -mx-3 mb-1 flex items-center justify-between gap-2 bg-popover px-3 pb-1 pt-2">
          <h3 className="font-serif text-base text-ink">{t('Map layers')}</h3>
          <div className="flex items-center gap-1">
            {changed && <button type="button" className="text-xs text-ink-soft underline underline-offset-2 hover:text-ink" onClick={resetLayers}>{t('Reset')}</button>}
            <PopoverPrimitive.Close asChild><DialogControl label={t('Close')} /></PopoverPrimitive.Close>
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
        <ul role="group" aria-label={t('Which places to show')} className="flex flex-col">
          {KINDS.map((k) => {
            const on = !layers.hidden.includes(k)
            const last = on && shownKinds === 1
            return (
              <li key={k}>
                <button type="button" role="checkbox" aria-checked={on} disabled={last} title={last ? t('At least one kind must stay on') : undefined} onClick={() => toggleKind(k)} className={`flex w-full items-center gap-2 py-1.5 text-left ${last ? 'opacity-60' : ''}`}>
                  <span className={`flex size-5 flex-none items-center justify-center rounded border ${on ? 'border-ink bg-ink text-white' : 'border-input bg-white'}`} aria-hidden>{on && <Check size={13} strokeWidth={3} />}</span>
                  <b className="map-key-glyph" aria-hidden>{GLYPH[k]}</b>
                  <span className={on ? 'text-ink' : 'text-ink-soft'}>{t(KIND_TEXT[k])}</span>
                </button>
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
  const { t } = useApp()
  const layers = useLayers()
  const open = useLegendOpen('map')
  const kinds = KINDS.filter((k) => !layers.hidden.includes(k))
  return (
    <LegendPanel open={open} view="map" className="map-legend" summary={t('What the marks on the map mean')}>
      {layers.events && (
        <LegendGroup title={t('Places')}>
          {kinds.map((k) => <LegendRow key={k} mark={<b className="map-key-glyph" aria-hidden>{GLYPH[k]}</b>} label={t(KIND_TEXT[k])} />)}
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
