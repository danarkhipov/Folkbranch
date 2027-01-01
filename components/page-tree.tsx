'use client'
// A person's pages as a tree, the way Notion's sidebar works: one line per page, actions on hover, drag to reorder or nest
// with a thin line where the page will land, and the same moves from the keyboard and the page's menu.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Portal } from '@/components/ui/overlay'
import { ChevronRight } from 'lucide-react'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { useApp, useT, useWords } from '@/lib/client'
import { cn } from '@/lib/utils'
import { ancestors, childrenOf, edgeScroll, flatten, isWithin, LONG_PRESS_MS, longPress, parentOf, placement, shift, type Move, type Zone } from '@/lib/page-tree'
import type { PageMeta } from '@/lib/types'
import { PageIcon } from './page-icon'
import { PageIconButton } from './page-icon-button'
import { PageMenu, type PageActions } from './page-menu'

export type { PageActions }

// Which pages are folded is kept in this browser, the same for every tree on the screen.
const COLLAPSED = 'page-tree-collapsed'
const listeners = new Set<() => void>()
let folded: Set<string> | null = null
const noneFolded = new Set<string>()
const getFolded = () => {
  if (!folded) {
    try { folded = new Set<string>(JSON.parse(localStorage.getItem(COLLAPSED) ?? '[]')) } catch { folded = new Set() }
  }
  return folded
}
const setFolded = (next: Set<string>) => {
  folded = next
  try { localStorage.setItem(COLLAPSED, JSON.stringify([...next])) } catch {}
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const INDENT = 16
const pad = (depth: number) => 4 + depth * INDENT

type Drop = { page: PageMeta; zone: Zone; depth: number }

/** How a tree row shows its last change: a short date this year, with the year before that. */
function useWhen() {
  const { lang } = useWords()
  const thisYear = new Date().getFullYear()
  const day = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' })
  const dayYear = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' })
  const full = new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeStyle: 'short' })
  return { short: (at: number) => (new Date(at).getFullYear() === thisYear ? day : dayYear).format(at), full: (at: number) => full.format(at) }
}

/**
 * The tree. `query` and `order: 'recent'` turn it into a flat list (each page then says where it sits, and dragging waits
 * until the tree is back); `dates` puts the last change at the end of each row.
 */
export function PageTree({ pages, selected, actions, label, query = '', order = 'tree', dates = false }: { pages: PageMeta[]; selected?: string; actions: PageActions; label: string; query?: string; order?: 'tree' | 'recent'; dates?: boolean }) {
  const { t, canEdit: mayEdit } = useApp()
  const when = useWhen()
  const q = query.trim().toLowerCase()
  const flat = !!q || order === 'recent'
  // In a flat list a page cannot be dropped between others: the order there is not the tree's.
  const canEdit = mayEdit
  const path = (p: PageMeta) => ancestors(pages, p.id).map((a) => a.title || t('Untitled')).join(' › ')
  const root = useRef<HTMLDivElement>(null)
  const collapsed = useSyncExternalStore(subscribe, getFolded, () => noneFolded)
  const toggle = (id: string, open?: boolean) => {
    const next = new Set(getFolded())
    if (open ?? next.has(id)) next.delete(id)
    else next.add(id)
    setFolded(next)
  }
  // The open page is always in sight: whatever holds it opens.
  useEffect(() => {
    if (!selected) return
    const hidden = new Set(ancestors(pages, selected).map((p) => p.id))
    if ([...getFolded()].some((id) => hidden.has(id))) setFolded(new Set([...getFolded()].filter((id) => !hidden.has(id))))
  }, [selected, pages])

  const rows = flat
    ? flatten(pages).filter((r) => !q || (r.page.title || t('Untitled')).toLowerCase().includes(q)).sort((a, b) => (order === 'recent' ? b.page.updatedAt - a.page.updatedAt : 0)).map((r) => ({ ...r, depth: 0, children: 0 }))
    : flatten(pages, collapsed)
  const [focusId, setFocusId] = useState<string | null>(null)
  const current = rows.some((r) => r.page.id === focusId) ? focusId : selected && rows.some((r) => r.page.id === selected) ? selected : rows[0]?.page.id
  const focusRow = (id: string | undefined) => {
    if (!id) return
    setFocusId(id)
    root.current?.querySelector<HTMLElement>(`[data-tree-row="${CSS.escape(id)}"]`)?.focus()
  }
  const [renaming, setRenaming] = useState<string | null>(null)
  const rename = (p: PageMeta) => {
    if (p.id === selected && actions.focusTitle()) return
    setRenaming(p.id)
  }

  // Dragging: by mouse or pen, after the pointer has gone a few pixels, so a click still opens the page; by finger, after
  // resting on the page for a moment, so a swipe still scrolls the list.
  const [dragging, setDragging] = useState<string | null>(null)
  // The preview is the row itself, lifted: it keeps the spot of the row it was taken by, where the pointer took it.
  const [ghost, setGhost] = useState<{ x: number; y: number; ox: number; oy: number; w: number; h: number; touch: boolean } | null>(null)
  const [drop, setDrop] = useState<Drop | null>(null)
  const justDragged = useRef(false)
  // A long press on a touch screen would also open the system's menu on a link or text; it is the start of a drag here.
  const touching = useRef(false)
  const hit = (x: number, y: number, dragId: string, list: PageMeta[]): Drop | null => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null
    if (!el || !root.current?.contains(el)) return null
    if (el.closest('[data-tree-end]')) {
      const last = childrenOf(list, null).at(-1)
      return last && placement(list, dragId, last, 'after') ? { page: last, zone: 'after', depth: 0 } : null
    }
    const row = el.closest<HTMLElement>('[data-tree-row]')
    const page = row && list.find((p) => p.id === row.dataset.treeRow)
    if (!row || !page || isWithin(list, dragId, page.id)) return null
    const r = row.getBoundingClientRect()
    const f = (y - r.top) / r.height
    let zone: Zone = f < 0.28 ? 'before' : f > 0.72 ? 'after' : 'inside'
    let target = page
    // Under an open page with pages inside, the line stands between it and its first child: that is where it goes.
    const first = childrenOf(list, page.id)[0]
    if (zone === 'after' && first && !getFolded().has(page.id)) {
      if (first.id === dragId) return null
      target = first
      zone = 'before'
    }
    if (!placement(list, dragId, target, zone)) return null
    return { page: target, zone, depth: ancestors(list, target.id).length }
  }
  const startDrag = (e: React.PointerEvent, p: PageMeta) => {
    if (!canEdit || flat || e.button !== 0 || renaming) return
    if ((e.target as HTMLElement).closest('button, input')) return
    const touch = e.pointerType === 'touch'
    touching.current = touch
    const list = pages
    const sx = e.clientX, sy = e.clientY, t0 = e.timeStamp
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const grab = { w: Math.min(box.width, 320), h: box.height, ox: Math.min(sx - box.left, 312), oy: sy - box.top }
    let at = { x: sx, y: sy }
    let started = false
    let target: Drop | null = null
    let expandTimer: ReturnType<typeof setTimeout> | undefined
    let pressTimer: ReturnType<typeof setTimeout> | undefined
    let expandFor: string | null = null
    let frame = 0
    const scroller = scrollParent(root.current)
    const overflow = scroller?.style.overflowY ?? ''
    // Once a finger is dragging a page, the list must not scroll under it; the autoscroll below moves it instead.
    const hold = (ev: TouchEvent) => { if (ev.cancelable) ev.preventDefault() }
    const aim = () => {
      target = hit(at.x, at.y, p.id, list)
      setDrop(target)
      // Holding over a closed page opens it, so a page can go deep without letting go.
      const over = target?.zone === 'inside' && getFolded().has(target.page.id) ? target.page.id : null
      if (over !== expandFor) {
        clearTimeout(expandTimer)
        expandFor = over
        if (over) expandTimer = setTimeout(() => toggle(over, true), 650)
      }
    }
    const tick = () => {
      if (!started) return
      const r = scroller?.getBoundingClientRect()
      const by = r ? edgeScroll(at.y, r.top, r.bottom, touch ? 56 : 28) : 0
      if (scroller && by) {
        const before = scroller.scrollTop
        scroller.scrollTop += by
        if (scroller.scrollTop !== before) aim()
      }
      frame = requestAnimationFrame(tick)
    }
    const begin = () => {
      started = true
      setDragging(p.id)
      document.body.style.userSelect = 'none'
      document.body.style.cursor = 'grabbing'
      if (touch) {
        if (scroller) scroller.style.overflowY = 'hidden'
        window.addEventListener('touchmove', hold, { passive: false })
      }
      setGhost({ ...at, ...grab, touch })
      aim()
      frame = requestAnimationFrame(tick)
    }
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return
      at = { x: ev.clientX, y: ev.clientY }
      if (!started) {
        // A finger that moves before the press is done is swiping: let the list scroll.
        if (touch) { if (longPress(ev.timeStamp - t0, at.x - sx, at.y - sy) === 'cancel') end(false); return }
        if (Math.hypot(at.x - sx, at.y - sy) < 5) return
        begin()
      }
      setGhost({ ...at, ...grab, touch })
      aim()
    }
    const end = (commit: boolean) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('touchmove', hold)
      clearTimeout(expandTimer)
      clearTimeout(pressTimer)
      cancelAnimationFrame(frame)
      if (touch && scroller) scroller.style.overflowY = overflow
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
      if (started) {
        justDragged.current = true
        // The click that follows a finger lifting comes a little later than a mouse's.
        setTimeout(() => { justDragged.current = false }, touch ? 400 : 0)
        started = false
      }
      setDragging(null)
      setGhost(null)
      setDrop(null)
      const to = commit && target ? placement(list, p.id, target.page, target.zone) : null
      if (to) actions.move(p.id, to)
    }
    const up = (ev: PointerEvent) => { if (ev.pointerId === e.pointerId) end(true) }
    const cancel = (ev: PointerEvent) => { if (ev.pointerId === e.pointerId) end(false) }
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(false) } }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', key, true)
    if (touch) pressTimer = setTimeout(() => { if (longPress(LONG_PRESS_MS, at.x - sx, at.y - sy) === 'drag') begin() }, LONG_PRESS_MS)
  }

  const shiftBy = (p: PageMeta, how: Move) => {
    const to = shift(pages, p.id, how)
    if (to) actions.move(p.id, to)
  }
  const onKey = (e: React.KeyboardEvent, p: PageMeta, i: number, children: number) => {
    if (e.target !== e.currentTarget) return
    const open = children > 0 && !collapsed.has(p.id)
    if (canEdit && !flat && e.altKey && e.shiftKey) {
      const how = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowRight: 'indent', ArrowLeft: 'outdent' } as const)[e.key as 'ArrowUp']
      if (how) { e.preventDefault(); shiftBy(p, how); return }
    }
    const go = (id: string | undefined) => { e.preventDefault(); focusRow(id) }
    if (e.key === 'ArrowDown') go(rows[i + 1]?.page.id)
    else if (e.key === 'ArrowUp') go(rows[i - 1]?.page.id)
    else if (e.key === 'Home') go(rows[0]?.page.id)
    else if (e.key === 'End') go(rows.at(-1)?.page.id)
    else if (e.key === 'ArrowRight') { e.preventDefault(); if (children && !open) toggle(p.id, true); else if (open) focusRow(rows[i + 1]?.page.id) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); if (open) toggle(p.id, false); else focusRow(parentOf(pages, p) ?? undefined) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); actions.open(p.id) }
    else if (e.key === 'F2' && canEdit) { e.preventDefault(); rename(p) }
    else if (e.key === 'Delete' && canEdit) { e.preventDefault(); actions.remove(p) }
  }

  const dragged = dragging ? pages.find((p) => p.id === dragging) : undefined
  return (
    <div ref={root} role="tree" aria-label={label} className="flex min-h-full flex-col gap-1">
      {rows.map(({ page: p, depth, children }, i) => {
        const open = children > 0 && !collapsed.has(p.id)
        const into = drop?.page.id === p.id && drop.zone === 'inside'
        const line = drop?.page.id === p.id && drop.zone !== 'inside' ? drop.zone : null
        return (
          <div
            key={p.id}
            role="treeitem"
            aria-level={depth + 1}
            aria-expanded={children ? open : undefined}
            aria-selected={selected === p.id}
            tabIndex={current === p.id ? 0 : -1}
            data-tree-row={p.id}
            className={cn(
              'group/row relative flex min-h-9 flex-none cursor-pointer select-none items-center [-webkit-touch-callout:none] gap-0.5 rounded-md py-0.5 pe-1.5 text-sm transition-colors duration-100 motion-reduce:transition-none pointer-coarse:min-h-11 pointer-coarse:pe-0.5',
              selected === p.id ? 'bg-accent font-medium text-ink' : 'bg-transparent text-ink-soft hover:bg-muted hover:text-ink focus-within:bg-muted has-[[data-state=open]]:bg-muted',
              dragging === p.id && 'opacity-40',
              into && '!bg-rust/10 text-ink',
            )}
            style={{ paddingInlineStart: pad(depth) }}
            onFocus={(e) => { if (e.target === e.currentTarget) setFocusId(p.id) }}
            onClick={() => { if (!justDragged.current && renaming !== p.id) actions.open(p.id) }}
            onDoubleClick={(e) => { if (canEdit && !(e.target as HTMLElement).closest('button')) rename(p) }}
            onPointerDown={(e) => startDrag(e, p)}
            onContextMenu={(e) => { if (canEdit && touching.current) e.preventDefault() }}
            onKeyDown={(e) => onKey(e, p, i, children)}
          >
            {/* A thin line for each level above, so the eye can follow a long branch down. */}
            {Array.from({ length: depth }, (_, d) => <span key={d} aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-border" style={{ insetInlineStart: pad(d) + 10 }} />)}
            {children
              ? (
                <IconButton size="xs" tabIndex={-1} aria-label={open ? t('Collapse') : t('Expand')} className="size-6 flex-none rounded hover:bg-border before:absolute before:-inset-2.5 before:hidden pointer-coarse:relative pointer-coarse:min-h-0 pointer-coarse:min-w-0 pointer-coarse:before:block" onClick={(e) => { e.stopPropagation(); toggle(p.id) }}>
                  <ChevronRight size={14} className={cn('transition-transform duration-150 motion-reduce:transition-none', open ? 'rotate-90' : 'rtl:-scale-x-100')} />
                </IconButton>
              )
              : <span className="size-6 flex-none" />}
            {/* Under a finger the icon is part of the row (a tap opens the page); its icon is changed from the row's menu or by the title. */}
            <PageIconButton icon={p.icon} canEdit={mayEdit} onPick={(icon) => actions.icon(p, icon)} className="pointer-coarse:pointer-events-none pointer-coarse:min-h-0 pointer-coarse:min-w-0" />
            {renaming === p.id
              ? <RenameInput page={p} onDone={(title) => { setRenaming(null); if (title !== null && title !== p.title) actions.rename(p, title); focusRow(p.id) }} />
              : (
                // A long title goes on to a second line rather than being cut after a few letters; the whole of it is in the tooltip.
                <span className="min-w-0 ps-0.5 leading-[1.3]">
                  <span dir="auto" className="line-clamp-2 break-words" title={p.title || undefined}>{p.title || <span className="text-ink-faint">{t('Untitled')}</span>}</span>
                  {flat && path(p) && <span className="block truncate text-xs font-normal text-ink-faint" title={path(p)}>{path(p)}</span>}
                </span>
              )}
            {/* The title takes its own width, so a title written right to left still starts where the others do. */}
            {renaming !== p.id && <span aria-hidden className="min-w-0 flex-1" />}
            {dates && renaming !== p.id && (
              <time dateTime={new Date(p.updatedAt).toISOString()} title={`${t('Last change')}: ${when.full(p.updatedAt)}`} className={cn('flex-none ps-2 text-xs font-normal text-ink-faint tabular-nums', mayEdit && '[@media(hover:hover)]:group-hover/row:invisible [@media(hover:hover)]:group-focus-within/row:invisible')}>{when.short(p.updatedAt)}</time>
            )}
            {mayEdit && renaming !== p.id && (
              // Where a pointer can hover, the actions stand over the end of the row only while it is pointed at, so the title keeps the width.
              <span className="ms-auto flex flex-none items-center gap-0.5 rounded-e-md bg-inherit [@media(hover:hover)]:absolute [@media(hover:hover)]:inset-y-0 [@media(hover:hover)]:end-0 [@media(hover:hover)]:pe-1.5 [@media(hover:hover)]:ps-1 [@media(hover:hover)]:group-[:not(:hover):not(:focus-within):not(:has([data-state=open]))]/row:opacity-0">
                <IconButton
                  action="add"
                  size="xs"
                  tabIndex={current === p.id ? 0 : -1}
                  aria-label={t('Add a page inside')}
                  className="size-6 min-h-0 min-w-0 rounded opacity-0 hover:bg-border group-hover/row:opacity-100 group-focus-within/row:opacity-100 [@media(hover:none)]:hidden"
                  onClick={(e) => { e.stopPropagation(); toggle(p.id, true); actions.add(p.id) }}
                />
                <PageMenu tabbable={current === p.id} page={p} pages={pages} actions={actions} onRename={() => rename(p)} className={(open) => cn('pointer-coarse:size-9 pointer-coarse:min-h-0 pointer-coarse:min-w-0 relative before:absolute before:-inset-1 before:hidden pointer-coarse:before:block group-hover/row:opacity-100 group-focus-within/row:opacity-100 [@media(hover:none)]:opacity-100', open ? 'opacity-100' : 'opacity-0')} />
              </span>
            )}
            {line && <span aria-hidden className={cn('pointer-events-none absolute end-1 h-[2px] rounded-full bg-rust/80', line === 'before' ? '-top-px' : '-bottom-px')} style={{ insetInlineStart: pad(drop!.depth) + 22 }} />}
          </div>
        )
      })}
      {/* Room under the last page: a drop here puts the page at the end of the top level. */}
      <div data-tree-end aria-hidden className="min-h-6 flex-1" />
      {dragged && ghost && (
        <Portal><div aria-hidden data-tree-ghost="" className="pointer-events-none fixed left-0 top-0 z-[100] flex items-center gap-1.5 rounded-md border border-border bg-card/95 px-2 text-sm text-ink shadow-[0_6px_18px_rgb(60_45_20/.16)]" style={{ width: ghost.w, height: ghost.h, transform: `translate3d(${ghost.x - ghost.ox}px, ${ghost.y - ghost.oy}px, 0)${ghost.touch ? ' scale(1.03)' : ''}` }}>
          <PageIcon icon={dragged.icon} />
          <span className="min-w-0 truncate">{dragged.title || t('Untitled')}</span>
        </div></Portal>
      )}
    </div>
  )
}

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let cur = el?.parentElement; cur; cur = cur.parentElement) {
    const y = getComputedStyle(cur).overflowY
    if ((y === 'auto' || y === 'scroll') && cur.scrollHeight > cur.clientHeight) return cur
  }
  return null
}

function RenameInput({ page, onDone }: { page: PageMeta; onDone: (title: string | null) => void }) {
  const t = useT()
  const [value, setValue] = useState(page.title)
  const done = useRef(false)
  const finish = (title: string | null) => { if (!done.current) { done.current = true; onDone(title) } }
  const input = useRef<HTMLInputElement>(null)
  // Escape cancels the rename and goes no further: a dropdown around the tree listens on the document and would close with it.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.target !== input.current) return
      e.stopPropagation()
      finish(null)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  return (
    <Input
      ref={input}
      size="sm"
      autoFocus
      value={value}
      aria-label={t('Title_name')}
      placeholder={t('Untitled')}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') finish(value.trim())
      }}
      onBlur={() => finish(value.trim())}
      className="h-6 flex-1 px-1.5 pointer-coarse:h-8"
    />
  )
}
