// People and how they are related: a card, the family around it, counts and overlaps.
import { z } from 'zod'
import { collator } from '../../languages'
import { Family, RELATIVE_KINDS, type KinKind } from '../../kinship'
import { lifeYearsData, personName, unionEnd, type Person, type Union } from '../../types'
import { OpError } from '../core'
import { tiesForModel } from '../agent-view'
import { agentMarkerFilter } from '../marker-check'
import { listPages } from '../pages'
import { factKeys, getGraph } from '../people'
import { fold } from '../../util/fold'
import { findPeople } from '../search'
import { archiveLang } from '../settings'
import { brief, fullName, visiblePerson, lang } from './people-shown'
import { type ReadTool } from './types'
import { briefShape, fullPerson, id, pageMeta, relative, tie, text } from './shapes'

const PAIRS_SHOWN = 30

/**
 * How many pairs of these people lived at the same time, and the first of them in the list's order. The number is counted
 * from the sorted ends of the lives, never pair by pair: a town of five thousand has twelve million pairs.
 */
function overlaps(list: Person[]) {
  const now = new Date().getFullYear()
  // A life that ends before it starts (a mistyped year) overlaps nothing.
  const lives = list.flatMap((p) => {
    if (!p.birthYear) return []
    const end = p.deathYear ?? (p.living ? now : p.birthYear + 80)
    return end >= p.birthYear ? [{ id: p.id, from: p.birthYear, to: end }] : []
  })
  const ends = lives.map((l) => l.to).sort((a, b) => a - b)
  // Every pair that does not overlap has one life over before the other starts.
  let apart = 0
  for (const life of lives) {
    let low = 0, high = ends.length
    while (low < high) { const mid = (low + high) >> 1; if (ends[mid] < life.from) low = mid + 1; else high = mid }
    apart += low
  }
  const overlapping = (lives.length * (lives.length - 1)) / 2 - apart
  const pairs: { a: string; b: string; from: number; to: number }[] = []
  const shown = Math.min(overlapping, PAIRS_SHOWN)
  for (let i = 0; pairs.length < shown && i < lives.length; i++) for (let j = i + 1; j < lives.length && pairs.length < shown; j++) {
    const from = Math.max(lives[i].from, lives[j].from), to = Math.min(lives[i].to, lives[j].to)
    if (from <= to) pairs.push({ a: lives[i].id, b: lives[j].id, from, to })
  }
  return { overlapping, pairs }
}

export const RELATIVES: Record<string, ReadTool> = {
  get_person: {
    access: 'tree.read', description: 'Person details (sensitive markers and relationship lines withheld), their parents, children and spouses by name with link ids, their relationship lines with tie ids, and their pages.',
    input: z.object({ id: z.string() }),
    run: (a, x) => {
      const { g, p } = visiblePerson(a, x.id)
      const named = (personId: string) => {
        const other = g.persons.find((q) => q.id === personId)
        return { personId, ...(other && !other.hidden ? { name: fullName(other) } : {}) }
      }
      const keys = factKeys(p.facts)
      const allowed = agentMarkerFilter()
      return {
        person: { ...p, markers: p.markers?.filter((m) => allowed(m, p.living)), facts: p.facts.map((f, i) => ({ ...f, id: keys[i] })) },
        parents: g.parentChild.filter((l) => l.childId === x.id).map((l) => ({ ...l, linkId: l.id, ...named(l.parentId) })),
        children: g.parentChild.filter((l) => l.parentId === x.id).map((l) => ({ ...l, linkId: l.id, ...named(l.childId) })),
        unions: g.unions.filter((u) => u.aId === x.id || u.bId === x.id).map((u) => ({ ...u, endKind: unionEnd(u), linkId: u.id, ...named(u.aId === x.id ? u.bId : u.aId) })),
        pages: listPages(a, x.id),
        ties: (g.ties ?? []).filter((t) => t.aId === x.id || t.bId === x.id).filter(tiesForModel(g)).map((t) => ({ ...t, tieId: t.id, ...named(t.aId === x.id ? t.bId : t.aId) })),
      }
    },
  },
  get_people: {
    access: 'tree.read', description: 'Up to 60 people at once, trimmed: names, dates, places, certainty, facts (kind, date, place) and the ids of parents, children and spouses. Use it instead of many get_person calls; get_person has sources, versions and pages.',
    input: z.object({ ids: z.array(z.string()).min(1).max(60) }),
    slices: 10,
    run: (a, x) => {
      const g = getGraph(a)
      const byId = new Map(g.persons.map((q) => [q.id, q]))
      return x.ids.map((id: string) => {
        const q = byId.get(id)
        // A person you may not see answers exactly as one that is not there.
        if (!q || q.hidden) return { id, missing: true as const }

        return {
          id, name: fullName(q), maidenName: q.maidenName, sex: q.sex, years: lifeYearsData(q), living: q.living, birthDate: q.birthDate, birthPlace: q.birthPlace, deathDate: q.deathDate, deathPlace: q.deathPlace, certainty: q.certainty, tags: q.tags,
          facts: q.facts.map((f) => ({ kind: f.kind, date: f.date, place: f.place })),
          parentIds: g.parentChild.filter((l) => l.childId === id).map((l) => l.parentId), childIds: g.parentChild.filter((l) => l.parentId === id).map((l) => l.childId),
          spouseIds: g.unions.filter((u) => u.aId === id || u.bId === id).map((u) => (u.aId === id ? u.bId : u.aId)),
        }
      })
    },
  },
  get_relatives: {
    access: 'tree.read', description: 'Everyone related to a person, one row each with the kinship term. Long for a big family: for a count or a summary use count_relatives instead.',
    input: z.object({ id: z.string() }),
    run: (a, x) => {
      const { g } = visiblePerson(a, x.id)
      const byId = new Map(g.persons.map((p) => [p.id, p]))
      return [...new Family(g).relatives(x.id, lang())].filter(([id]) => !byId.get(id)!.hidden).map(([id, k]) => ({ ...brief(byId.get(id)!), relation: k.label, blood: k.kind === 'blood', kind: k.kind }))
    },
  },
  count_relatives: {
    access: 'tree.read', description: 'Relatives of one person as counts: total, by kind (blood, adopted, foster, step, spouse, marriage), blood by degree (steps up plus steps down: 1 parent or child, 2 sibling or grandparent, 3 uncle or aunt, 4 first cousin, 5 first cousin once removed), and the immediate family by name. Use it for "how many relatives"; pass kind or maxDegree to list names.',
    input: z.object({ id: z.string().optional(), name: z.string().optional(), kind: z.enum(RELATIVE_KINDS).optional(), maxDegree: z.number().int().min(1).max(30).optional(), limit: z.number().int().min(1).max(200).default(25) }),
    run: (a, x) => {
      if (!x.id) {
        // A name saves the search step; a name that fits several people is handed back for the person to choose.
        if (!x.name?.trim()) throw new OpError(400, 'pass id or name')
        const found = findPeople(a, x.name, 6).filter((q) => !q.hidden)
        if (!found.length) throw new OpError(404, `nobody is called ${x.name}`)
        if (found.length > 1) return { ambiguous: found.map(brief), note: 'The name fits more than one person: ask which one, with years and places. Do not choose.' }
        x = { ...x, id: found[0].id }
      }
      const { g, p } = visiblePerson(a, x.id)
      const byId = new Map(g.persons.map((q) => [q.id, q]))
      const fam = new Family(g)
      // Someone you may not see is not counted, and nothing says how many there are.
      const all = [...fam.relatives(x.id, lang())].filter(([id]) => !byId.get(id)!.hidden)
      const entry = ([id, k]: (typeof all)[number]) => {
        const q = byId.get(id)!
        return { id, name: fullName(q), years: lifeYearsData(q), relation: k.label, kind: k.kind, ...(k.degree ? { degree: k.degree } : {}) }
      }
      const byKind = Object.fromEntries(RELATIVE_KINDS.map((k) => [k, all.filter(([, r]) => r.kind === k).length])) as Record<KinKind, number>
      const bloodByDegree: Record<string, number> = {}
      for (const [, r] of all) if (r.kind === 'blood') bloodByDegree[r.degree!] = (bloodByDegree[r.degree!] ?? 0) + 1
      const base = { person: { id: p.id, name: fullName(p) }, total: all.length, byKind, bloodByDegree, definition: 'A relative is anyone connected by a birth parent, an adoption, a foster or step relation or a marriage, at any distance. The spouse of a blood relative counts as a relative by marriage, not as a blood relative. "Blood" means by birth only: it excludes adopted, foster, step, spouse and by marriage.' }
      if (x.kind || x.maxDegree) {
        const picked = all.filter(([, r]) => (!x.kind || r.kind === x.kind) && (!x.maxDegree || (r.degree !== undefined && r.degree <= x.maxDegree)))
          .sort((m, n) => (m[1].degree ?? 99) - (n[1].degree ?? 99) || collator(archiveLang()).compare(m[1].label, n[1].label))
        return { ...base, matching: picked.length, list: picked.slice(0, x.limit).map(entry), ...(picked.length > x.limit ? { more: picked.length - x.limit } : {}) }
      }
      // The immediate family by name; everyone else is a count until asked for.
      const near = new Set([...(fam.spouses.get(x.id) ?? []), ...(fam.spouses.get(x.id) ?? []).flatMap((q) => fam.children.get(q) ?? []), ...(fam.parents.get(x.id) ?? []), ...(fam.children.get(x.id) ?? []), ...(fam.parents.get(x.id) ?? []).flatMap((q) => fam.children.get(q) ?? [])])
      near.delete(x.id)
      return { ...base, immediateFamily: all.filter(([id]) => near.has(id)).map(entry) }
    },
  },
  get_statistics: {
    access: 'archive.survey', description: 'Numbers about the whole archive, grouped by decade of birth, birth place, generation (0 = people with no recorded parents) or sex: people, how many have died, the average age at death (only where both years are known), and marriages with how many ended in divorce. For "average age at death by generation" and the like.',
    input: z.strictObject({ by: z.enum(['decade', 'place', 'generation', 'sex']).default('decade'), limit: z.number().int().min(1).max(200).default(40) }),
    run: (a, x) => {
      const g = getGraph(a)
      const people = g.persons.filter((p) => !p.hidden)
      const seen = new Set(people.map((p) => p.id))
      const parents = new Map<string, string[]>()
      for (const l of g.parentChild) if (seen.has(l.parentId) && seen.has(l.childId)) parents.set(l.childId, [...(parents.get(l.childId) ?? []), l.parentId])
      const depth = new Map<string, number>()
      const gen = (id: string, guard = 0): number => { if (depth.has(id)) return depth.get(id)!; const ps = parents.get(id) ?? []; const d = guard > 60 || !ps.length ? 0 : 1 + Math.max(...ps.map((p) => gen(p, guard + 1))); depth.set(id, d); return d }
      const key = (p: Person) => (x.by === 'decade' ? (p.birthYear ? `${Math.floor(p.birthYear / 10) * 10}s` : '') : x.by === 'place' ? p.birthPlace.split(',')[0].trim() : x.by === 'sex' ? p.sex : String(gen(p.id))) || 'unknown'
      // One walk over the unions for everyone: a walk a person is ten million steps in a large family.
      const unionsOf = new Map<string, Union[]>()
      const unionById = new Map(g.unions.map((u) => [u.id, u]))
      for (const u of g.unions) if (seen.has(u.aId) && seen.has(u.bId)) for (const id of [u.aId, u.bId]) {
        const own = unionsOf.get(id)
        if (own) own.push(u); else unionsOf.set(id, [u])
      }
      const groups = [...Map.groupBy(people, key)].map(([group, list]) => {
        const aged = list.filter((p) => p.birthYear && p.deathYear && p.deathYear >= p.birthYear)
        const unions = new Set(list.flatMap((p) => (unionsOf.get(p.id) ?? []).map((u) => u.id)))
        const divorced = [...unions].filter((id) => unionEnd(unionById.get(id)!) === 'divorced').length
        return { group, people: list.length, died: list.filter((p) => !p.living).length, averageAgeAtDeath: aged.length ? Math.round((aged.reduce((n, p) => n + (p.deathYear! - p.birthYear!), 0) / aged.length) * 10) / 10 : null, ageKnownFor: aged.length, marriages: unions.size, divorced }
      }).sort((m, n) => (x.by === 'decade' || x.by === 'generation' ? m.group.localeCompare(n.group, undefined, { numeric: true }) : n.people - m.people))
      return { by: x.by, people: people.length, groups: groups.slice(0, x.limit) }
    },
  },
  find_overlaps: {
    access: 'archive.survey', description: 'Who lived in the same place at the same time: for a place (a part of its name) the people whose birth, death or a fact names it, and the pairs of them whose lifetimes overlap. Without a place, the places with the most such people.',
    input: z.strictObject({ place: z.string().optional(), limit: z.number().int().min(1).max(100).default(20) }),
    run: (a, x) => {
      const people = getGraph(a).persons.filter((p) => !p.hidden)
      const placesOf = (p: Person) => [...new Set([p.birthPlace, p.deathPlace, ...p.facts.map((f) => f.place)].map((s) => s.split(',')[0].trim()).filter(Boolean))]
      const byPlace = new Map<string, Person[]>()
      const wanted = x.place ? fold(x.place) : ''
      for (const p of people) for (const pl of placesOf(p)) {
        if (wanted && !fold(pl).includes(wanted)) continue
        const list = byPlace.get(pl)
        if (list) list.push(p); else byPlace.set(pl, [p])
      }
      return [...byPlace].filter(([, list]) => list.length > 1).map(([place, list]) => ({ place, list, ...overlaps(list) }))
        .filter((r) => r.overlapping > 0).sort((m, n) => n.overlapping - m.overlapping).slice(0, x.limit)
        .map(({ place, list, overlapping, pairs }) => ({ place, people: list.map((p) => ({ id: p.id, name: fullName(p), years: lifeYearsData(p) })), overlapping, pairs }))
    },
  },
  how_related: {
    access: 'tree.read', description: 'How `to` is related to `from`: a kinship term and the path between them.',
    input: z.object({ from: z.string(), to: z.string() }),
    run: (a, x) => {
      const { g } = visiblePerson(a, x.from)
      visiblePerson(a, x.to)
      const k = new Family(g).relation(x.from, x.to, lang())
      const name = (id: string) => { const p = g.persons.find((q) => q.id === id)!; return p.hidden ? 'hidden' : personName(p) }
      return k ? { relation: k.label, blood: k.blood, path: k.path.map((id) => ({ id, name: name(id) })) } : { relation: null }
    },
  },
}

export const answers: Record<string, z.ZodType> = {
  get_person: z.object({
    person: fullPerson,
    parents: z.array(relative.extend({ linkId: id, personId: id, kind: text, certainty: text })),
    children: z.array(relative.extend({ linkId: id, personId: id, kind: text, certainty: text })),
    unions: z.array(relative.extend({ linkId: id, personId: id, kind: text, startDate: text, endDate: text, /** How it stands: '' together, 'separated', 'divorced' or 'widowed'. */ endKind: text, place: text })),
    pages: z.array(pageMeta),
    /** Relationship lines (close, cut off, in conflict) with tieId for update_tie and remove_tie. */
    ties: z.array(tie.extend({ tieId: id, personId: id, name: text.optional() })),
  }),
  get_people: z.array(z.object({
    id, missing: z.literal(true).optional(), name: text.optional(), maidenName: text.optional(), sex: text.optional(), years: text.optional(), living: z.boolean().optional(),
    birthDate: text.optional(), birthPlace: text.optional(), deathDate: text.optional(), deathPlace: text.optional(), certainty: text.optional(), tags: z.array(text).optional(),
    facts: z.array(z.object({ kind: text, date: text, place: text })).optional(), parentIds: z.array(id).optional(), childIds: z.array(id).optional(), spouseIds: z.array(id).optional(),
  })),
  get_relatives: z.array(briefShape.extend({ relation: text, blood: z.boolean(), kind: text })),
  count_relatives: z.union([z.object({ ambiguous: z.array(briefShape), note: text }), z.object({
    person: z.object({ id, name: text }), total: z.number(), byKind: z.record(z.string(), z.number()), bloodByDegree: z.record(z.string(), z.number()), definition: text,
    immediateFamily: z.array(briefShape.extend({ relation: text, kind: text, degree: z.number().optional() })).optional(),
    matching: z.number().optional(), more: z.number().optional(), list: z.array(briefShape.extend({ relation: text, kind: text, degree: z.number().optional() })).optional(),
  })]),
  get_statistics: z.object({ by: text, people: z.number(), groups: z.array(z.object({ group: text, people: z.number(), died: z.number(), averageAgeAtDeath: z.number().nullable(), ageKnownFor: z.number(), marriages: z.number(), divorced: z.number() })) }),
  find_overlaps: z.array(z.object({ place: text, people: z.array(z.object({ id, name: text, years: text })), overlapping: z.number(), pairs: z.array(z.object({ a: id, b: id, from: z.number(), to: z.number() })) })),
  how_related: z.object({ relation: text.nullable(), blood: z.boolean().optional(), path: z.array(z.object({ id, name: text })).optional() }),
}
