// What the person picker searches: every word typed must be somewhere in a person's names, years or labels, in any order.
// Letters are compared without case and without their marks, so «алена» finds «Алёна» and "lodz" finds "Lódz"; a name typed
// in Latin letters or in another case ("Sokolova", «Соколовой») is found as the page mentions find it.
import { stem, toCyrillic } from './search/words'
import { foldText } from './util/fold'
import { shownTags, yearLabel, type Person } from './types'

const plain = (s: string) => foldText(s.replace(/[-‐‑]/g, ' '))

// Prepare the query once for every name, label and group in a picker.
function matchesWords(query: string) {
  const words = plain(query).split(/\s+/).filter(Boolean)
  const forms = words.map((w) => {
    const root = stem(w)
    // A short stem says too little: «Андрей» would find «Андреи».
    return [...new Set([w, toCyrillic(w), ...(root.length > 4 && w.length - root.length > 1 ? [root] : [])])]
  })
  return (value: string) => {
    const text = plain(value)
    return forms.every(word => word.some(form => text.includes(form)))
  }
}

export const personSearchText = (p: Person) =>
  [p.givenName, p.patronymic, p.surname, p.maidenName, p.otherNames, p.birthYear ?? yearLabel(p.birthDate), p.deathYear ?? yearLabel(p.deathDate), ...shownTags(p.tags)].filter(Boolean).join(' ')

export function matchPeople<T extends { search: string }>(items: T[], query: string): T[] {
  if (!query.trim()) return items
  const matches = matchesWords(query)
  return items.filter((item) => matches(item.search))
}

// The same search in the lists of choices (components/ui/picker-list.tsx): what is found, and what stands first.
export interface Findable {
  /** The words of the row as they are read on the screen. */
  text: string
  group?: string
  /** Other names, the English name, a description: found too, after everything found by its own words. */
  search?: string
}

/**
 * The options that have every word typed (case, accents and word order do not matter), the likeliest first: the name begins
 * so, the name has it, the group has it, only the unseen words have it. A group stays in one piece and stands where its best row
 * does. Nothing typed: the options as they were given.
 */
export function findOptions<T extends Findable>(options: T[], query: string): T[] {
  const start = foldText(query)
  if (!start) return options
  const matches = matchesWords(query)
  const rank = (o: T) => {
    if (foldText(o.text).startsWith(start)) return 0
    if (matches(o.text)) return 1
    const label = o.text + ' ' + (o.group ?? '')
    if (o.group && matches(label)) return 2
    return o.search && matches(label + ' ' + o.search) ? 3 : -1
  }
  const rows = options.map(option => ({ option, rank: rank(option) })).filter(x => x.rank >= 0).sort((a, b) => a.rank - b.rank)
  return [...Map.groupBy(rows, (x) => x.option.group).values()].flat().map((x) => x.option)
}
