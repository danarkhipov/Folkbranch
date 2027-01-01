// Photos: who is shown is checked against the people's lives.
import { birthOf, make, personBy, span, type Problem, type Rule } from './model'

// ---- Photos ------------------------------------------------------------------------------------
// Who is shown is checked against the people's lives; a person who is not in the tables is reported by unknown-keys.

export const photoYear: Rule = (c) =>
  (c.data.photos ?? [])
    .filter((ph) => !/^\d{4}$/.test(ph.year))
    .map((ph) => make('photo-year', 'error', [ph.id], `photo ${ph.id} has the year "${ph.year}"; a 4-digit year is required`))
export const photoId: Rule = (c) => {
  const out: Problem[] = []
  const seen = new Set<string>()
  for (const ph of c.data.photos ?? []) {
    if (seen.has(ph.id)) out.push(make('photo-id', 'error', [ph.id], `photo id ${ph.id} is used by more than one photo`))
    seen.add(ph.id)
  }
  return out
}
export const photoPeople: Rule = (c) => {
  const out: Problem[] = []
  for (const ph of c.data.photos ?? []) {
    const seen = new Set<string>()
    for (const key of ph.people) {
      if (seen.has(key)) out.push(make('photo-people', 'error', [ph.id, key], `photo ${ph.id} shows ${key} more than once`))
      seen.add(key)
    }
    // A portrait is a photo too; a photo meant as a group needs at least two people. Reported as a warning.
    if (seen.size < 2) out.push(make('photo-people', 'warn', [ph.id, ...seen], `photo ${ph.id} shows ${seen.size} people; at least 2 expected`))
  }
  return out
}
/** A pictured person must be alive in the photo year: before the birth year is an error, the birth year itself a warning; likewise after and at the death year. */
export const photoAlive: Rule = (c) => {
  const out: Problem[] = []
  for (const ph of c.data.photos ?? []) {
    if (!/^\d{4}$/.test(ph.year)) continue
    const y = Number(ph.year)
    for (const key of new Set(ph.people)) {
      const p = personBy(c, key)
      if (!p) continue
      const b = birthOf(p)
      if (b) {
        const by = Math.floor(b.lo)
        if (y < by) out.push(make('photo-alive', b.approx ? 'warn' : 'error', [ph.id, key], `${key} is shown in photo ${ph.id} (${ph.year}) before being born (${p.birth})`))
        else if (y === by) out.push(make('photo-alive', 'warn', [ph.id, key], `${key} is shown in photo ${ph.id} (${ph.year}) in the birth year ${p.birth}: check the month`))
      }
      const d = p.death !== '' ? span(p.death) : null
      if (d) {
        const dy = Math.floor(d.lo)
        if (y > dy) out.push(make('photo-alive', d.approx ? 'warn' : 'error', [ph.id, key], `${key} is shown in photo ${ph.id} (${ph.year}) after dying (${p.death})`))
        else if (y === dy) out.push(make('photo-alive', 'warn', [ph.id, key], `${key} is shown in photo ${ph.id} (${ph.year}) in the death year ${p.death}: check the month`))
      }
    }
  }
  return out
}
