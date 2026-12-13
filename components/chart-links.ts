'use client'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AVATAR_CY, type EdgePos, type Layout, type UnionPos } from '@/lib/graph/layout'
import { api, lastChangeId, useApp } from '@/lib/client'
import { personName } from '@/lib/types'
import { dropOnCouple, relationFor as rules, type LinkSource, type LinkVerdict } from '@/lib/graph/link-rules'
import { openTieEditor } from './tie-controls'
import { openLinkPanel } from './relationship-hosts'
import type { GuessedLink } from './link-panel'
import { qk } from '@/lib/query-keys'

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

type Source = LinkSource
/** Moving one end of a link that is already there: which link and end it is, once the person to move it to is known. */
type MovePlan = { type: 'parent' | 'union'; id: string; also?: string[]; end: 'parent' | 'child' | 'a' | 'b' } | { refuse: string }
export interface MoveHandle { key: string; x: number; y: number; title: string; plan: (target: string) => MovePlan; exclude: string[]; anchorId: string }

/** Drawing a link: drag from an avatar, a plus or a family dot. With Alt (⌥) held on release, a person to a person is a relationship line. */
export function useLinkDrawing(layout: Layout, toChart: (cx: number, cy: number) => { x: number; y: number }, onDragStart: () => void, anchorForEdit: (id: string) => () => void) {
  const app = useApp()
  const { family, byId, t } = app
  const qc = useQueryClient()
  const rowOf = (id: string) => layout.cards.get(id)?.y ?? 0
  const nameOf = (id: string) => personName(byId.get(id)!) || t('Hidden_neuter')

  const [draft, setDraft] = useState<{ x1: number; y1: number; x2: number; y2: number; target: string | null; targetUnion: string | null; label: string; cx: number; cy: number } | null>(null)

  /** What the target becomes for the source, judged by where it stands on the chart. */
  const relationFor = (source: Source, target: string) => rules(
    { parents: family.parents, spouses: family.spouses, sexOf: (id) => byId.get(id)?.sex, rowOf, rootsBelow: !!app.rootsBelow },
    source, target,
  )

  /** The dot of a couple under the pointer is a drop target for a person dragged from their card. */
  const coupleOf = (unionId: string): [string, string] | null => {
    const u = layout.unions.find((x) => x.union.id === unionId)
    return u ? [u.union.aId, u.union.bId] : null
  }
  const verdictFor = (source: Source, hit: { person: string | null; union: string | null }): LinkVerdict => {
    if (hit.union) {
      const couple = coupleOf(hit.union)
      return couple && 'person' in source ? dropOnCouple({ parents: family.parents, spouses: family.spouses, sexOf: (id) => byId.get(id)?.sex, rowOf, rootsBelow: !!app.rootsBelow }, source.person, couple) : null
    }
    return hit.person ? relationFor(source, hit.person) : null
  }

  /** Makes the child's parents exactly these, as one change with one undo. */
  const setParentsAndTell = async (childId: string, parentIds: string[], anchorId: string) => {
    const cancelAnchor = anchorForEdit(anchorId)
    try {
      await api('relations/set-parents', { json: { childId, parentIds } })
    } catch (e) {
      cancelAnchor()
      app.notify(`${t('Could not save')}: ${(e as Error).message}`)
      return
    }
    await qc.invalidateQueries({ queryKey: qk.graph })
    qc.invalidateQueries({ queryKey: qk.history })
    const id = await lastChangeId()
    const text = parentIds.length === 2
      ? t('Now a child of {a} and {b}').replace('{a}', () => nameOf(parentIds[0])).replace('{b}', () => nameOf(parentIds[1]))
      : t('Now a child of {a} only').replace('{a}', () => nameOf(parentIds[0]))
    app.notify(`${nameOf(childId)}: ${text}`, [{ label: t('Undo'), run: async () => { await api(`history/${id}/undo`, { json: {} }); await qc.invalidateQueries() } }])
  }

  /** Runs a link change and offers to take it back. */
  const linkAndTell = async (rel: { type: string; to: string; other: string; otherParentId?: string | null }, text: string) => {
    const cancelAnchor = anchorForEdit(rel.to)
    try {
      await api('relations', { json: rel })
    } catch (e) {
      cancelAnchor()
      app.notify(`${t('Could not save')}: ${(e as Error).message}`)
      return
    }
    await qc.invalidateQueries({ queryKey: qk.graph })
    qc.invalidateQueries({ queryKey: qk.history })
    const id = await lastChangeId()
    app.notify(text, [{ label: t('Undo'), run: async () => { await api(`history/${id}/undo`, { json: {} }); await qc.invalidateQueries() } }])
  }

  const finishLink = (source: Source, hit: { person: string | null; union: string | null }, alt = false, at = { x: 0, y: 0 }) => {
    const pair: [string, string] | undefined = 'person' in source && hit.person ? [source.person, hit.person] : undefined
    if (alt && pair) return openTieEditor({ a: pair[0], b: pair[1] })
    const rel = verdictFor(source, hit)
    // Two people: the card says what is between them and offers a family link or a relationship line. Only a drag that
    // corrects the parents of a child (the "make a child of … only" kinds) still does it at once.
    if (pair && (!rel || !('set' in rel))) {
      const guess: GuessedLink | null = rel && 'type' in rel ? (rel.type === 'spouse' ? 'spouse' : ['mother', 'father', 'parent'].includes(rel.type) ? 'parent' : 'child') : null
      return openLinkPanel({ a: pair[0], b: pair[1], x: at.x, y: at.y, anchor: () => anchorForEdit(pair[0]), guess })
    }
    if (!rel) return app.notify(t('These people are already linked'))
    if ('refuse' in rel) return app.notify(t(rel.refuse))
    const a = 'person' in source ? source.person : source.parents[0]
    if ('set' in rel) return setParentsAndTell(rel.set.childId, rel.set.parentIds, a)
    // A couple's dot dropped on a person: the person becomes their child.
    if (!('parents' in source)) return
    const target = hit.person!
    const say = (label: string) => `${nameOf(target)} — ${t(label)}: ${nameOf(source.parents[0])}, ${nameOf(source.parents[1])}`
    linkAndTell(rel, say(rel.label))
  }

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
  /** The handles on the ends of the selected link: drag one onto another person to move that end there. */
  const handlesFor = (edges: EdgePos[], union?: UnionPos): MoveHandle[] => {
    if (!app.canEdit) return []
    if (union) return union.ends.map((end, i) => ({
      key: `u${i}`, x: end.x, y: end.y, title: t('Drag this end onto another person to move the link'), exclude: union.ends.map((x) => x.id),
      anchorId: end.id === union.union.aId ? union.union.bId : union.union.aId,
      plan: () => ({ type: 'union', id: union.id, end: end.id === union.union.aId ? 'a' : 'b' }),
    }))
    if (edges.length !== 1) return []
    const [e] = edges
    const ids = e.links.map((l) => l.id)
    return [
      { key: 'child', x: e.childAt[0], y: e.childAt[1], title: t('Drag this end onto another person to move the link'), exclude: [e.childId], anchorId: e.parentIds[0], plan: () => ({ type: 'parent', id: ids[0], also: ids.slice(1), end: 'child' }) },
      {
        key: 'parent', x: e.parentAt[0], y: e.parentAt[1], title: t('Drag this end onto another person to move the link'), exclude: e.links.map((l) => l.parentId),
        anchorId: e.childId,
        plan: (target) => {
          if (e.links.length === 1) return { type: 'parent', id: ids[0], end: 'parent' }
          // Two parents: the new one takes the place of the one of the same sex.
          const sex = byId.get(target)?.sex
          const same = e.links.filter((l) => sex && sex !== 'U' && byId.get(l.parentId)?.sex === sex)
          if (same.length === 1) return { type: 'parent', id: same[0].id, end: 'parent' }
          return { refuse: sex && sex !== 'U' ? 'This person already has two parents' : 'Cannot tell which of the two parents to replace: the new parent\'s sex is not set' }
        },
      },
    ]
  }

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
      const plan = h.plan(target)
      if ('refuse' in plan) return app.notify(t(plan.refuse))
      const cancelAnchor = anchorForEdit(h.anchorId)
      try {
        await api(`relations/${plan.type}/${plan.id}/move`, { json: { end: plan.end, to: target, also: plan.also } })
      } catch (err) {
        cancelAnchor()
        return app.notify(`${t('Could not save')}: ${(err as Error).message}`)
      }
      await qc.invalidateQueries({ queryKey: qk.graph })
      qc.invalidateQueries({ queryKey: qk.history })
      const id = await lastChangeId()
      app.notify(`${t('Link moved')}: ${nameOf(target)}`, [{ label: t('Undo'), run: async () => { await api(`history/${id}/undo`, { json: {} }); await qc.invalidateQueries() } }])
    }
    trackDrag(e, move, up, () => setDraft(null))
  }
  const startFromPerson = (e: React.PointerEvent, id: string) => {
    const c = layout.cards.get(id)
    if (!c) return
    startLink(e, { person: id }, c.x, c.y + AVATAR_CY, (dir) => {
      const type = dir === 'side' ? 'spouse' : (dir === 'up') === app.rootsBelow ? 'child' : 'parent'
      if (type === 'parent' && (family.parents.get(id) ?? []).length >= 2) return app.notify(t('This person already has two parents'))
      app.quickAdd(type, id)
    })
  }

  return { draft, startLink, startFromPerson, startEndMove, handlesFor }
}
