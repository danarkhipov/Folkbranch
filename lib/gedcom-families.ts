// The FAM records a tree is written as. A family record says how a child belongs to the family, not to each parent, so
// birth, adoptive, foster and step parents each get a family of their own.
import type { Graph, ParentKind } from './types'

export interface GedFamily { a?: string; b?: string; children: { id: string; kind: ParentKind }[]; start: string; end?: string; endKind?: string; place?: string; placeId?: string | null; kind?: string }

const KINDS: ParentKind[] = ['birth', 'adopted', 'foster', 'step']
const famKey = (a: string, b?: string) => (b ? [a, b].sort().join('|') : a)

/** Parents of one kind in couples: those who already make a family together first, the others two by two. */
function couples(parents: string[], together: (a: string, b: string) => boolean): [string, string?][] {
  const left = [...parents], out: [string, string?][] = [], single: string[] = []
  while (left.length) {
    const a = left.shift()!
    const i = left.findIndex((b) => together(a, b))
    if (i < 0) single.push(a)
    else out.push([a, left.splice(i, 1)[0]])
  }
  for (let i = 0; i < single.length; i += 2) out.push([single[i], single[i + 1]])
  return out
}

/** Every family, and for each person the lines that tie their record to theirs (`n` is the family's number in the file). */
export function gedFamilies(graph: Pick<Graph, 'unions' | 'parentChild'>, pedigree: (kind: ParentKind) => string[]) {
  const fams = new Map<string, GedFamily>()
  for (const u of graph.unions) fams.set(famKey(u.aId, u.bId), { a: u.aId, b: u.bId, children: [], start: u.startDate, end: u.endDate, endKind: u.endKind, place: u.place, placeId: u.placeId, kind: u.kind })
  const byChild = new Map<string, Graph['parentChild']>()
  for (const l of graph.parentChild) {
    const links = byChild.get(l.childId)
    if (links) links.push(l)
    else byChild.set(l.childId, [l])
  }
  for (const [child, links] of byChild) {
    for (const kind of KINDS) {
      const parents = [...new Set(links.filter((l) => (l.kind ?? 'birth') === kind).map((l) => l.parentId))]
      for (const [a, b] of couples(parents, (x, y) => fams.has(famKey(x, y)))) {
        const key = famKey(a, b)
        let fam = fams.get(key)
        if (!fam) fams.set(key, fam = { a, b, children: [], start: '' })
        fam.children.push({ id: child, kind })
      }
    }
  }
  const families = [...fams.values()]
  // Found once here, not by going through every family for every person.
  const linesOf = new Map<string, string[]>()
  const add = (id: string, ...lines: string[]) => { const own = linesOf.get(id); if (own) own.push(...lines); else linesOf.set(id, lines) }
  families.forEach((f, i) => {
    for (const parent of [f.a, f.b]) if (parent) add(parent, `1 FAMS @F${i + 1}@`)
    for (const c of f.children) add(c.id, `1 FAMC @F${i + 1}@`, ...pedigree(c.kind))
  })
  return { families, linesOf }
}
