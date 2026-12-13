'use client'
// "Who is here": a small card over a stack of faces, with the place, the moment, and everyone standing there now
// (since when), each a button that follows that person; and a way to zoom in until the stack opens into a ring.
// It closes on Escape, a press outside it, or when the map moves.
import { useOutsidePress } from '@/components/ui/overlay'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { appWidth, inApp } from '@/lib/app-box'
import { useApp } from '@/lib/client'
import { CloseButton } from '@/components/ui/icon-button'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MenuRow } from '@/components/ui/menu'
import { Panel } from '@/components/ui/panel'
import { ActionIcon } from '@/components/ui/action-button'
import { useEscape } from '@/components/hooks/use-escape'
export interface PlaceCardPerson { id: string; name: string; face: string; since: number; /** Where this person stands, when the stack gathers several towns at this zoom. */ place?: string }
export interface PlaceCardProps {
  /** Where the stack is, in the page's pixels. */
  x: number; y: number
  place: string; year: number
  people: PlaceCardPerson[]
  onPick: (id: string) => void
  onZoom: () => void
  onClose: () => void
}

/** From this many people on, the card offers a filter. */
const FILTER_FROM = 12

export function MapPlaceCard({ x, y, place, year, people, onPick, onZoom, onClose }: PlaceCardProps) {
  const { t } = useApp()
  const box = useRef<HTMLDivElement>(null)
  const several = new Set(people.map((p) => p.place).filter(Boolean)).size > 1
  const [at, setAt] = useState({ left: x + 18, top: y - 20 })
  // A big village is a long list: past a dozen, a filter by name or town finds someone without scrolling hundreds.
  const [q, setQ] = useState('')
  const many = people.length > FILTER_FROM
  const typed = q.trim().toLowerCase()
  const list = typed ? people.filter((p) => `${p.name} ${p.place ?? ''}`.toLowerCase().includes(typed)) : people
  // Beside the stack, kept on the screen and clear of the bars.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const w = el.offsetWidth, h = el.offsetHeight, vw = appWidth(), vh = innerHeight, ax = inApp(x)
    let left = ax + 22, top = y - 24
    if (left + w > vw - 8) left = ax - 22 - w
    left = Math.max(8, Math.min(vw - w - 8, left))
    top = Math.max(64, Math.min(vh - h - 8, top))
    setAt({ left, top })
  }, [x, y, people.length])
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('input, li button')?.focus({ preventScroll: true })
  }, [onClose])
  useOutsidePress(true, (target) => !!box.current?.contains(target as Node), onClose)
  useEscape((e) => { e.stopPropagation(); onClose() }, { on: 'document', capture: true })
  return (
    <Panel as="dialog" variant="card" ref={box as React.Ref<HTMLElement>} label={`${place}, ${year}`} className="map-place fixed z-20 block w-80 max-w-[calc(var(--app-w)-16px)] p-2" style={at}>
      <div className="flex items-baseline gap-2 px-1">
        <h3 className="min-w-0 flex-1 truncate font-serif text-base text-ink">{place}</h3>
        <span className="font-serif text-sm tabular-nums text-ink-soft">{year}</span>
        <CloseButton onClick={onClose} />
      </div>
      {many && (
        <Input type="search" className="mt-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`${t('Find among')} ${people.length}`} aria-label={t('Find by name')} />
      )}
      <ul className="mt-1 flex max-h-64 flex-col overflow-y-auto">
        {many && typed && !list.length && <li className="px-1 py-2 text-sm text-ink-soft">{t('Nobody found')}</li>}
        {list.map((p) => (
          <li key={p.id}>
            <MenuRow className="min-h-11 px-1" onClick={() => onPick(p.id)}>
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <img src={p.face} alt="" loading="lazy" decoding="async" className="map-place-face" />
                <span className="min-w-0 flex-1">
                  <span className="block break-anywhere text-sm text-ink">{p.name}</span>
                  {/* A stack gathers towns that touch on screen: name each person's own town, or the card claims one village. */}
                  {several && p.place && <span className="block truncate text-xs text-ink-soft">{p.place}</span>}
                </span>
                <span className="flex-none text-sm text-ink-soft tabular-nums">{t('since')} {p.since}</span>
              </span>
            </MenuRow>
          </li>
        ))}
      </ul>
      <Button type="button" variant="bar" className="mt-1 w-full justify-start" onClick={onZoom}><ActionIcon action="zoomIn" size={14} /> {t('Zoom in_near')}</Button>
    </Panel>
  )
}
