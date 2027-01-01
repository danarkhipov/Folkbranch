// German kinship terms. The contract is lib/kinship-words.ts; tests/kinship-six.test.ts says what each must answer.
//
// The usage of German family research (DAGV's table, ahnenkette.at): Vater, Großvater, Urgroßvater, Ururgroßvater,
// Urururgroßvater, then "4-fach-Urgroßvater"; Enkel and Urenkel the same way. Collaterals: Onkel, Großonkel, Urgroßonkel;
// Neffe, Großneffe, Urgroßneffe; Cousin, Cousin 2. Grades. A cousin a generation away carries the cousin's degree: Onkel
// 2. Grades is a parent's cousin, Neffe 2. Grades a cousin's child. Half = Halb- (one shared parent), step = Stief-,
// adopted = Adoptiv-, foster = Pflege-. In-laws: Schwiegervater, Schwager, Schwiegersohn.
// German declines: "Ehefrau des Onkels", "dein Onkel", "der Cousin deiner Ehefrau".
import { bySex, type KinWords } from './kinship-words'
import type { Sex } from './types'

/** The word, or both words with "oder" for a person whose sex is not known (or one neutral word when there is one). */
const either = (s: Sex, m: string, f: string, n?: string) => bySex(s, m, f, n ?? `${m} oder ${f}`)

/** "Groß" + "Onkel" → "Großonkel"; a term with a number keeps its capital after a hyphen. */
const compound = (prefix: string, word: string) => (!prefix ? word : /^\d/.test(word) ? `${prefix}-${word}` : prefix + word[0].toLowerCase() + word.slice(1))
/** n times "Ur": Urgroßvater, Ururgroßvater, Urururgroßvater, then 4-fach-Urgroßvater. */
const ur = (n: number, word: string) => {
  if (n < 1) return word
  if (n > 3) return `${n}-fach-${compound('Ur', word)}`
  return compound('Ur' + 'ur'.repeat(n - 1), word)
}

/** n generations up: Vater, Großvater, Urgroßvater… */
const anc = (n: number, s: Sex) => {
  if (n === 1) return either(s, 'Vater', 'Mutter', 'Elternteil')
  return either(s, ur(n - 2, 'Großvater'), ur(n - 2, 'Großmutter'))
}
/** n generations down: Sohn, Enkel, Urenkel… */
const desc = (n: number, s: Sex) => {
  if (n === 1) return either(s, 'Sohn', 'Tochter', 'Kind')
  return either(s, ur(n - 2, 'Enkel'), ur(n - 2, 'Enkelin'))
}

/** Whether a kin noun is a woman's. Not by "-in" alone: "Cousin" ends so too. */
const feminine = (noun: string) => /(mutter|tochter|schwester|tante|nichte|cousine|enkelin|schwägerin|frau)$/i.test(noun)
/** "des Onkels", "der Tante", "des Cousins 2. Grades": the article by the word's gender, the noun in the genitive. */
const ofOne = (term: string) => {
  const [noun, ...rest] = term.split(' ')
  if (feminine(noun)) return `der ${term}`
  const genitive = /neffe$/i.test(noun) ? `${noun}n` : /(sohn|kind|mann)$/i.test(noun) ? `${noun}es` : `${noun}s`
  return `des ${[genitive, ...rest].join(' ')}`
}
const prefixed = (prefix: string, label: string) => label.split(' oder ').map((t) => compound(prefix, t)).join(' oder ')

const SPOUSE = (s: Sex) => bySex(s, 'Ehemann', 'Ehefrau', 'Ehepartner')
const OF_SPOUSE = (s: Sex) => bySex(s, 'des Ehemanns', 'der Ehefrau', 'des Ehepartners')

export const DE: KinWords = {
  blood(up, down, s, half) {
    if (down === 0) return anc(up, s)
    if (up === 0) return desc(down, s)
    if (up === down) {
      if (up === 1) return prefixed(half ? 'Halb' : '', either(s, 'Bruder', 'Schwester'))
      const degree = up === 2 ? '' : ` ${up - 1}. Grades`
      return either(s, `Cousin${degree}`, `Cousine${degree}`)
    }
    const gap = Math.abs(up - down)
    const [m, f] = up > down ? ['Onkel', 'Tante'] : ['Neffe', 'Nichte']
    const degree = Math.min(up, down) === 1 ? '' : ` ${Math.min(up, down)}. Grades`
    const make = (word: string) => (gap === 1 ? word : ur(gap - 2, compound('Groß', word))) + degree
    return either(s, make(m), make(f))
  },
  adopted: (label) => prefixed('Adoptiv', label),
  foster: (label) => prefixed('Pflege', label),
  stepKin: (label) => prefixed('Stief', label),
  spouse: SPOUSE,
  stepParent: (s) => either(s, 'Stiefvater', 'Stiefmutter', 'Stiefelternteil'),
  stepChild: (s) => either(s, 'Stiefsohn', 'Stieftochter', 'Stiefkind'),
  partnersChild: (s, partner) => `${desc(1, s)} ${OF_SPOUSE(partner)}`,
  parentsPartner: (s, parent) => `${SPOUSE(s)} ${bySex(parent, 'des Vaters', 'der Mutter', 'des Elternteils')}`,
  inLawViaSpouse(key, _me, _spouse, s) {
    if (key === '1,0') return either(s, 'Schwiegervater', 'Schwiegermutter', 'Schwiegerelternteil')
    if (key === '1,1') return either(s, 'Schwager', 'Schwägerin')
    return null
  },
  inLawOfKin(key, s) {
    if (key === '0,1') return either(s, 'Schwiegersohn', 'Schwiegertochter', 'Schwiegerkind')
    if (key === '1,1') return either(s, 'Schwager', 'Schwägerin')
    return null
  },
  spouseKin: (term, spouse) => `${term} ${OF_SPOUSE(spouse)}`,
  kinSpouse: (term, s) => `${SPOUSE(s)} ${term.split(' oder ').map(ofOne).join(' oder ')}`,
  your(label, s) {
    // "Cousin der Ehefrau": the possessive goes on the relative nearest to the reader, "der Cousin deiner Ehefrau".
    const phrase = label.match(/^(.+?) ((?:des|der) .+)$/)
    if (phrase) {
      const [, head, tail] = phrase
      const article = head.split(' oder ').map((t) => `${feminine(t.split(' ')[0]) ? 'die' : /kind$/i.test(t) ? 'das' : 'der'} ${t}`).join(' oder ')
      return `${article} ${tail.replace(/\bdes /g, 'deines ').replace(/\bder /g, 'deiner ')}`
    }
    // "Bruder oder Schwester" takes a possessive each; a single neutral word keeps the masculine or neuter one.
    return label.split(' oder ').map((t) => `${feminine(t.split(' ')[0]) || (s === 'F' && !/(teil|kind|partner)$/i.test(t)) ? 'deine' : 'dein'} ${t}`).join(' oder ')
  },
}
