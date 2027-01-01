// The handles on the ends of the selected link, and where each end may be moved to. Split from chart-links.ts.
import type { EdgePos, UnionPos } from '@/lib/graph/layout'
import type { LinkSource } from '@/lib/graph/link-rules'
import type { Person } from '@/lib/types'

export type Source = LinkSource
/** Moving one end of a link that is already there: which link and end it is, once the person to move it to is known. */
type MovePlan = { type: 'parent' | 'union'; id: string; also?: string[]; end: 'parent' | 'child' | 'a' | 'b' } | { refuse: string }
export interface MoveHandle { key: string; x: number; y: number; title: string; plan: (target: string) => MovePlan; exclude: string[]; anchorId: string }

/** The handles on the ends of the selected link: drag one onto another person to move that end there. */
export function handlesOf({ canEdit, byId, t, edges, union }: { canEdit: boolean; byId: ReadonlyMap<string, Person>; t: (key: string) => string; edges: EdgePos[]; union?: UnionPos }): MoveHandle[] {

  if (!canEdit) return []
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
