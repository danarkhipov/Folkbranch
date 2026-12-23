// What the person picker searches: every word typed must be somewhere in a person's names, years or labels, in any order.
// Letters are compared without case and without their marks, so «алена» finds «Алёна» and "lodz" finds "Lódz".
import { shownTags, yearLabel, type Person } from './types'

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export const personSearchText = (p: Person) =>
  [p.givenName, p.patronymic, p.surname, p.maidenName, p.otherNames, p.birthYear ?? yearLabel(p.birthDate), p.deathYear ?? yearLabel(p.deathDate), ...shownTags(p.tags)].filter(Boolean).join(' ')

export function matchPeople<T extends { search: string }>(items: T[], query: string): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean)
  if (!words.length) return items
  return items.filter((item) => {
    const text = plain(item.search)
    return words.every((w) => text.includes(w))
  })
}
