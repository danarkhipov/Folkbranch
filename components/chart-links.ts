'use client'
import { useState } from 'react'
import { AVATAR_CY, type EdgePos, type Layout, type UnionPos } from '@/lib/graph/layout'
import { useApp } from '@/lib/client'
import { handlesOf, type MoveHandle, type Source } from './chart-link-handles'
import { useLinkWrites } from './chart-link-writes'

export type { MoveHandle } from './chart-link-handles'

// The second finger turns a drag into a pinch. Never treat its release as a drop.
function trackDrag(start: React.PointerEvent, move: (e: PointerEvent) => void, end: (e: PointerEvent) => void, cancel: () => void) {
  const listeners = new AbortController()
  const options = { signal: listeners.signal }
  const stop = () => { listeners.abort(); cancel() }
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' && e.pointerId !== start.pointerId) stop()
  }, { ...options, capture: true })
  window.addEventListener('pointermove', (e) => { if (e.pointerId === start.pointerId) move(e) }, options)
  window.addEventListener('pointercancel', (e) => { if (e.pointerId === start.pointerId) stop() }, options)
  window.addEventListener('pointerup', (e) => {
    if (e.pointerId !== start.pointerId) return
    listeners.abort()
    end(e)
  }, options)
}

/** Drawing a link: drag from an avatar, a plus or a family dot. With Alt (⌥) held on release, a person to a person is a relationship line. */
export function useLinkDrawing(layout: Layout, toChart: (cx: number, cy: number) => { x: number; y: number }, onDragStart: () => void, anchorForEdit: (id: string) => () => void) {
  const app = useApp()
  const { byId, t } = app
  const { nameOf, verdictFor, finishLink, moveEnd } = useLinkWrites(layout, anchorForEdit)

  const [draft, setDraft] = useState<{ x1: number; y1: number; x2: number; y2: number; target: string | null; targetUnion: string | null; label: string; cx: number; cy: number } | null>(null)

  /** A press becomes a drag only after a few pixels, so plain clicks keep working. */
  const startLink = (e: React.PointerEvent, source: Source, fromX: number, fromY: number, onEmpty: (dir: 'up' | 'down' | 'side') => void) => {
    if (!app.canEdit || e.button || (e.pointerType === 'touch' && !e.isPrimary)) return
    const startX = e.clientX, startY = e.clientY
    let active = false
    /** The person card or the couple's dot under the pointer, whichever is on top; a dot takes a drop only from a person. */
    const targetAt = (cx: number, cy: number): { person: string | null; union: string | null } => {
      const hit = document.elementsFromPoint(cx, cy).find((el) => el.closest('[data-person]') || ('person' in source && el.closest('[data-union]')))
      const id = hit?.closest<HTMLElement>('[data-person]')?.dataset.person
      if (id) return { person: !byId.get(id)?.hidden ? id : null, union: null }
      return { person: null, union: hit?.closest<HTMLElement>('[data-union]')?.dataset.union ?? null }
    }
    const move = (ev: PointerEvent) => {
      if (!active && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return
      active = true
      onDragStart()
      const p = toChart(ev.clientX, ev.clientY)
      const hit = targetAt(ev.clientX, ev.clientY)
      const sameAsSource = !!hit.person && 'person' in source && hit.person === source.person
      const over = (hit.person || hit.union) && !sameAsSource
      const rel = over ? verdictFor(source, hit) : null
      const tie = ev.altKey && over && !!hit.person && 'person' in source
      const label = tie ? t('Release to add a relationship')
        : !over ? t('Release to add someone new')
        : !rel ? t('These people are already linked')
        : 'refuse' in rel ? t(rel.refuse)
        : t(rel.label).replace('{name}', () => ('set' in rel && rel.name ? nameOf(rel.name) : ''))
      setDraft({
        x1: fromX, y1: fromY, x2: p.x, y2: p.y, cx: ev.clientX, cy: ev.clientY, label,
        target: over ? hit.person : null, targetUnion: !tie && over && rel && !('refuse' in rel) ? hit.union : null,
      })
    }
    const up = (ev: PointerEvent) => {
      if (!active) return
      setDraft(null)
      // The click that follows this release must not open the panel or a window.
      const swallow = (c: Event) => { c.stopPropagation(); c.preventDefault() }
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 200)
      const hit = targetAt(ev.clientX, ev.clientY)
      if ((hit.person || hit.union) && !('person' in source && hit.person === source.person)) finishLink(source, hit, ev.altKey, { x: ev.clientX, y: ev.clientY })
      else if (!hit.person && !hit.union) {
        const dx = ev.clientX - startX, dy = ev.clientY - startY
        onEmpty(Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? 'up' : 'down') : 'side')
      }
    }
    trackDrag(e, move, up, () => setDraft(null))
  }
  const handlesFor = (edges: EdgePos[], union?: UnionPos) => handlesOf({ canEdit: app.canEdit, byId, t, edges, union })

  const startEndMove = (e: React.PointerEvent, h: MoveHandle) => {
    if (!app.canEdit || e.button || (e.pointerType === 'touch' && !e.isPrimary)) return
    e.stopPropagation()
    const startX = e.clientX, startY = e.clientY
    let active = false
    const targetAt = (cx: number, cy: number) => {
      const id = document.elementsFromPoint(cx, cy).find((el) => el.closest('[data-person]'))?.closest<HTMLElement>('[data-person]')?.dataset.person
      return id && !byId.get(id)?.hidden && !h.exclude.includes(id) ? id : null
    }
    const move = (ev: PointerEvent) => {
      if (!active && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return
      active = true
      onDragStart()
      const p = toChart(ev.clientX, ev.clientY)
      const target = targetAt(ev.clientX, ev.clientY)
      const plan = target ? h.plan(target) : null
      setDraft({ x1: h.x, y1: h.y, x2: p.x, y2: p.y, target: plan && !('refuse' in plan) ? target : null, targetUnion: null, cx: ev.clientX, cy: ev.clientY,
        label: !target ? t('Release on a person to move the end of the link there') : plan && 'refuse' in plan ? t(plan.refuse) : `${t('Move to')}: ${nameOf(target)}` })
    }
    const up = async (ev: PointerEvent) => {
      if (!active) return
      setDraft(null)
      const swallow = (c: Event) => { c.stopPropagation(); c.preventDefault() }
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 200)
      const target = targetAt(ev.clientX, ev.clientY)
      if (!target) return
      await moveEnd(h, target)
    }
    trackDrag(e, move, up, () => setDraft(null))
  }
  const startFromPerson = (e: React.PointerEvent, id: string) => {
    const c = layout.cards.get(id)
    if (!c) return
    startLink(e, { person: id }, c.x, c.y + AVATAR_CY, (dir) => {
      const type = dir === 'side' ? 'spouse' : (dir === 'up') === app.rootsBelow ? 'child' : 'parent'
      app.quickAdd(type, id)
    })
  }

  return { draft, startLink, startFromPerson, startEndMove, handlesFor }
}
