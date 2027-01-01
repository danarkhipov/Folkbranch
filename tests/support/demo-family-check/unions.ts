// Marriages and partnerships.
import type { UnionRow } from '../../../lib/demo-data/demo-family-types'
import { between, birthOf, fmt, judge, make, personBy, span, type Problem, type Rule } from './model'

// ---- Unions ------------------------------------------------------------------------------------

export const unionAge: Rule = (c) => {
  const out: Problem[] = []
  for (const u of c.data.unions) {
    const s = span(u.date)
    if (!s) continue
    for (const key of [u.a, u.b]) {
      const p = personBy(c, key)
      const pb = p ? birthOf(p) : null
      if (!p || !pb) continue
      const range = between(s, pb)
      const sev = judge(range, [16, Infinity], s.approx || pb.approx)
      if (sev) out.push(make('union-age', sev, [u.a, u.b], `${u.a} and ${u.b} marry ${u.date}: ${p.key} would be ${fmt(range)} years old (min 16)`))
    }
  }
  return out
}
export const unionBeforeDeath: Rule = (c) => {
  const out: Problem[] = []
  for (const u of c.data.unions) {
    const s = span(u.date)
    if (!s) continue
    for (const key of [u.a, u.b]) {
      const p = personBy(c, key)
      const d = p && p.death !== '' ? span(p.death) : null
      if (!p || !d) continue
      const sev = judge(between(s, d), [-Infinity, 0], s.approx || d.approx)
      if (sev) out.push(make('union-before-death', sev, [u.a, u.b], `the union of ${u.a} and ${u.b} (${u.date}) comes after ${p.key} died ${p.death}`))
    }
  }
  return out
}
/** A marriage must not end before it starts. */
export const unionEndOrder: Rule = (c) => {
  const out: Problem[] = []
  for (const u of c.data.unions) {
    const s = span(u.date)
    const e = span(u.endDate)
    if (!s || !e) continue
    const sev = judge(between(e, s), [0, Infinity], s.approx || e.approx)
    if (sev) out.push(make('union-end-order', sev, [u.a, u.b], `the marriage of ${u.a} and ${u.b} ends ${u.endDate}, before it starts ${u.date}`))
  }
  return out
}
/** No marriage may outlast a spouse: an end (divorce or death) after either spouse's death is an error. */
export const unionEndDeath: Rule = (c) => {
  const out: Problem[] = []
  for (const u of c.data.unions) {
    const e = span(u.endDate)
    if (!e) continue
    for (const key of [u.a, u.b]) {
      const p = personBy(c, key)
      const d = p && p.death !== '' ? span(p.death) : null
      if (!p || !d) continue
      const gap = between(e, d)
      const sev = judge(gap, [-Infinity, 0], e.approx || d.approx)
      if (!sev) continue
      // A marriage ended by a death ends in the year of that death: at year precision, a breach of at most one year is that death, not a fault.
      // Anything longer (an approximate end 2+ years after the death included) is still reported, as a warning if approximate.
      const inDeathYear = gap[1] <= 1 && !(e.precise && d.precise)
      if (u.endKind === 'death' && inDeathYear) continue
      out.push(make('union-end-death', sev, [u.a, u.b], `the marriage of ${u.a} and ${u.b} ends ${u.endDate} (${u.endKind || 'no kind'}), after ${p.key} died ${p.death}`))
    }
  }
  return out
}
export const overlapping: Rule = (c) => {
  const out: Problem[] = []
  for (const p of c.data.people) {
    const marriages = c.data.unions.flatMap((u) => {
      const s = u.kind === 'marriage' && (u.a === p.key || u.b === p.key) ? span(u.date) : null
      const end = u.endDate ? span(u.endDate) : null
      return s && !(u.endDate && !end) ? [{ u, s, end }] : []
    })
    for (let i = 0; i < marriages.length; i++) {
      for (let j = i + 1; j < marriages.length; j++) {
        const x = marriages[i]
        const y = marriages[j]
        const spouse = (u: UnionRow) => (u.a === p.key ? u.b : u.a)
        const keys = [p.key, spouse(x.u), spouse(y.u)]
        if (!x.u.endDate && !y.u.endDate) {
          out.push(make('overlapping-marriages', 'error', keys, `${p.key} has two marriages without an end date (${x.u.date}, ${y.u.date})`))
          continue
        }
        // An open end is infinitely late. Certain overlap: whatever the months, both marriages are on at one moment (an error unless approximate).
        // Possible overlap only: a warning, since a year-only end may still fall before the other start.
        const endX = x.end ?? { lo: Infinity, hi: Infinity, precise: true, approx: false }
        const endY = y.end ?? { lo: Infinity, hi: Infinity, precise: true, approx: false }
        const certain = Math.max(x.s.hi, y.s.hi) < Math.min(endX.lo, endY.lo)
        const possible = Math.max(x.s.lo, y.s.lo) < Math.min(endX.hi, endY.hi)
        const approx = x.s.approx || y.s.approx || endX.approx || endY.approx
        if (certain && !approx) out.push(make('overlapping-marriages', 'error', keys, `${p.key}: the marriages of ${x.u.date} and ${y.u.date} overlap`))
        else if (possible) out.push(make('overlapping-marriages', 'warn', keys, `${p.key}: the marriages of ${x.u.date} and ${y.u.date} may overlap`))
      }
    }
  }
  return out
}
export const childAfterMarriage: Rule = (c) => {
  const out: Problem[] = []
  for (const u of c.data.unions) {
    const s = span(u.date)
    if (!s) continue
    for (const child of c.data.people) {
      const sameParents = (child.father === u.a && child.mother === u.b) || (child.father === u.b && child.mother === u.a)
      const cb = birthOf(child)
      // Exempt for an adopted child: the adoption, not the birth, is what counts against the marriage.
      if (sameParents && cb && cb.hi <= s.lo && child.parentKind === 'birth') out.push(make('child-after-marriage', 'warn', [child.key, u.a, u.b], `${child.key} (born ${child.birth}) is born before the marriage of ${u.a} and ${u.b} (${u.date}): exception to note`))
    }
  }
  return out
}
export const unionUndated: Rule = (c) =>
  c.data.unions
    .filter((u) => u.kind === 'marriage' && u.date === '')
    .map((u) => make('union-undated', 'warn', [u.a, u.b], `the marriage of ${u.a} and ${u.b} has no date`))
