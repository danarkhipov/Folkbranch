'use client'
import { Row, RowBadge, RowMain, RowMeta } from '@/components/ui/card-row'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { appLeft, appRight } from '@/lib/app-box'
import { Portal, useOutsidePress } from '@/components/ui/overlay'
import { ChevronRight } from 'lucide-react'
import { Panel } from '@/components/ui/panel'
import { CloseButton } from '@/components/ui/icon-button'
import { colorOf } from '@/lib/genogram'
import { cn } from '@/lib/utils'
import { MarkerIcon } from './genogram-icons'
import type { MarkerListMode, MarkTipLine } from './graph-parts'

/*
 * How the list was opened. `hover`: the mouse is over the badge, and the list goes when the mouse is over neither it nor
 * the list (lib/marker-hover.ts decides, with a short delay).
 * `focus`: the keyboard reached the badge, and the list goes with the focus. `pinned`: a tap, a click, Enter: it stays
 * until a tap elsewhere, Escape or its ✕.
 */
export type { MarkerListMode }

export interface MarkerListOpen {
  personId: string
  name: string
  lines: MarkTipLine[]
  /** The badge on the card. The list grows out of it and covers it, so the pointer is already over the list. */
  pill: HTMLElement
  mode: MarkerListMode
  /** Opened from the keyboard: the row that takes the focus. */
  focusRow?: 'first' | 'last'
}

/** Whatever sits over the chart: the list keeps clear of it rather than lie on it. */
const OBSTACLES = '.main-bar, .view-bar, .view-tools, .bottom-row, .map-bar, section.chart-legend, aside.panel'
const MARGIN = 8
const EASE = 'cubic-bezier(.2, .8, .3, 1)'
const OPEN_MS = 200

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const center = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })

/**
 * Puts the list where the badge is: its first icon over the badge's first dot, growing down, or up from the badge when
 * there is clearly more room there. Never past the window's edges, the bars, the rail, the legend or the card; when the
 * room is short it is as tall as the room and scrolls.
 */
function place(list: HTMLElement, pill: HTMLElement) {
  const P = pill.getBoundingClientRect()
  // The chart's zoom: a badge drawn larger gets a list as large, up to a point; never smaller than its normal size.
  const s = Math.min(1.4, Math.max(1, P.height / 24))
  list.style.setProperty('--s', String(Math.round(s * 20) / 20))
  list.style.left = '0px'; list.style.top = '0px'; list.style.maxHeight = 'none'
  const W = list.offsetWidth, H = list.offsetHeight
  const L0 = list.getBoundingClientRect()
  const icon = list.querySelector('.crow-badge')?.getBoundingClientRect()
  const dot = pill.querySelector('.geno-dot')?.getBoundingClientRect() ?? P
  const io = icon ? { x: center(icon).x - L0.left, y: center(icon).y - L0.top } : { x: 16, y: 16 }
  const at = center(dot)
  const vw = appRight(), vl = appLeft() + MARGIN, vh = innerHeight
  let x = Math.max(vl, Math.min(at.x - io.x, vw - MARGIN - W))
  const obstacles = [...document.querySelectorAll(OBSTACLES)].map((el) => el.getBoundingClientRect()).filter((b) => b.width && b.height)
  const across = (b: DOMRect) => b.right > x && b.left < x + W
  // Something beside the badge (the rail by a card at the right edge, the card on a wide screen): move off it sideways.
  for (const b of obstacles) {
    if (!across(b) || b.bottom <= P.top || b.top >= P.bottom) continue
    const left = b.left - MARGIN - W, right = b.right + MARGIN
    // Off it on the side away from the badge; when that side is too narrow (the open legend, with the badge at the
    // window's edge beyond it), on the other side, rather than lie on it.
    const sides = center(b).x > at.x ? [left, right] : [right, left]
    x = sides.find((nx) => nx >= vl && nx + W <= vw - MARGIN) ?? x
  }
  // Above and below: whatever spans the list's width sets how far it may reach.
  let ceil = MARGIN, floor = vh - MARGIN
  for (const b of obstacles) {
    if (!across(b)) continue
    if (b.bottom <= at.y) ceil = Math.max(ceil, b.bottom + MARGIN)
    else if (b.top >= at.y) floor = Math.min(floor, b.top - MARGIN)
  }
  const downTop = Math.max(ceil, at.y - io.y), roomDown = floor - downTop
  const upBottom = Math.min(floor, P.bottom + (io.y - (icon ? icon.height / 2 : 10))), roomUp = upBottom - ceil
  let top: number, room: number
  if (H <= roomDown || roomDown >= roomUp) { top = downTop; room = roomDown }
  else { room = roomUp; top = Math.max(ceil, upBottom - H) }
  list.style.left = `${Math.round(x)}px`
  list.style.top = `${Math.round(top)}px`
  list.style.maxHeight = `${Math.max(64, Math.floor(room))}px`
  if (top < at.y - io.y - 1) list.dataset.up = ''
  else delete list.dataset.up
}

/** The badge's shape inside the list's box, as a clip: the list starts as the badge and grows to its full size. */
function pillClip(list: HTMLElement, pill: HTMLElement) {
  const L = list.getBoundingClientRect(), P = pill.getBoundingClientRect()
  const c = (v: number) => `${Math.max(0, Math.round(v))}px`
  return `inset(${c(P.top - L.top)} ${c(L.right - P.right)} ${c(L.bottom - P.bottom)} ${c(P.left - L.left)} round ${c(P.height / 2)})`
}

/** The badge's dots fly to their rows; markers beyond the first three come out of the count. */
function growFrom(list: HTMLElement, pill: HTMLElement) {
  list.animate([{ clipPath: pillClip(list, pill) }, { clipPath: 'inset(0 round 14px)' }], { duration: OPEN_MS, easing: EASE })
  const dots = [...pill.querySelectorAll('.geno-dot')], count = pill.querySelector('.geno-count') ?? dots.at(-1)
  list.querySelectorAll<HTMLElement>('.crow-badge').forEach((icon, i) => {
    const from = (dots[i] ?? count)?.getBoundingClientRect(), to = icon.getBoundingClientRect()
    if (!from || !to.width) return
    const a = center(from), b = center(to)
    icon.animate([
      { transform: `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(${Math.min(from.width, from.height) / to.width})`, opacity: dots[i] ? 1 : 0 },
      { transform: 'none', opacity: 1 },
    ], { duration: OPEN_MS, easing: EASE })
  })
  list.querySelectorAll<HTMLElement>('.crow-text, .geno-list-close').forEach((el) => el.animate(
    [{ opacity: 0, transform: 'translateX(-6px)' }, { opacity: 1, transform: 'none' }],
    { duration: 160, delay: 60, easing: EASE, fill: 'backwards' },
  ))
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
export function MarkerList({ open, onClose, onPick, t }: {
  open: MarkerListOpen | null
  onClose: (opts?: { refocus?: boolean }) => void
  onPick: (personId: string, kind: string) => void
  t: (phrase: string) => string
}) {
  // Kept while it shrinks back into the badge, after the chart has let it go.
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
    place(el, open.pill)
    measure()
    if (fresh && !still()) growFrom(el, open.pill)
    if (open.focusRow) {
      const rows = el.querySelectorAll<HTMLElement>('[data-card-row-main]')
      ;(open.focusRow === 'first' ? rows[0] : rows[rows.length - 1])?.focus({ preventScroll: false })
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // The badge says its list is open, to a screen reader and to the eye. Set here, not in the card's markup, which
  // redraws on its own (a hover) and would reset it.
  const openPill = open?.pill
  useEffect(() => {
    if (!openPill) return
    openPill.setAttribute('aria-expanded', 'true')
    return () => openPill.removeAttribute('aria-expanded')
  }, [openPill])

  // Letting go: back into the badge, quickly, then gone.
  useEffect(() => {
    if (!closing) return
    last.current = null
    const el = list.current, pill = shown?.pill
    if (!el || !pill?.isConnected || still()) { setShown(null); return }
    const a = el.animate([{ clipPath: 'inset(0 round 14px)', opacity: 1 }, { clipPath: pillClip(el, pill), opacity: 0 }], { duration: 120, easing: 'ease-in', fill: 'forwards' })
    a.onfinish = () => setShown(null)
    return () => { a.onfinish = null }
  }, [closing, shown])

  // A press elsewhere, the wheel over the chart (it moves the badge), a new window size, or Escape: closed.
  useOutsidePress(!!open, (target) => !!(target as Element | null)?.closest?.('.geno-list') || !!open?.pill.contains(target as Node), () => onClose())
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
    const resize = () => onClose()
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
      data-person={personId}
      className={cn('geno-list', closing && 'is-closing', pill.matches(':focus-visible') && 'is-focus')}
      onKeyDown={keys}
      onBlur={(e) => {
        // The focus left for somewhere else on the page (not a press on the list itself, nor back to its badge).
        const to = e.relatedTarget as Node | null
        if (to && !e.currentTarget.contains(to) && !pill.contains(to)) onClose()
      }}
    >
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
                title={<span className="font-semibold">{l.label}{one?.years && <span className="font-normal tabular-nums text-ink-soft"> · {one.years}</span>}</span>}
                trail={<ChevronRight className="mt-0.5 size-[1.05em] flex-none text-ink-faint opacity-0 pointer-coarse:opacity-70 [.crow:hover_&]:opacity-100 [.crow:has(:focus-visible)_&]:opacity-100" aria-hidden />}
              >
                {one ? one.note && <span className="line-clamp-3 break-anywhere text-[.93em]">{one.note}</span>
                  : l.items.map((x, i) => <span key={i} className="line-clamp-3 break-anywhere text-[.93em]">{[x.years, x.note].filter(Boolean).join(' · ')}</span>)}
                <RowMeta className="text-ink-faint">{l.category}</RowMeta>
              </RowMain>
            </Row>
          )
        })}
      </div>
      {mode !== 'hover' && <CloseButton className="geno-list-close" onClick={() => onClose({ refocus: true })} />}
    </Panel></Portal>
  )
}
