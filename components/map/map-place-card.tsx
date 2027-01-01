'use client'
// "Who is here": a small card over a stack of faces, with the place, the moment, and everyone standing there now
// (since when), each a button that follows that person; and a way to zoom in until the stack opens into a ring.
// It closes on Escape, a press outside it, or when the map moves.
import { useFloat } from '@/components/ui/float'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { appWidth, inApp, SHELL_ID } from '@/lib/app-box'
import { useT } from '@/lib/client'
import { CloseButton } from '@/components/ui/icon-button'
import { Button } from '@/components/ui/button'
import { SearchField } from '@/components/ui/search-field'
import { MenuRow } from '@/components/ui/menu'
import { Panel } from '@/components/ui/panel'
import type { Person } from '@/lib/types'
import { Portrait } from '../portrait'
import { ActionIcon } from '@/components/ui/action-button'
import { useEscape } from '@/components/hooks/use-escape'
export interface PlaceCardPerson { id: string; name: string; person?: Person; since: number; /** Where this person stands, when the stack gathers several towns at this zoom. */ place?: string }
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
  const t = useT()
  const box = useRef<HTMLDivElement>(null)
  const several = new Set(people.map((p) => p.place).filter(Boolean)).size > 1
  const [at, setAt] = useState<CSSProperties>({ left: x + 18, top: y - 20 })
  // A big village is a long list: past a dozen, a filter by name or town finds someone without scrolling hundreds.
  const [q, setQ] = useState('')
  const many = people.length > FILTER_FROM
  const typed = q.trim().toLowerCase()
  const list = typed ? people.filter((p) => `${p.name} ${p.place ?? ''}`.toLowerCase().includes(typed)) : people
  // Beside the stack on wide screens, full-width above the bars on phones, always inside the shell and updated on rotate.
  useLayoutEffect(() => {
    const placeCard = () => {
      const el = box.current
      if (!el) return
      const shell = document.getElementById(SHELL_ID)?.getBoundingClientRect()
      const vw = shell?.width ?? appWidth()
      const vh = shell?.height ?? innerHeight
      const sTop = shell?.top ?? 0
      const ax = shell ? x - shell.left : inApp(x)
      const ay = y - sTop

      let minTop = 8, maxBottom = vh - 8, rightBound = vw - 8
      const mainBar = document.querySelector('.main-bar')?.getBoundingClientRect()
      if (mainBar?.height) {
        const bTop = mainBar.top - sTop, bBot = mainBar.bottom - sTop
        if (bTop + mainBar.height / 2 < vh / 2) minTop = Math.max(minTop, Math.ceil(bBot + 8))
        else maxBottom = Math.min(maxBottom, Math.floor(bTop - 8))
      }
      const mapBar = document.querySelector('.map-bar')?.getBoundingClientRect()
      if (mapBar?.height) {
        const barTop = Math.floor(mapBar.top - sTop - 8)
        if (barTop - minTop >= 210) maxBottom = Math.min(maxBottom, barTop)
      }
      const isNarrow = vw <= 640
      if (!isNarrow) {
        const rail = document.querySelector('.view-tools')?.getBoundingClientRect()
        if (rail?.width) rightBound = Math.min(rightBound, Math.floor(rail.left - (shell?.left ?? 0) - 8))
      }

      const maxH = Math.max(140, maxBottom - minTop)
      const w = isNarrow ? Math.max(200, vw - 16) : Math.min(el.offsetWidth || 320, Math.max(200, rightBound - 8))
      const h = Math.min(el.offsetHeight || maxH, maxH)
      let left = isNarrow ? 8 : ax + 22
      if (!isNarrow && left + w > rightBound) left = ax - 22 - w
      left = Math.max(8, Math.min(rightBound - w, left))
      const top = Math.max(minTop, Math.min(maxBottom - h, isNarrow ? maxBottom - h : ay - 24))
      setAt({ left, top, maxHeight: maxH, ...(isNarrow ? { width: w } : {}) })
    }
    placeCard()
    addEventListener('resize', placeCard)
    const ro = new ResizeObserver(placeCard)
    if (box.current) ro.observe(box.current)
    return () => { removeEventListener('resize', placeCard); ro.disconnect() }
  }, [x, y, people.length, list.length])
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('input, li button')?.focus({ preventScroll: true })
  }, [onClose])
  const float = useFloat(true, onClose)
  useEscape((e) => { e.stopPropagation(); onClose() }, { on: 'document', capture: true })
  return (
    <Panel as="dialog" variant="card" takeFocus data-float={float.id} ref={box as React.Ref<HTMLElement>} label={`${place}, ${year}`} className="map-place fixed z-20 flex w-80 max-w-[calc(var(--app-w)-16px)] flex-col overflow-hidden p-2" style={at}>
      <div className="flex flex-none items-baseline gap-2 px-1">
        <h3 className="min-w-0 flex-1 truncate font-serif text-base text-ink">{place}</h3>
        <span className="font-serif text-sm tabular-nums text-ink-soft">{year}</span>
        <CloseButton onClick={onClose} />
      </div>
      {many && (
        <SearchField className="mt-1 mb-1 flex-none" value={q} onValueChange={setQ} placeholder={`${t('Find among')} ${people.length}`} aria-label={t('Find by name')} />
      )}
      <ul className="mt-1 flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        {many && typed && !list.length && <li className="px-1 py-2 text-sm text-ink-soft">{t('Nobody found')}</li>}
        {list.map((p) => (
          <li key={p.id}>
            <MenuRow className="min-h-11 px-1" onClick={() => onPick(p.id)}>
              <span className="flex min-w-0 flex-1 items-center gap-2">
                {p.person && <Portrait person={p.person} className="map-place-face" />}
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
      <Button type="button" variant="bar" className="mt-1 w-full flex-none justify-start" onClick={onZoom}><ActionIcon action="zoomIn" size={14} /> {t('Zoom in_near')}</Button>
    </Panel>
  )
}
