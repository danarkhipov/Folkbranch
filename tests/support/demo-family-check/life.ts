// Links between people and the dates of a life.
import { between, birthOf, endOf, fmt, isOwnAncestor, judge, limitText, make, personBy, span, type Problem, type Range, type Rule, type Severity, type Span } from './model'

// ---- Links between people ----------------------------------------------------------------------

export const parents: Rule = (c) => {
  const out: Problem[] = []
  for (const p of c.data.people) {
    const father = personBy(c, p.father)
    const mother = personBy(c, p.mother)
    if (father && father.sex !== 'M') out.push(make('parents', 'error', [p.key, father.key], `father ${father.key} of ${p.key} is not male`))
    if (mother && mother.sex !== 'F') out.push(make('parents', 'error', [p.key, mother.key], `mother ${mother.key} of ${p.key} is not female`))
    if (p.father && p.father === p.mother) out.push(make('parents', 'error', [p.key, p.father], `${p.key} has the same person as father and mother`))
    if (Boolean(p.father) !== Boolean(p.mother)) out.push(make('parents', 'warn', [p.key], `${p.key} has only one parent in the data`))
    if (isOwnAncestor(c, p.key)) out.push(make('parents', 'error', [p.key], `${p.key} is their own ancestor`))
  }
  return out
}
export const reachable: Rule = (c) => {
  const root = c.data.root
  if (!c.people.has(root)) return []
  const near = new Map<string, Set<string>>()
  const link = (a: string, b: string) => {
    if (!c.people.has(a) || !c.people.has(b)) return
    near.set(a, (near.get(a) ?? new Set<string>()).add(b))
    near.set(b, (near.get(b) ?? new Set<string>()).add(a))
  }
  for (const p of c.data.people) {
    if (p.father) link(p.key, p.father)
    if (p.mother) link(p.key, p.mother)
  }
  for (const u of c.data.unions) link(u.a, u.b)
  const seen = new Set<string>([root])
  const queue = [root]
  for (let i = 0; i < queue.length; i++) {
    for (const next of near.get(queue[i]) ?? []) {
      if (seen.has(next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  return c.data.people
    .filter((p) => !seen.has(p.key))
    .map((p) => make('reachable', 'error', [p.key, root], `${p.key} is not connected to the root ${root}`))
}
// ---- Dates of life -----------------------------------------------------------------------------

export const parentAge: Rule = (c) => {
  const out: Problem[] = []
  for (const child of c.data.people) {
    const b = birthOf(child)
    // An adopted child is exempt from the birth-age rule: the parents' ages at a birth say nothing about adoption.
    if (!b || child.parentKind === 'adopted') continue
    const checks: Array<[key: string | undefined, label: string, limit: Range]> = [
      [child.father, 'father', [16, 55]],
      [child.mother, 'mother', [16, 45]],
    ]
    for (const [key, label, limit] of checks) {
      const parent = personBy(c, key)
      const pb = parent ? birthOf(parent) : null
      if (!parent || !pb) continue
      const range = between(b, pb)
      const sev = judge(range, limit, b.approx || pb.approx)
      if (sev) out.push(make('parent-age', sev, [child.key, parent.key], `${label} ${parent.key} (born ${parent.birth}) would be ${fmt(range)} years old at the birth of ${child.key} (${child.birth}); limit ${limitText(limit)}`))
    }
  }
  return out
}
export const fatherDeath: Rule = (c) => {
  const out: Problem[] = []
  for (const child of c.data.people) {
    const father = personBy(c, child.father)
    const b = birthOf(child)
    const d = father && father.death !== '' ? span(father.death) : null
    // Exempt for an adopted child: a father's death says nothing about the birth of an adopted child.
    if (!father || !b || !d || child.parentKind === 'adopted') continue
    // The child's birth minus the father's death: more than 9 months after it is a breach.
    const gap = between(b, d)
    // Years are spans already: at year precision only an impossible gap at any month is an error (a death 2+ years before the birth year), the rest is a warning.
    const sev = judge(gap, [-Infinity, 0.75], b.approx || d.approx)
    if (sev) out.push(make('father-death', sev, [child.key, father.key], `${child.key} is born ${child.birth}, more than 9 months after father ${father.key} died ${father.death}`))
  }
  return out
}
/** A birth must not come after the mother's death: a later year is an error; the same year is a warning at year precision. */
function bornAfter(b: Span, d: Span): Severity | null {
  if (b.precise && d.precise) return judge(between(b, d), [-Infinity, 0], b.approx || d.approx)
  const by = Math.floor(b.lo)
  const dy = Math.floor(d.lo)
  if (by > dy) return b.approx || d.approx ? 'warn' : 'error'
  return by === dy ? 'warn' : null
}
export const motherDeath: Rule = (c) => {
  const out: Problem[] = []
  for (const child of c.data.people) {
    const mother = personBy(c, child.mother)
    const b = birthOf(child)
    const d = mother && mother.death !== '' ? span(mother.death) : null
    // Exempt for an adopted child: the mother's death says nothing about an adoption.
    if (!mother || !b || !d || child.parentKind !== 'birth') continue
    const sev = bornAfter(b, d)
    if (sev) out.push(make('mother-death', sev, [child.key, mother.key], `${child.key} is born ${child.birth}, after mother ${mother.key} died ${mother.death}`))
  }
  return out
}
export const deathAfterBirth: Rule = (c) => {
  const out: Problem[] = []
  for (const p of c.data.people) {
    const b = birthOf(p)
    const e = p.death !== '' ? span(p.death) : null
    if (!b || !e) continue
    const sev = judge(between(e, b), [0, Infinity], b.approx || e.approx)
    if (sev) out.push(make('death-after-birth', sev, [p.key], `${p.key} dies ${p.death}, not after the birth ${p.birth}`))
  }
  return out
}
export const maxAge: Rule = (c) => {
  const out: Problem[] = []
  for (const p of c.data.people) {
    const b = birthOf(p)
    const e = endOf(c, p)
    if (!b || !e) continue
    const range = between(e, b)
    const sev = judge(range, [-Infinity, 105], b.approx || e.approx)
    if (sev) out.push(make('max-age', sev, [p.key], `${p.key} would reach ${fmt(range)} years (limit 105)`))
  }
  return out
}
