// French kinship terms. The contract is lib/kinship-words.ts; tests/kinship-six.test.ts says what each must answer.
//
// Ancestors: père, grand-père, arrière-grand-père, arrière-arrière-grand-père…, and past five generations "aïeul à 6
// générations". Collaterals: oncle, grand-oncle, arrière-grand-oncle; neveu, petit-neveu, arrière-petit-neveu; cousin
// germain, cousin issu de germain, cousin au 3e degré. A parent's first cousin and a first cousin's child are "oncle" and
// "neveu à la mode de Bretagne" (Académie française); further removals are said as they are: "cousin germain du grand-père".
// "Beau-" and "belle-" mean in-law and step alike, so only step-parents and step-children say which: "beau-père (conjoint
// du parent)", "belle-fille (fille du conjoint)". A son's wife is "belle-fille", a daughter's husband "gendre". Step-brothers
// are "quasi-frères" (INSEE), so they are never taken for "demi-frères". Foster: "d'accueil", a child "accueilli".
import { bySex, type KinWords } from './kinship-words'
import type { Sex } from './types'

const either = (s: Sex, m: string, f: string, n?: string) => bySex(s, m, f, n ?? `${m} ou ${f}`)

/** "arrière-" n times before a word. */
const arriere = (n: number, word: string) => 'arrière-'.repeat(n) + word
/** n generations up: père, grand-père, arrière-grand-père… */
const anc = (n: number, s: Sex) => {
  if (n === 1) return either(s, 'père', 'mère', 'parent')
  if (n > 5) return either(s, `aïeul à ${n} générations`, `aïeule à ${n} générations`)
  return either(s, arriere(n - 2, 'grand-père'), arriere(n - 2, 'grand-mère'), n === 2 ? 'grand-parent' : undefined)
}
/** n generations down: fils, petit-fils, arrière-petit-fils… */
const desc = (n: number, s: Sex) => {
  if (n === 1) return either(s, 'fils', 'fille', 'enfant')
  if (n > 5) return either(s, `descendant à ${n} générations`, `descendante à ${n} générations`)
  return either(s, arriere(n - 2, 'petit-fils'), arriere(n - 2, 'petite-fille'), n === 2 ? 'petit-enfant' : undefined)
}
/** Same generation, sharing an ancestor c generations up (c ≥ 2). */
const cousin = (c: number, s: Sex) => either(s,
  c === 2 ? 'cousin germain' : c === 3 ? 'cousin issu de germain' : `cousin au ${c - 1}e degré`,
  c === 2 ? 'cousine germaine' : c === 3 ? 'cousine issue de germain' : `cousine au ${c - 1}e degré`)

const feminine = (word: string) => /(mère|fille|sœur|tante|nièce|cousine|aïeule|épouse|descendante|conjointe)$/.test(word.split(' ')[0])
const vowel = (word: string) => /^[aeiouhàâéèêîïôû]/i.test(word)
/** "du cousin", "de la cousine", "de l’oncle". */
const de = (word: string, f = feminine(word)) => (vowel(word) ? `de l’${word}` : f ? `de la ${word}` : `du ${word}`)
/** "d’un grand-parent", for an ancestor whose sex is not known. */
const ofAncestor = (n: number, s: Sex) => (s === 'U' ? `d’un ${n === 1 ? 'parent' : n === 2 ? 'grand-parent' : anc(n, 'M')}` : de(anc(n, s)))

/** Puts a word after the head noun: "cousin germain adoptif du père". */
const after = (label: string, word: (part: string) => string) => label.split(' ou ').map((part) => {
  const at = part.search(/ (du |de la |de l’|d’un |à )/)
  return at < 0 ? `${part} ${word(part)}` : `${part.slice(0, at)} ${word(part)}${part.slice(at)}`
}).join(' ou ')

const SPOUSE = (s: Sex) => bySex(s, 'époux', 'épouse', 'conjoint')
/** "beau-père (conjoint du parent)": what is in brackets explains the word, and stays last. */
const NOTE = / \(.*\)$/
const noted = (term: string): [string, string] => { const note = term.match(NOTE)?.[0] ?? ''; return [term.slice(0, term.length - note.length), note] }

export const FR: KinWords = {
  blood(up, down, s, half, _side, line = []) {
    if (down === 0) return anc(up, s)
    if (up === 0) return desc(down, s)
    if (up === down) {
      if (up === 1) return half ? either(s, 'demi-frère', 'demi-sœur') : either(s, 'frère', 'sœur')
      return cousin(up, s)
    }
    const gap = Math.abs(up - down)
    if (up > down) {
      // My uncle's line, then the cousins of my own ancestors.
      if (down === 1) return either(s, gap === 1 ? 'oncle' : arriere(gap - 2, 'grand-oncle'), gap === 1 ? 'tante' : arriere(gap - 2, 'grand-tante'))
      if (down === 2 && gap === 1) return either(s, 'oncle à la mode de Bretagne', 'tante à la mode de Bretagne')
      return `${cousin(down, s)} ${ofAncestor(gap, line[gap] ?? 'U')}`
    }
    if (up === 1) return either(s, gap === 1 ? 'neveu' : arriere(gap - 2, 'petit-neveu'), gap === 1 ? 'nièce' : arriere(gap - 2, 'petite-nièce'))
    if (up === 2 && gap === 1) return either(s, 'neveu à la mode de Bretagne', 'nièce à la mode de Bretagne')
    const through = line[2 * up] ?? 'U'
    return `${desc(gap, s)} ${through === 'U' ? `d’un ${cousin(up, 'M')}` : de(cousin(up, through))}`
  },
  adopted: (label) => after(label, (part) => (feminine(part) ? 'adoptive' : 'adoptif')),
  foster: (label, s) => {
    // Only a child is "accueilli"; everyone else belongs to the family that took the child in.
    if (label === 'fils' || label === 'fille' || label === 'enfant') return `${label} ${s === 'F' ? 'accueillie' : 'accueilli'}`
    return after(label, () => 'd’accueil')
  },
  stepKin: (label, s, up, down) => (up === 1 && down === 1 ? either(s, 'quasi-frère', 'quasi-sœur') : after(label, () => 'par alliance')),
  spouse: SPOUSE,
  stepParent: (s) => bySex(s, 'beau-père (conjoint du parent)', 'belle-mère (conjointe du parent)', 'beau-parent (conjoint du parent)'),
  stepChild: (s) => bySex(s, 'beau-fils (fils du conjoint)', 'belle-fille (fille du conjoint)', 'bel-enfant (enfant du conjoint)'),
  partnersChild: (s, partner) => `${desc(1, s)} ${de(SPOUSE(partner))}`,
  parentsPartner: (s, parent) => `${SPOUSE(s)} ${de(bySex(parent, 'père', 'mère', 'parent'))}`,
  inLawViaSpouse(key, _me, _spouse, s) {
    if (key === '1,0') return bySex(s, 'beau-père', 'belle-mère', 'beau-parent')
    if (key === '1,1') return either(s, 'beau-frère', 'belle-sœur')
    return null
  },
  inLawOfKin(key, s) {
    if (key === '0,1') return either(s, 'gendre', 'belle-fille')
    if (key === '1,1') return either(s, 'beau-frère', 'belle-sœur')
    return null
  },
  spouseKin: (term, spouse) => {
    const [words, note] = noted(term)
    return `${words} ${de(SPOUSE(spouse))}${note}`
  },
  kinSpouse: (term, s) => {
    const [words, note] = noted(term)
    return `${SPOUSE(s)} ${words.split(' ou ').map((part) => de(part)).join(' ou ')}${note}`
  },
  your(label) {
    const [words, note] = noted(label)
    const mine = (w: string) => `${feminine(w) && !vowel(w) ? 'ta' : 'ton'} ${w}`
    // "époux de la cousine germaine": the possessive goes on the relative nearest to the reader.
    const phrase = words.match(/^(.*?) (du |de la |de l’)(.+)$/)
    if (phrase) {
      const [, head, link, tail] = phrase
      const article = head.split(' ou ').map((t) => (vowel(t) ? `l’${t}` : `${feminine(t) ? 'la' : 'le'} ${t}`)).join(' ou ')
      const rest = tail.split(/ ou (?:du |de la |de l’)/).map((t) => `de ${mine(t)}`).join(' ou ')
      return `${article} ${link ? rest : ''}${note}`
    }
    // "cousin germain d’un grand-parent": nobody to put "ton" on.
    if (/ d’un /.test(words)) return label
    return words.split(' ou ').map(mine).join(' ou ') + note
  },
}
