'use client'
// The bar over a selected relationship line on the chart: its kind, which way it goes, the rest in the editor, delete.
// And “+ Relationship” for the bars over a couple's or a parent's line, which opens the editor with both people set.
import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { appLeft, appRight } from '@/lib/app-box'
import { createPortal } from 'react-dom'
import { Select as Primitive } from 'radix-ui'
import { ArrowRightLeft, Check, ChevronDown, Plus, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useApp } from '@/lib/client'
import { TIE_CATEGORIES, tieCategory } from '@/lib/genogram-ties'
import type { TiePos } from '@/lib/graph/ties'
import { fitWay, nextWay, wayAsStored, wayFrom } from '@/lib/tie-edit'
import type { Tie } from '@/lib/types'
import { openTieEditor, TieSwatch, useTieEditorOpen, useTieKinds, useTieWords, useTieWrites } from './genogram-ties'

const stop = { onPointerDown: (e: React.SyntheticEvent) => e.stopPropagation(), onMouseDown: (e: React.SyntheticEvent) => e.stopPropagation(), onClick: (e: React.SyntheticEvent) => e.stopPropagation() }
const iconBtn = 'grid size-[26px] place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink'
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
export const TieLinkbar = forwardRef<HTMLDivElement, { tie: Tie; pos: TiePos; world: RefObject<HTMLDivElement | null>; onRemove: () => void }>(function TieLinkbar({ tie, pos, world, onRemove }, ref) {
  const { t } = useApp()
  const { byId } = useTieKinds()
  const writes = useTieWrites()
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
    const off = mx < appLeft() || mx > appRight() || my < 0 || my > innerHeight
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
    const fits = (b: Box) => b.top >= MARGIN && b.bottom <= innerHeight - MARGIN
    // Where it stands is settled when the chart moves or the bar changes size, not when a pointer passes over a card (which
    // opens its badges and buttons): the bar stays where it first stood, by the line that was pressed.
    const sig = `${getComputedStyle(w).transform}|${bw}|${bh}|${innerWidth}|${innerHeight}|${appLeft()}|${Math.round(my)}`
    if (kept.current?.sig === sig) {
      const top = my + kept.current.dy
      el.style.left = `${Math.round(left)}px`
      el.style.top = `${Math.round(Math.max(MARGIN, Math.min(top, innerHeight - bh - MARGIN)))}px`
      setBelow(kept.current.below)
      return
    }
    const tries = [{ top: my - GAP - bh, below: false }, { top: my + GAP, below: true }]
    if (people.length) tries.push({ top: Math.min(...people.map((r) => r.top)) - GAP - bh, below: false }, { top: Math.max(...people.map((r) => r.bottom)) + GAP, below: true })
    const best = tries.find((c) => fits(box(c.top)) && !people.some((r) => meets(box(c.top), r)) && !panels.some((r) => meets(box(c.top), r)))
      ?? tries.find((c) => fits(box(c.top)) && !people.some((r) => meets(box(c.top), r)))
      ?? tries[0]
    el.style.left = `${Math.round(left)}px`
    el.style.top = `${Math.round(Math.max(MARGIN, Math.min(best.top, innerHeight - bh - MARGIN)))}px`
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

  const setRef = (el: HTMLDivElement | null) => {
    bar.current = el
    if (typeof ref === 'function') ref(el)
    else if (ref) ref.current = el
  }
  return createPortal(
    <div ref={setRef} className="float tie-bar" data-below={below || undefined} style={{ left: 0, top: 0, visibility: 'hidden' }} {...stop}>
      <TieSwatch kind={kind} way={wayFrom(tie, tie.aId)} className="mx-1" />
      <TieKindSelect value={tie.kind} onChange={setKind} below={below} />
      {turn !== way && <button type="button" className={iconBtn} title={t('Turn the relationship round')} aria-label={t('Turn the relationship round')} onClick={() => void writes.update(tie.id, { direction: wayAsStored(turn, from, tie) })}><ArrowRightLeft size={14} aria-hidden /></button>}
      <button type="button" className={iconBtn} title={t('Details…')} aria-label={t('Details…')} aria-haspopup="dialog" aria-expanded={detailsOpen} onClick={() => openTieEditor({ tie, a: tie.aId })}><SlidersHorizontal size={14} aria-hidden /></button>
      {/* Apart from the rest: a finger reaching for the details does not land on delete. */}
      <span className="tie-bar-sep" aria-hidden />
      <button type="button" className="linkbar-del" title={t('Remove the relationship')} aria-label={t('Remove the relationship')} onClick={onRemove}><Trash2 size={14} aria-hidden /></button>
    </div>,
    document.body,
  )
})

/**
 * The kind of a relationship, chosen from its categories as the catalogue groups them, each under its heading. The list
 * opens away from the line: upwards from a bar above it, downwards from a bar below it, when there is room.
 */
function TieKindSelect({ value, onChange, below }: { value: string; onChange: (id: string) => void; below: boolean }) {
  const { t } = useApp()
  const { kinds } = useTieKinds()
  const words = useTieWords()
  const offered = kinds.filter((k) => !k.hidden || k.id === value)
  const categories = [...TIE_CATEGORIES.map((c) => c.id), ...new Set(offered.filter((k) => !tieCategory(k.category)).map((k) => k.category))]
  const groups = categories.map((c) => [c, offered.filter((k) => k.category === c)] as const).filter(([, list]) => list.length)
  return (
    <Primitive.Root value={value} onValueChange={onChange}>
      <Primitive.Trigger aria-label={t('Kind of relationship')} className="pick tie-kind inline-flex min-h-6 min-w-0 max-w-[13rem] items-center justify-between gap-1.5 rounded-md pl-1 pr-0.5 text-left text-xs text-ink-soft outline-none hover:bg-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-ring/40">
        <span className="min-w-0 break-anywhere"><Primitive.Value /></span>
        <Primitive.Icon className="flex-none text-ink-soft"><ChevronDown size={12} /></Primitive.Icon>
      </Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content position="popper" side={below ? 'bottom' : 'top'} sideOffset={6} collisionPadding={8} className="float tie-kind-list z-[60] max-h-[min(420px,var(--radix-select-content-available-height))] w-[min(19rem,calc(var(--app-w)-16px))] overflow-hidden !bg-[#fffdf8] text-sm text-ink">
          <Primitive.Viewport className="px-1 pb-1">
            {groups.map(([category, list]) => (
              <Primitive.Group key={category}>
                <Primitive.Label className="tie-kind-head sticky top-0 z-[1] bg-[#fffdf8] px-2 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-ink-soft">{words.category(category)}</Primitive.Label>
                {list.map((k) => (
                  <Primitive.Item key={k.id} value={k.id} className="tie-kind-item relative flex min-h-8 cursor-pointer select-none items-center gap-2 rounded-md py-1 pl-2 pr-7 outline-none data-[highlighted]:bg-muted">
                    <TieSwatch kind={k} />
                    <Primitive.ItemText>{words.label(k)}</Primitive.ItemText>
                    <Primitive.ItemIndicator className="absolute right-2 text-ink-soft"><Check size={14} /></Primitive.ItemIndicator>
                  </Primitive.Item>
                ))}
              </Primitive.Group>
            ))}
          </Primitive.Viewport>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  )
}

/** “+ Relationship” in the bar over a family line: a relationship line between the two people it joins. */
export function TieAddButton({ a, b }: { a: string; b: string }) {
  const { t } = useApp()
  const open = useTieEditorOpen((o) => !o.tie && o.a === a && o.b === b)
  return (
    <button type="button" aria-haspopup="dialog" aria-expanded={open} className="inline-flex h-[26px] items-center gap-1 rounded-md px-1.5 text-ink-soft hover:bg-muted hover:text-ink" title={t('Add relationship')} onClick={() => openTieEditor({ a, b })}>
      <Plus size={13} aria-hidden /> {t('Relationship…')}
    </button>
  )
}
