// Finding a person by what was typed of the name: any order of the words, any case, the start of a word is enough, and a name
// typed in the other alphabet (Sokolov for its Cyrillic spelling) is found too.
import { normal, otherLayout, stem, toCyrillic } from './search/words'
import { personName, type Person } from './types'

type NameParts = Pick<Person, 'givenName' | 'surname' | 'patronymic' | 'maidenName' | 'otherNames'>
const words = (s: string) => normal(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** The words a person is known by. */
export const nameWords = (p: NameParts) =>
  words([personName(p), p.patronymic, p.maidenName, p.otherNames].filter(Boolean).join(' '))

/** How well `query` fits the person's name words: 0 for no, higher for words that begin with it. */
export function nameScore(hay: string[], query: string): number {
  const qs = words(query)
  if (!qs.length) return 1
  let score = 0
  for (const q of qs) {
    const forms = [...new Set([q, stem(q), toCyrillic(q), otherLayout(q)])]
    let best = 0
    for (const h of hay) {
      const hs = [h, toCyrillic(h), stem(h)]
      for (const f of forms) {
        for (const x of hs) {
          if (x === f) best = Math.max(best, 4)
          else if (x.startsWith(f)) best = Math.max(best, 3)
          else if (f.length >= 2 && x.includes(f)) best = Math.max(best, 1)
        }
      }
    }
    if (!best) return 0
    score += best
  }
  return score
}

/** The people whose names fit the query, the best fit first, then the ones it is the own name of, the rest in the order given. */
export function findByName<T extends NameParts>(people: T[], query: string): T[] {
  // Among equals, the one whose own name begins so stands before one found by a patronymic or a maiden name: "Iva" is Ivan first, then Ivanovna.
  const own = (p: T) => nameScore(words(`${p.givenName} ${p.surname}`), query)
  const scored = people.map((p, i) => ({ p, i, s: nameScore(nameWords(p), query) })).filter((x) => x.s > 0).map((x) => ({ ...x, own: own(x.p) }))
  return scored.sort((a, b) => b.s - a.s || b.own - a.own || a.i - b.i).map((x) => x.p)
}
