// The parent links of a tree file that would make someone their own ancestor, with the people's names.
import { findLoops, type ParentLink } from '../ancestry-loops'
import { getDb, schema } from '../db'
import type { Imported } from '../gedcom'
import { personName } from '../types'

/** `idOf` is the card a record of the file becomes; `withArchive` counts the links already there (a merge). */
export function fileLoops(g: Imported, idOf: (xref: string) => string | undefined, withArchive: boolean) {
  const links: ParentLink[] = []
  for (const f of g.families) {
    const parents = [f.husb, f.wife].flatMap((x) => (x && idOf(x)) || [])
    for (const c of f.children) {
      const child = idOf(c.xref)
      if (child) for (const parent of parents) links.push({ parent, child })
    }
  }
  const existing = withArchive ? getDb().select().from(schema.parentChild).all().map((l) => ({ parent: l.parentId, child: l.childId })) : []
  const found = findLoops(links, existing)
  const names = new Map<string, string>()
  if (found.length) {
    for (const p of g.persons) names.set(idOf(p.xref) ?? p.xref, [p.givenName, p.patronymic, p.surname].filter(Boolean).join(' ') || p.xref)
    if (withArchive) for (const row of getDb().select().from(schema.persons).all()) names.set(row.id, personName(row as never))
  }
  const name = (id: string) => names.get(id) || '?'
  const left = new Set(found.map((l) => JSON.stringify([l.parent, l.child])))
  return {
    loops: found.map((l) => ({ parent: name(l.parent), child: name(l.child), through: l.through.map(name) })),
    skipped: (parent: string, child: string) => left.has(JSON.stringify([parent, child])),
  }
}
