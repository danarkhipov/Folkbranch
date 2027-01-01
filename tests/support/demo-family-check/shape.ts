// Keys, the shape of the tables, and places.
import { ENGLISH_TOP, FACT_KINDS, make, placeLoops, span, type LangRule, type Problem, type Rule } from './model'

// ---- Keys and the shape of the tables ---------------------------------------------------------

export const keyUnique: Rule = (c) => {
  const out: Problem[] = []
  for (const keys of [c.data.people.map((p) => p.key), c.data.places.map((p) => p.key)]) {
    const seen = new Set<string>()
    for (const key of keys) {
      if (seen.has(key)) out.push(make('key-unique', 'error', [key], `key ${key} is used by more than one row`))
      seen.add(key)
    }
  }
  return out
}
export const unknownKeys: Rule = (c) => {
  const out: Problem[] = []
  const person = (keys: string[], key: string | undefined) => {
    if (key && !c.people.has(key)) out.push(make('unknown-keys', 'error', keys, `${keys[0]} refers to person ${key}, which does not exist`))
  }
  const place = (keys: string[], key: string) => {
    if (key && !c.places.has(key)) out.push(make('unknown-keys', 'error', keys, `${keys[0]} refers to place ${key}, which does not exist`))
  }
  if (!c.people.has(c.data.root)) out.push(make('unknown-keys', 'error', [c.data.root], `root ${c.data.root} is not a person`))
  for (const p of c.data.people) {
    person([p.key, p.father ?? ''], p.father)
    person([p.key, p.mother ?? ''], p.mother)
    place([p.key, p.birthPlace], p.birthPlace)
    place([p.key, p.deathPlace], p.deathPlace)
  }
  for (const u of c.data.unions) {
    person([u.a, u.b], u.a)
    person([u.a, u.b], u.b)
    place([u.a, u.b, u.place], u.place)
  }
  for (const f of c.data.facts) person([f.person], f.person)
  for (const photo of c.data.photos ?? []) {
    for (const key of photo.people) person([photo.id, key], key)
    place([photo.id, photo.place], photo.place)
  }
  return out
}
export const dates: Rule = (c) => {
  const out: Problem[] = []
  const check = (keys: string[], what: string, text: string) => {
    if (text !== '' && span(text) === null) out.push(make('date-format', 'error', keys, `${what} "${text}" is not YYYY, YYYY-MM or YYYY-MM-DD`))
  }
  for (const p of c.data.people) {
    check([p.key], 'birth date of ' + p.key, p.birth)
    check([p.key], 'death date of ' + p.key, p.death)
  }
  for (const u of c.data.unions) {
    check([u.a, u.b], 'marriage date', u.date)
    check([u.a, u.b], 'end date', u.endDate)
  }
  for (const f of c.data.facts) check([f.person], `${f.kind} date of ${f.person}`, f.date)
  for (const photo of c.data.photos ?? []) check([photo.id], `year of photo ${photo.id}`, photo.year)
  return out
}
export const factKind: Rule = (c) =>
  c.data.facts
    .filter((f) => !FACT_KINDS.includes(f.kind))
    .map((f) => make('fact-kind', 'error', [f.person], `fact kind "${f.kind}" of ${f.person} is not one of ${FACT_KINDS.join(', ')}`))
export const factPlace: Rule = (c) =>
  c.data.facts
    .filter((f) => f.place !== '' && !c.places.has(f.place))
    .map((f) => make('fact-place-exists', 'error', [f.person, f.place], `${f.kind} ${f.date} of ${f.person} is at place ${f.place}, which is not a place row`))
// ---- Places ------------------------------------------------------------------------------------

export const placeParent: Rule = (c) => {
  const out: Problem[] = []
  c.data.places.forEach((p, i) => {
    if (p.parent === '') return
    const at = c.placeAt.get(p.parent)
    if (at === undefined) out.push(make('place-parent', 'error', [p.key, p.parent], `place ${p.key} has parent ${p.parent}, which does not exist`))
    else if (at >= i) out.push(make('place-parent', 'error', [p.key, p.parent], `place ${p.key} is listed before its parent ${p.parent}`))
    if (placeLoops(c, p.key)) out.push(make('place-parent', 'error', [p.key], `place ${p.key} is inside itself`))
  })
  return out
}
/** Structure only: a city sits in a region or straight in a country, a region in a country, a country at the top. */
export const placeRegion: Rule = (c) => {
  const out: Problem[] = []
  for (const p of c.data.places) {
    if (p.parent === '') {
      if (p.kind !== 'country') out.push(make('place-region', 'error', [p.key], `${p.key} has no parent and is not a country`))
      continue
    }
    if (p.kind === 'country') {
      out.push(make('place-region', 'error', [p.key], `country ${p.key} has a parent ${p.parent}`))
      continue
    }
    const parent = c.places.get(p.parent)
    if (!parent) continue
    if (p.kind === 'region' && parent.kind !== 'country') out.push(make('place-region', 'error', [p.key, parent.key], `region ${p.key} sits in ${parent.key}, which is not a country`))
    if (p.kind === 'city' && parent.kind === 'city') out.push(make('place-region', 'error', [p.key, parent.key], `city ${p.key} sits in city ${parent.key}`))
    if (p.kind === 'city' && parent.kind === 'country') out.push(make('place-region', 'warn', [p.key, parent.key], `city ${p.key} sits straight in country ${parent.key}: no region between`))
  }
  return out
}
export const topCountryName: LangRule = (c, lang) => {
  if (lang === 'ru') return []
  return c.data.places
    .filter((p) => p.parent === '' && !ENGLISH_TOP.includes(p.names.en.name))
    .map((p) => make('place-region', 'error', [p.key], `top country ${p.key} reads "${p.names.en.name}" in English, not the United States or United Kingdom`, 'en'))
}
