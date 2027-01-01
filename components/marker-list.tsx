'use client'
import { Row, RowBadge, RowMain, RowMeta } from '@/components/ui/card-row'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { appHeight, appLeft, appRight, appWidth } from '@/lib/app-box'
import { Portal } from '@/components/ui/overlay'
import { useFloat } from '@/components/ui/float'
import { Panel } from '@/components/ui/panel'
import { ListHeader } from './ui/list-header'
import { colorOf } from '@/lib/genogram'
import { cn } from '@/lib/utils'
import { MarkerIcon } from './genogram-icons'
import { GAP, placeList } from './genogram/marker-place'
import type { MarkerListMode, MarkTipLine } from './graph-parts'

/*
 * How the list was opened. `hover`: by the mouse, resting on the badge or clicking it; the list goes when the mouse is over
 * neither the badge nor the list (lib/marker-hover.ts decides, with a short delay).
 * `focus`: the keyboard reached the badge, and the list goes with the focus. `pinned`: a finger's tap or Enter: it stays
 * until a tap elsewhere, Escape or its ✕.
 */
export type { MarkerListMode }

export interface MarkerListOpen {
  personId: string
  name: string
  lines: MarkTipLine[]
  /** The badge on the card. */
  pill: HTMLElement
  mode: MarkerListMode
  /** Opened from the keyboard: the row that takes the focus. */
  focusRow?: 'first' | 'last'
}

/** Whatever sits over the chart: the list keeps clear of it rather than lie on it. */
const OBSTACLES = '.main-bar, .view-bar, .view-tools, .bottom-row, .map-bar, section.chart-legend[data-open], aside.panel, .side-sheet'
const MARGIN = 8
const EASE = 'cubic-bezier(.2, .8, .3, 1)'
const OPEN_MS = 200

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const center = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })

type PanBy = (dx: number, dy: number) => void
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

function place(list: HTMLElement, pill: HTMLElement, mode: MarkerListMode, panBy: PanBy) {
  const card = pill.closest('.pcard') ?? pill
  const badge = pill.getBoundingClientRect()
  // The caption, the count and the add buttons can all extend past the card.
  const parts = [card, ...card.querySelectorAll('.ava, .cap, .geno-mark, .tool')]
    .map(el => el.getBoundingClientRect()).filter(r => r.width && r.height)
  const left = Math.min(...parts.map(r => r.left)), right = Math.max(...parts.map(r => r.right))
  const top = Math.min(...parts.map(r => r.top)), bottom = Math.max(...parts.map(r => r.bottom))
  const phone = appWidth() <= 640
  // Under a mouse the chart never moves: the badge would slide out from under it.
  const sheet = phone && mode !== 'hover'
  const scale = phone ? 1 : clamp(Math.round(badge.height / 24 * 20) / 20, 1, 1.4)
  list.style.setProperty('--s', String(scale))
  let minX = appLeft() + MARGIN, maxX = appRight() - MARGIN
  let minY = MARGIN, maxY = appHeight() - MARGIN
  for (const el of document.querySelectorAll(OBSTACLES)) {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue
    if (!phone && el.matches('.view-tools, .chart-legend, aside.panel, .side-sheet')) {
      if (center(r).x < appLeft() + appWidth() / 2) minX = Math.max(minX, r.right + MARGIN)
      else maxX = Math.min(maxX, r.left - MARGIN)
    } else if (center(r).y < appHeight() / 2) minY = Math.max(minY, r.bottom + MARGIN)
    else maxY = Math.min(maxY, r.top - MARGIN)
  }
  const room = maxX - minX
  list.style.maxHeight = 'none'
  list.style.bottom = ''
  // A finger or the keyboard: a sheet as wide as the screen, the person moved into view above it.
  if (sheet) {
    list.removeAttribute('data-side')
    list.style.width = room + 'px'
    const natural = list.getBoundingClientRect().height
    list.style.left = minX + 'px'
    if (natural > appHeight() * .48) {
      list.style.top = 'auto'
      list.style.bottom = 'var(--list-bottom)'
      list.style.maxHeight = 'var(--list-height)'
      return
    }
    // Leave room above the sheet for the whole person, even for a scrolling group.
    const y = Math.max(maxY - natural, minY + bottom - top + GAP)
    const dx = clamp(left, minX, maxX - (right - left)) - left
    const dy = clamp(top, minY, y - GAP - (bottom - top)) - top
    if (Math.abs(dx) > .1 || Math.abs(dy) > .1) panBy(dx, dy)
    list.style.top = y + 'px'
    list.style.maxHeight = Math.min(maxY - y, natural) + 'px'
    return
  }
  const others = (part: string) => [...document.querySelectorAll('.pcard ' + part)].filter((el) => !card.contains(el)).map((el) => el.getBoundingClientRect()).filter((r) => r.width)
  const at = placeList({
    person: { left, top, right, bottom }, badge, area: { left: minX, top: minY, right: maxX, bottom: maxY },
    badges: others('.geno-mark'), faces: others('.ava'), maxHeight: appHeight() * .5,
    measure: (width) => { list.style.width = width + 'px'; return list.getBoundingClientRect().height },
  })
  list.dataset.side = at.side
  list.style.setProperty('--tail', at.tail + 'px')
  list.style.width = at.width + 'px'
  list.style.left = at.left + 'px'
  list.style.top = at.top + 'px'
  list.style.maxHeight = at.maxHeight + 'px'
}

/** A list that scrolls, fading at the edge where there is more to see. */
function useMore(box: React.RefObject<HTMLDivElement | null>) {
  const [more, setMore] = useState({ up: false, down: false })
  const measure = () => {
    const el = box.current
    if (!el) return
    const up = el.scrollTop > 2, down = el.scrollTop + el.clientHeight < el.scrollHeight - 2
    setMore((now) => (now.up === up && now.down === down ? now : { up, down }))
  }
  return { more, measure }
}

/**
 * A card's markers in words, grown out of the badge that was pointed at, focused or tapped: each marker a row with its
 * icon, name, years, note and category. A row opens the card on its Genogram tab at that marker.
 */
export function MarkerList({ panBy, open, onClose, onPick, t }: {
  panBy: PanBy
  open: MarkerListOpen | null
  onClose: (opts?: { refocus?: boolean }) => void
  onPick: (personId: string, kind: string) => void
  t: (phrase: string) => string
}) {
  // Kept while it fades out, after the chart has let it go.
  const [shown, setShown] = useState(open)
  if (open && open !== shown) setShown(open)
  const closing = !open && !!shown
  const list = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const { more, measure } = useMore(scroll)
  const last = useRef(open)

  useLayoutEffect(() => {
    const el = list.current
    if (!el || !open) return
    const fresh = last.current?.pill !== open.pill || !last.current
    last.current = open
    const position = () => {
      if (!open.pill.isConnected) return
      place(el, open.pill, open.mode, panBy)
      measure()
    }
    if (fresh && scroll.current) scroll.current.scrollTop = 0
    position()
    if (fresh && !still()) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_MS, easing: EASE })
    if (open.focusRow) {
      const rows = el.querySelectorAll<HTMLElement>('[data-card-row-main]')
      ;(open.focusRow === 'first' ? rows[0] : rows[rows.length - 1])?.focus({ preventScroll: false })
    }
    // Panning can bring a relationship label into view and make the card taller.
    const card = open.pill.closest('.pcard')
    if (!card) return
    const observer = new ResizeObserver(position)
    observer.observe(card)
    observer.observe(document.documentElement)
    return () => observer.disconnect()
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // The badge says its list is open, to a screen reader and to the eye. Set here, not in the card's markup, which
  // redraws on its own (a hover) and would reset it.
  const openPill = open?.pill
  useEffect(() => {
    if (!openPill) return
    openPill.setAttribute('aria-expanded', 'true')
    return () => openPill.removeAttribute('aria-expanded')
  }, [openPill])

  // Letting go: fade out quickly.
  useEffect(() => {
    if (!closing) return
    last.current = null
    const el = list.current, pill = shown?.pill
    if (!el || !pill?.isConnected || still()) { setShown(null); return }
    const a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-in', fill: 'forwards' })
    a.onfinish = () => setShown(null)
    // Another badge's list takes this box over mid-way: the closing must not go on holding it invisible.
    return () => { a.onfinish = null; a.cancel() }
  }, [closing, shown])

  // A press elsewhere or another floating thing opening (lib/floats.ts), the wheel over the chart (it moves the badge), a
  // new window size, or Escape: closed.
  const float = useFloat(!!open, () => onClose(), { name: 'marks', inside: (target) => !!open?.pill.contains(target) })
  useEffect(() => {
    if (!open) return
    const inside = (target: EventTarget | null) => !!(target as Element | null)?.closest?.('.geno-list') || open.pill.contains(target as Node)
    const wheel = (e: WheelEvent) => { if (!inside(e.target)) onClose() }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const here = inside(document.activeElement)
      if (here) e.stopPropagation()
      onClose({ refocus: here })
    }
    const resize = () => { if (appWidth() > 640) onClose() }
    window.addEventListener('wheel', wheel, { passive: true, capture: true })
    window.addEventListener('keydown', key, true)
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('wheel', wheel, true)
      window.removeEventListener('keydown', key, true); window.removeEventListener('resize', resize)
    }
  }, [open, onClose])

  if (!shown) return null
  const { lines, name, personId, mode, pill } = shown
  const rows = () => [...(list.current?.querySelectorAll<HTMLElement>('[data-card-row-main]') ?? [])]
  const keys = (e: React.KeyboardEvent) => {
    const all = rows(), i = all.indexOf(document.activeElement as HTMLElement)
    const go = (j: number) => { e.preventDefault(); all[(j + all.length) % all.length]?.focus() }
    if (e.key === 'ArrowDown') go(i + 1)
    else if (e.key === 'ArrowUp') go(i < 0 ? all.length - 1 : i - 1)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(all.length - 1)
  }
  return (
    <Portal><Panel
      as="dialog"
      variant="card"
      ref={list as React.Ref<HTMLElement>}
      label={name}
      data-mode={mode}
      data-float={float.id}
      data-person={personId}
      className={cn('geno-list', closing && 'is-closing', pill.matches(':focus-visible') && 'is-focus')}
      onKeyDown={keys}
      onBlur={(e) => {
        // The focus left for somewhere else on the page (not a press on the list itself, nor back to its badge).
        const to = e.relatedTarget as Node | null
        if (to && !e.currentTarget.contains(to) && !pill.contains(to)) onClose()
      }}
    >
      <ListHeader marker title={name} close={() => onClose({ refocus: true })} />
      <div ref={scroll} className="geno-list-scroll" onScroll={measure} data-more-up={more.up || undefined} data-more-down={more.down || undefined}>
        {lines.map((l) => {
          const c = colorOf(l.color)
          const one = l.items.length === 1 ? l.items[0] : null
          return (
            <Row as="div" density="sm" key={l.id}>
              <RowMain
                data-kind={l.id}
                tabIndex={-1}
                aria-label={[l.label, l.category, ...l.items.map((x) => [x.years, x.note].filter(Boolean).join(': ')), t('Open on the card')].filter(Boolean).join(', ')}
                onClick={() => onPick(personId, l.id)}
                align="start"
                lines="all"
                lead={<RowBadge size="calc(20px * var(--s, 1))" color={c}><MarkerIcon name={l.icon} size={12} strokeWidth={2.25} /></RowBadge>}
                title={<span className="font-semibold break-anywhere">{l.label}</span>}
              >
                <RowMeta className="flex-wrap">
                  {one?.years && <span className="whitespace-nowrap tabular-nums">{one.years}</span>}
                  <span className="text-ink-faint">{l.category}</span>
                </RowMeta>
                {l.items.map(({ years, note }, i) => (note || (!one && years)) && (
                  <span key={i} className="line-clamp-3 break-anywhere text-[.93em]">
                    {!one && years && <span className="whitespace-nowrap tabular-nums">{years}</span>}
                    {!one && years && note && ' · '}{note}
                  </span>
                ))}
              </RowMain>
            </Row>
          )
        })}
      </div>
    </Panel></Portal>
  )
}
