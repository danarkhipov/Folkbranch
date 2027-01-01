'use client'
// The people and events the map cannot show, and why: no place, a place with no coordinates, or no year. Opens
// into a list; a click opens the person.
import { CardRow, CardRowMain } from '@/components/ui/card-row'
import { useState } from 'react'
import { MapPinOff } from 'lucide-react'
import { useApp, useDates } from '@/lib/client'
import type { Gap, MapTimeline, Unplaced } from '@/lib/map/map-timeline'
import { eventWords } from '@/lib/map/map-scrub'
import { peopleWords } from '@/lib/names'
import { Button } from '@/components/ui/button'
import { CloseButton } from '@/components/ui/icon-button'
import { useEscape } from '@/components/hooks/use-escape'
import { useFloat } from '@/components/ui/float'
export const GAP_LABEL: Record<Gap, string> = { 'no-place': 'place unknown', 'no-coords': 'place has no coordinates', 'bad-coords': 'place coordinates are out of range', 'unknown-place': 'no such place in the list of places', 'ambiguous-place': 'several places in the list have this name: choose one on the card', 'no-date': 'date unknown', 'outside-span': 'outside this person\'s life span', future: 'this year has not come yet', 'death-before-birth': 'death before birth' }

/**
 * `only`: the list opened from a line's chip shows just the people of that line who are not on the map, and why.
 * `open` and `onOpen` let the chip open it; on its own it opens and closes itself.
 */
export function MapGaps({ data, only = null, open, onOpen }: { data: MapTimeline; only?: Set<string> | null; open?: boolean; onOpen?: (open: boolean) => void }) {
  const { t, lang, focus } = useApp()
  const fmt = useDates()
  const [own, setOwn] = useState(false)
  const listOpen = open ?? own
  const setListOpen = (v: boolean) => { setOwn(v); onOpen?.(v) }
  const float = useFloat(listOpen, () => setListOpen(false))
  // Escape closes the list, as it closes the other panels over the map.
  useEscape(() => { setOwn(false); onOpen?.(false) }, { enabled: listOpen })
  // The chip counts two different things: people with nowhere to stand, and events of people who are on the map.
  const absentIds = new Set(data.absent.map((a) => a.personId))
  const absent = only ? data.absent.filter((a) => only.has(a.personId)) : data.absent
  const gapsByPerson = only ? [] : [...data.missing.filter((m) => !absentIds.has(m.personId)).reduce((acc, m) => acc.set(m.personId, [...(acc.get(m.personId) ?? []), m]), new Map<string, Unplaced[]>())]
  const gapEvents = gapsByPerson.reduce((n, [, list]) => n + list.length, 0)
  const gapLine = (m: Unplaced) => `${m.what}${m.date ? `, ${fmt.date(m.date)}` : ''}${m.place ? `, ${m.place}` : ''}`
  return (
    <>
      {(data.absent.length > 0 || gapEvents > 0) && (
        <div data-float={float.id} className="map-gaps fixed left-[calc(12px_+_var(--map-left,0px))] top-[calc(64px_+_var(--chronicle-tab,0px))] z-10 max-sm:top-[calc(max(12px,env(safe-area-inset-top))_+_var(--view-tools-h,0px))] max-sm:max-w-[calc(var(--app-w)-24px)] flex max-h-[calc(var(--app-h)-var(--map-timeline-clearance,160px)-72px)] max-sm:max-h-[calc(var(--app-h)-var(--map-timeline-clearance,180px)-var(--view-tools-h,0px)-24px)] flex-col items-start gap-1">
          <Button variant="ghost" className="float h-auto min-h-9 justify-start gap-1.5 whitespace-normal px-2.5 py-1.5 text-left text-sm font-normal text-ink-soft" aria-haspopup="true" aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)}>
            <MapPinOff size={13} className="flex-none" />
            <span>
              {data.absent.length > 0 && <>{peopleWords(data.absent.length, lang)} {t('not on the map')}</>}
              {data.absent.length > 0 && gapEvents > 0 && ' · '}
              {gapEvents > 0 && <>{eventWords(gapEvents, lang)} {t('without a place or year')}</>}
            </span>
          </Button>
          {listOpen && (
            <div className="float w-80 max-w-[calc(var(--app-w)-24px)] overflow-y-auto p-2 text-sm">
              <div className="mb-1 flex items-start justify-between gap-2 px-1">
                <span className="text-ink-soft">{only && <strong className="block font-medium text-ink">{t('In this line')}</strong>}{t('An event reaches the map with a place that has coordinates and a year.')}</span>
                <CloseButton onClick={() => setListOpen(false)} />
              </div>
              {/* One entry per person: first those with nowhere to stand, then those missing some events. */}
              <ul className="flex flex-col">
                {absent.map((a) => (
                  <CardRow key={a.personId} density="sm">
                    <CardRowMain onClick={() => focus(a.personId)} title={a.name} trail={<span className="flex-none self-start text-ink-faint">{t('not on the map')}</span>} meta={a.gaps.length ? a.gaps.map((m, i) => <Reason key={i} line={gapLine(m)} why={t(GAP_LABEL[m.gap])} />) : <span className="block pl-2 text-ink-soft">{t('no events written')}</span>} />
                  </CardRow>
                ))}
                {gapsByPerson.map(([id, list]) => (
                  <CardRow key={id} density="sm">
                    <CardRowMain onClick={() => focus(id)} title={list[0].name} meta={list.map((m, i) => <Reason key={i} line={gapLine(m)} why={t(GAP_LABEL[m.gap])} />)} />
                  </CardRow>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </>
  )
}

/** One missing event: what it is, then why it is not on the map, in the same calm ink. */
function Reason({ line, why }: { line: string; why: string }) {
  return <span className="block pl-2 text-ink-soft">{line} — <em className="not-italic text-ink">{why}</em></span>
}
