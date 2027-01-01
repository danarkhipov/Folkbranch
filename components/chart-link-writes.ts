'use client'
// What a drag on the chart does once it is let go: what the drop would mean, and the change it makes, offered back with
// Undo. Split from chart-links.ts.
import { useQueryClient } from '@tanstack/react-query'
import type { Layout } from '@/lib/graph/layout'
import { apiMade, useApp } from '@/lib/client'
import { personName } from '@/lib/types'
import { dropOnCouple, relationFor as rules, type LinkVerdict } from '@/lib/graph/link-rules'
import { qk } from '@/lib/query-keys'
import { linksOf, type NewLink } from '@/lib/relation-rules'
import { openTieEditor } from './tie-controls'
import { openLinkPanel } from './relationship-hosts'
import type { GuessedLink } from './link-panel'
import { useLinkCheck } from './use-link-check'
import type { MoveHandle, Source } from './chart-link-handles'

export function useLinkWrites(layout: Layout, anchorForEdit: (id: string) => () => void) {
  const app = useApp()
  const { family, byId, t } = app
  const qc = useQueryClient()
  const check = useLinkCheck()
  const rowOf = (id: string) => layout.cards.get(id)?.y ?? 0
  const nameOf = (id: string) => personName(byId.get(id)!) || t('Hidden_neuter')

  const world = () => ({ parents: family.parents, birthParents: family.birthParents, spouses: family.spouses, sexOf: (id: string) => byId.get(id)?.sex, rowOf, rootsBelow: !!app.rootsBelow })
  /** What the target becomes for the source, judged by where it stands on the chart. */
  const relationFor = (source: Source, target: string) => rules(
    world(), source, target,
  )

  /** The dot of a couple under the pointer is a drop target for a person dragged from their card. */
  const coupleOf = (unionId: string): [string, string] | null => {
    const u = layout.unions.find((x) => x.union.id === unionId)
    return u ? [u.union.aId, u.union.bId] : null
  }
  const verdictFor = (source: Source, hit: { person: string | null; union: string | null }): LinkVerdict => {
    if (hit.union) {
      const couple = coupleOf(hit.union)
      return couple && 'person' in source ? dropOnCouple(world(), source.person, couple) : null
    }
    return hit.person ? relationFor(source, hit.person) : null
  }

  /** Makes the child's parents exactly these, as one change with one undo. */
  const setParentsAndTell = async (childId: string, parentIds: string[], anchorId: string) => {
    const has = app.graph.parentChild.filter((l) => l.childId === childId)
    const added = parentIds.filter((p) => !has.some((l) => l.parentId === p)).map((parentId) => ({ type: 'parent' as const, parentId, childId }))
    if (!(await check(added, { without: has.filter((l) => !parentIds.includes(l.parentId)).map((l) => l.id) }))) return
    const cancelAnchor = anchorForEdit(anchorId)
    let id: string | null
    try {
      id = (await apiMade('relations/set-parents', { json: { childId, parentIds } })).historyId
    } catch (e) {
      cancelAnchor()
      app.notify(`${t('Could not save')}: ${(e as Error).message}`)
      return
    }
    await qc.invalidateQueries({ queryKey: qk.graph })
    qc.invalidateQueries({ queryKey: qk.history })
    const text = parentIds.length === 2
      ? t('Now a child of {a} and {b}').replace('{a}', () => nameOf(parentIds[0])).replace('{b}', () => nameOf(parentIds[1]))
      : t('Now a child of {a} only').replace('{a}', () => nameOf(parentIds[0]))
    app.notify(`${nameOf(childId)}: ${text}`, id ? [{ label: t('Undo'), run: () => void app.undoEntry(id) }] : [])
  }

  /** Runs a link change and offers to take it back. */
  const linkAndTell = async (rel: { type: string; to: string; other: string; otherParentId?: string | null }, text: string) => {
    if (!(await check(linksOf(rel.type as Parameters<typeof linksOf>[0], rel.to, rel.other, rel.otherParentId)))) return
    const cancelAnchor = anchorForEdit(rel.to)
    let id: string | null
    try {
      id = (await apiMade('relations', { json: rel })).historyId
    } catch (e) {
      cancelAnchor()
      app.notify(`${t('Could not save')}: ${(e as Error).message}`)
      return
    }
    await qc.invalidateQueries({ queryKey: qk.graph })
    qc.invalidateQueries({ queryKey: qk.history })
    app.notify(text, id ? [{ label: t('Undo'), run: () => void app.undoEntry(id) }] : [])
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

  /** Moves one end of a link that is already there to `target`. */
  const moveEnd = async (h: MoveHandle, target: string) => {
    const plan = h.plan(target)
    if ('refuse' in plan) return app.notify(t(plan.refuse))
    // The links as they would be after the move, judged without the ones that leave.
    const moved = [plan.id, ...(plan.also ?? [])]
    const made = moved.flatMap((linkId): NewLink[] => {
      if (plan.type === 'parent') return app.graph.parentChild.filter((l) => l.id === linkId).map((l) => ({ type: 'parent', parentId: plan.end === 'parent' ? target : l.parentId, childId: plan.end === 'child' ? target : l.childId, kind: l.kind }))
      return app.graph.unions.filter((u) => u.id === linkId).map((u) => ({ type: 'union', aId: plan.end === 'a' ? target : u.aId, bId: plan.end === 'b' ? target : u.bId }))
    })
    if (!(await check(made, { without: moved }))) return
    const cancelAnchor = anchorForEdit(h.anchorId)
    let id: string | null
    try {
      id = (await apiMade(`relations/${plan.type}/${plan.id}/move`, { json: { end: plan.end, to: target, also: plan.also } })).historyId
    } catch (err) {
      cancelAnchor()
      return app.notify(`${t('Could not save')}: ${(err as Error).message}`)
    }
    await qc.invalidateQueries({ queryKey: qk.graph })
    qc.invalidateQueries({ queryKey: qk.history })
    app.notify(`${t('Link moved')}: ${nameOf(target)}`, id ? [{ label: t('Undo'), run: () => void app.undoEntry(id) }] : [])
  }

  return { nameOf, verdictFor, finishLink, moveEnd }
}
