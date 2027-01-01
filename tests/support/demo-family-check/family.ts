// Family links and facts.
import type { FactKind } from '../../../lib/demo-data/demo-family-types'
import { ancestorsOrSelf, apart, between, birthOf, datedFacts, endOf, fmt, fmtMonths, judge, limitText, make, personBy, span, type LangRule, type Problem, type Range, type Rule } from './model'

// ---- Family links ------------------------------------------------------------------------------

export const consanguinity: Rule = (c) => {
  const out: Problem[] = []
  const check = (x: string, y: string, keys: string[], what: string) => {
    if (x === y || !c.people.has(x) || !c.people.has(y)) return
    const ax = ancestorsOrSelf(c, x)
    const ay = ancestorsOrSelf(c, y)
    const shared = [...ax].filter((k) => ay.has(k))
    if (shared.length > 0) out.push(make('consanguinity', 'error', [...keys, ...shared], `${what}: ${x} and ${y} share ancestor${shared.length > 1 ? 's' : ''} ${shared.join(', ')}`))
  }
  for (const u of c.data.unions) check(u.a, u.b, [u.a, u.b], 'spouses')
  for (const child of c.data.people) {
    if (child.father && child.mother) check(child.father, child.mother, [child.key, child.father, child.mother], `parents of ${child.key}`)
  }
  return out
}
export const siblingSpacing: Rule = (c) => {
  const out: Problem[] = []
  // Adopted children are not full siblings by birth, so they are left out.
  const kids = c.data.people.filter((p) => p.mother && p.parentKind === 'birth')
  for (let i = 0; i < kids.length; i++) {
    for (let j = i + 1; j < kids.length; j++) {
      const a = kids[i]
      const b = kids[j]
      if (a.mother !== b.mother) continue
      const sa = birthOf(a)
      const sb = birthOf(b)
      if (!sa || !sb) continue
      // Twins share one full date and are allowed.
      if (a.birth === b.birth && /^\d{4}-\d{2}-\d{2}$/.test(a.birth)) continue
      const range = apart(sa, sb)
      const sev = judge(range, [0.75, Infinity], sa.approx || sb.approx)
      // At year precision the spacing is never impossible at any month (siblings a year apart can be 1 month apart), so it stays a warning there.
      if (sev) {
        out.push(make('sibling-spacing', sev, [a.key, b.key, a.mother ?? ''],`full siblings ${a.key} (born ${a.birth}) and ${b.key} (born ${b.birth}) are ${fmtMonths(range)} months apart; at least 9`))
      }
    }
  }
  return out
}
export const spouseGap: Rule = (c) => {
  const out: Problem[] = []
  for (const u of c.data.unions) {
    const a = personBy(c, u.a)
    const b = personBy(c, u.b)
    const sa = a ? birthOf(a) : null
    const sb = b ? birthOf(b) : null
    if (!a || !b || !sa || !sb) continue
    const range = apart(sa, sb)
    if (judge(range, [-Infinity, 25], sa.approx || sb.approx)) {
      out.push(make('spouse-gap', 'warn', [u.a, u.b], `${u.a} (born ${a.birth}) and ${u.b} (born ${b.birth}) are ${fmt(range)} years apart in age; more than 25`))
    }
  }
  return out
}
export const selfRelation: Rule = (c) => {
  const out: Problem[] = []
  for (const u of c.data.unions) {
    const a = personBy(c, u.a)
    const b = personBy(c, u.b)
    if (!a || !b) continue
    let rel = ''
    if (a.father === b.key || a.mother === b.key) rel = `${b.key} is the parent of ${a.key}`
    else if (b.father === a.key || b.mother === a.key) rel = `${b.key} is the child of ${a.key}`
    else if ((a.father && a.father === b.father) || (a.mother && a.mother === b.mother)) rel = `${a.key} and ${b.key} are siblings`
    if (rel) out.push(make('self-relation', 'error', [u.a, u.b], `married, but ${rel}`))
  }
  return out
}
export const adoptionAge: Rule = (c) => {
  const out: Problem[] = []
  for (const child of c.data.people) {
    const b = birthOf(child)
    if (!b || child.parentKind !== 'adopted') continue
    for (const key of [child.father, child.mother]) {
      const parent = personBy(c, key)
      const pb = parent ? birthOf(parent) : null
      if (!parent || !pb) continue
      const range = between(b, pb)
      const sev = judge(range, [16, Infinity], b.approx || pb.approx)
      if (sev) out.push(make('adoption-age', sev, [child.key, parent.key], `adopted ${child.key} (born ${child.birth}): adopter ${parent.key} (born ${parent.birth}) is only ${fmt(range)} years older; at least 16`))
    }
  }
  return out
}
export const lateChildbirth: Rule = (c) => {
  const out: Problem[] = []
  for (const child of c.data.people) {
    const b = birthOf(child)
    const mother = personBy(c, child.mother)
    const mb = mother ? birthOf(mother) : null
    // Exempt for an adopted child, as for the other birth-age rules.
    if (!b || !mother || !mb || child.parentKind !== 'birth') continue
    const range = between(b, mb)
    if (judge(range, [-Infinity, 42], b.approx || mb.approx)) {
      out.push(make('late-childbirth', 'warn', [child.key, mother.key], `${mother.key} is ${fmt(range)} years old at the birth of ${child.key} (${child.birth}); over 42`))
    }
  }
  return out
}
// ---- Facts -------------------------------------------------------------------------------------

export const factInLife: Rule = (c) => {
  const out: Problem[] = []
  for (const f of c.data.facts) {
    const p = personBy(c, f.person)
    const s = span(f.date)
    if (!p || !s) continue
    const b = birthOf(p)
    const e = endOf(c, p)
    if (b) {
      const sev = judge(between(s, b), [0, Infinity], s.approx || b.approx)
      if (sev) out.push(make('fact-in-life', sev, [p.key], `${f.kind} ${f.date} is before the birth of ${p.key} (${p.birth})`))
    }
    if (e) {
      const sev = judge(between(s, e), [-Infinity, 0], s.approx || e.approx)
      if (sev) out.push(make('fact-in-life', sev, [p.key], `${f.kind} ${f.date} is after the end of ${p.key}'s life (${p.death || 'living, ' + c.now})`))
    }
  }
  return out
}
export const factAge: Rule = (c) => {
  const limits: Partial<Record<FactKind, Range>> = { Образование: [5, 35], Профессия: [14, Infinity], 'Воинская служба': [17, 60] }
  const out: Problem[] = []
  for (const f of c.data.facts) {
    const p = personBy(c, f.person)
    const s = span(f.date)
    const b = p ? birthOf(p) : null
    const limit = limits[f.kind]
    if (!p || !s || !b || !limit) continue
    const range = between(s, b)
    const sev = judge(range, limit, s.approx || b.approx)
    if (sev) out.push(make('fact-age', sev, [p.key], `${f.kind} ${f.date} at age ${fmt(range)} for ${p.key}; limit ${limitText(limit)}`))
  }
  return out
}
export const militaryNote: LangRule = (c, lang) =>
  c.data.facts
    .filter((f) => f.kind === 'Воинская служба' && personBy(c, f.person)?.sex === 'F' && f.note[lang] === '')
    .map((f) => make('fact-age', 'error', [f.person], `military service of ${f.person}, a woman, needs a note in ${lang} saying why`, lang))
export const factOrder: Rule = (c) => {
  const out: Problem[] = []
  const profs = datedFacts(c, 'Профессия')
  const edus = datedFacts(c, 'Образование')
  for (const p of c.data.people) {
    const mine = profs.filter((x) => x.f.person === p.key)
    if (mine.length === 0) continue
    const first = Math.min(...mine.map((x) => x.s.lo))
    for (const e of edus) {
      if (e.f.person === p.key && e.s.lo > first) out.push(make('fact-order', 'warn', [p.key], `education ${e.f.date} of ${p.key} comes after the first profession`))
    }
  }
  return out
}
