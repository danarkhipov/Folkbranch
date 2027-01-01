'use client'
// The bar over a selected relationship line on the chart: its kind, which way it goes, the rest in the editor, delete.
// And “+ Relationship” for the bars over a couple's or a parent's line, which opens the editor with both people set.
import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { appHeight, appLeft, appRight } from '@/lib/app-box'
import { Portal } from '@/components/ui/overlay'
import { useFloatId } from '@/components/ui/float'
import { Select } from './ui/select'
import { ArrowRightLeft, SlidersHorizontal } from 'lucide-react'
import { useT } from '@/lib/client'
import type { TiePos } from '@/lib/graph/ties'
import { fitWay, nextWay, wayAsStored, wayFrom } from '@/lib/tie-edit'
import type { Tie } from '@/lib/types'
import { openTieEditor, TieSwatch, useTieEditorOpen, useTieKinds, useTieOptions, useTieWrites } from './tie-controls'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { ActionIcon } from '@/components/ui/action-button'

const stop = { onPointerDown: (e: React.SyntheticEvent) => e.stopPropagation(), onMouseDown: (e: React.SyntheticEvent) => e.stopPropagation(), onClick: (e: React.SyntheticEvent) => e.stopPropagation() }
const iconBtn = 'size-[26px] min-h-0 min-w-0 text-ink-soft hover:text-ink'
/** What the bar keeps clear of besides the two people: the panels that float over the chart. */
const PANELS = '.main-bar, .bottom-row, .view-tools, section.chart-legend, aside.panel'
const MARGIN = 8, GAP = 10

type Box = { left: number; top: number; right: number; bottom: number }
const meets = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

/**
 * The bar of a selected relationship line. On the page, not in the zoomed chart, so it keeps one size at any zoom: beside
 * the middle of the line, above it, or below when there is no room above, and clear of both people's portraits, names
 * and badges and of the panels over the chart. It follows the chart as it moves.
 */
export const TieLinkbar = forwardRef<HTMLDivElement, { tie: Tie; pos: TiePos; world: RefObject<HTMLDivElement | null>; onRemove: () => void; /** The line was chosen from the keyboard: the focus comes into the bar, also when its file came late. */ take?: boolean }>(function TieLinkbar({ tie, pos, world, onRemove, take }, ref) {
  const t = useT()
  const { byId } = useTieKinds()
  const writes = useTieWrites()
  const floatId = useFloatId()
  const detailsOpen = useTieEditorOpen((o) => o.tie?.id === tie.id)
  const kind = byId.get(tie.kind)
  // Seen from the same one of the two every time, so turning it round goes through every way although the stored ends swap.
  const from = [tie.aId, tie.bId].sort()[0]
  const way = wayFrom(tie, from)
  const ways = kind?.direction
  const turn = nextWay(way, ways)
  const setKind = (id: string) => {
    const next = byId.get(id)
    if (next) void writes.update(tie.id, { kind: id, direction: wayAsStored(fitWay(way, next.direction), from, tie) })
  }

  const bar = useRef<HTMLDivElement | null>(null)
  const [below, setBelow] = useState(false)
  const place = useRef(() => {})
  const kept = useRef<{ sig: string; dy: number; below: boolean } | null>(null)
  const placeNow = () => {
    const el = bar.current, w = world.current
    if (!el || !w) return
    // The chart's scale as drawn now, also halfway through an animated move.
    const k = new DOMMatrix(getComputedStyle(w).transform).a || 1
    const o = w.getBoundingClientRect()
    const mx = o.left + pos.mid.x * k, my = o.top + pos.mid.y * k
    const off = mx < appLeft() || mx > appRight() || my < 0 || my > appHeight()
    el.style.visibility = off ? 'hidden' : ''
    if (off) return
    const rect = (e: Element): Box => e.getBoundingClientRect()
    const touch = matchMedia('(hover: none)').matches
    const people = [tie.aId, tie.bId].flatMap((id) => {
      const card = w.querySelector(`.pcard[data-person="${CSS.escape(id)}"]`)
      if (!card) return []
      const parts = [card.querySelector('.card-main'), ...card.querySelectorAll('.geno-mark'), ...(touch && card.matches('.focus') ? card.querySelectorAll('.tool') : [])]
      return parts.filter((e): e is Element => !!e).map(rect)
    }).filter((r) => r.right > r.left && r.bottom > r.top)
    const panels = [...document.querySelectorAll(PANELS)].map(rect).filter((r) => r.right > r.left && r.bottom > r.top)
    const bw = el.offsetWidth, bh = el.offsetHeight
    const left = Math.max(appLeft() + MARGIN, Math.min(mx - bw / 2, appRight() - bw - MARGIN))
    const box = (top: number): Box => ({ left, top, right: left + bw, bottom: top + bh })
    const fits = (b: Box) => b.top >= MARGIN && b.bottom <= appHeight() - MARGIN
    // Where it stands is settled when the chart moves or the bar changes size, not when a pointer passes over a card (which
    // opens its badges and buttons): the bar stays where it first stood, by the line that was pressed.
    const sig = `${getComputedStyle(w).transform}|${bw}|${bh}|${innerWidth}|${appHeight()}|${appLeft()}|${Math.round(my)}`
    if (kept.current?.sig === sig) {
      const top = my + kept.current.dy
      el.style.left = `${Math.round(left)}px`
      el.style.top = `${Math.round(Math.max(MARGIN, Math.min(top, appHeight() - bh - MARGIN)))}px`
      setBelow(kept.current.below)
      return
    }
    const tries = [{ top: my - GAP - bh, below: false }, { top: my + GAP, below: true }]
    if (people.length) tries.push({ top: Math.min(...people.map((r) => r.top)) - GAP - bh, below: false }, { top: Math.max(...people.map((r) => r.bottom)) + GAP, below: true })
    const best = tries.find((c) => fits(box(c.top)) && !people.some((r) => meets(box(c.top), r)) && !panels.some((r) => meets(box(c.top), r)))
      ?? tries.find((c) => fits(box(c.top)) && !people.some((r) => meets(box(c.top), r)))
      ?? tries[0]
    el.style.left = `${Math.round(left)}px`
    el.style.top = `${Math.round(Math.max(MARGIN, Math.min(best.top, appHeight() - bh - MARGIN)))}px`
    setBelow(best.below)
    kept.current = { sig, dy: best.top - my, below: best.below }
  }
  // After every change of the chart under it, and with every frame of a pan, a zoom or an animated move.
  useLayoutEffect(() => { place.current = placeNow; placeNow() })
  useEffect(() => {
    const w = world.current, el = bar.current
    if (!w || !el) return
    let raf = 0, until = 0, last = '', still = 0
    // Place the bar with every frame for as long as the chart is moving (a pan, a zoom, an eased move of any length), and
    // for a few frames after it stops, so it never stays where the move was when it began.
    const frame = () => {
      place.current()
      const now = getComputedStyle(w).transform
      still = now === last ? still + 1 : 0
      last = now
      if (still < 10 && performance.now() < until) raf = requestAnimationFrame(frame)
    }
    const soon = () => {
      until = performance.now() + 2500
      still = 0
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(frame)
    }
    w.addEventListener('transitionend', soon)
    const mo = new MutationObserver(soon)
    mo.observe(w, { attributes: true, attributeFilter: ['style', 'class'] })
    const ro = new ResizeObserver(soon)
    ro.observe(el)
    addEventListener('resize', soon)
    return () => { mo.disconnect(); ro.disconnect(); cancelAnimationFrame(raf); removeEventListener('resize', soon); w.removeEventListener('transitionend', soon) }
  }, [world])

  useEffect(() => { if (take) bar.current?.querySelector<HTMLButtonElement>('[role=combobox]')?.focus({ preventScroll: true }) }, []) // eslint-disable-line react-hooks/exhaustive-deps -- once, as the bar comes
  const setRef = (el: HTMLDivElement | null) => {
    bar.current = el
    if (typeof ref === 'function') ref(el)
    else if (ref) ref.current = el
  }
  return (
    <Portal><div ref={setRef} data-float={floatId} className="float tie-bar" data-below={below || undefined} style={{ left: 0, top: 0, visibility: 'hidden' }} {...stop}>
      <TieSwatch kind={kind} way={wayFrom(tie, tie.aId)} className="mx-1" />
      <TieKindSelect value={tie.kind} onChange={setKind} below={below} />
      {turn !== way && <IconButton icon={ArrowRightLeft} size="xs" className={iconBtn} aria-label={t('Turn the relationship round')} onClick={() => void writes.update(tie.id, { direction: wayAsStored(turn, from, tie) })} />}
      <IconButton icon={SlidersHorizontal} size="xs" className={iconBtn} aria-label={t('Details…')} aria-haspopup="dialog" aria-expanded={detailsOpen} onClick={() => openTieEditor({ tie, a: tie.aId })} />
      {/* Apart from the rest: a finger reaching for the details does not land on delete. */}
      <span className="tie-bar-sep" aria-hidden />
      <IconButton action="delete" className="linkbar-del" aria-label={t('Remove the relationship')} onClick={onRemove} />
    </div></Portal>
  )
})

/**
 * The kind of a relationship, chosen from its categories as the catalogue groups them, each under its heading. The list
 * opens away from the line: upwards from a bar above it, downwards from a bar below it, when there is room.
 */
function TieKindSelect({ value, onChange, below }: { value: string; onChange: (id: string) => void; below: boolean }) {
  const t = useT()
  const options = useTieOptions(value)
  return <Select size="quiet" aria-label={t('Kind of relationship')} className="tie-kind max-w-[13rem]"
    panelClassName="tie-kind-list w-[min(19rem,calc(var(--app-w)-16px))]" side={below ? 'bottom' : 'top'}
    value={value} options={options} onChange={onChange} />
}

/** “+ Relationship” in the bar over a family line: a relationship line between the two people it joins. */
export function TieAddButton({ a, b }: { a: string; b: string }) {
  const t = useT()
  const open = useTieEditorOpen((o) => !o.tie && o.a === a && o.b === b)
  return (
    <Button variant="ghost" aria-haspopup="dialog" aria-expanded={open} className="h-[26px] min-h-0 gap-1 px-1.5 text-xs font-normal text-ink-soft hover:text-ink" title={t('Add relationship')} onClick={() => openTieEditor({ a, b })}>
      <ActionIcon action="add" size={13} /> {t('Relationship…')}
    </Button>
  )
}
