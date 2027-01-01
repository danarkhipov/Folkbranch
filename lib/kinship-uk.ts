// Ukrainian kinship terms. The contract is lib/kinship-words.ts; tests/kinship-six.test.ts says what each must answer.
//
// Ancestors: "батько", "дід", "прадід", "прапрадід", "прапрапрадід", then "4×прадід"; descendants: "син", "онук",
// "правнук". The sibling of a grandparent is "двоюрідний дід", and a cousin's line carries the degree: "двоюрідний",
// "троюрідний", "чотириюрідний брат"; "двоюрідний дядько" is a parent's cousin, "двоюрідний племінник" a cousin's child,
// "онучатий племінник" a sibling's grandchild. Half-siblings are "єдинокровні" (one father) or "єдиноутробні" (one
// mother), "неповнорідні" when the parent's sex is not known; "зведені" are step-siblings, never half ones. Adoption is
// "усиновлення"; "прийомний" is a foster relative. In-laws by the spouse's sex: "свекор", "свекруха", "дівер", "зовиця"
// (a husband's); "тесть", "теща", "шурин", "своячка" (a wife's).
// Ukrainian declines: "дружина двоюрідного брата", "брат твоєї дружини".
import { bySex, type KinWords, type Side } from './kinship-words'
import type { Sex } from './types'

const either = (s: Sex, m: string, f: string, n?: string) => bySex(s, m, f, n ?? `${m} або ${f}`)

/** "пра" n times: "дід", "прадід", "прапрадід", "прапрапрадід", then "4×прадід". */
const pra = (n: number, word: string) => (n > 3 ? `${n}×пра${word}` : 'пра'.repeat(Math.max(0, n)) + word)
/** n generations up. */
const anc = (n: number, s: Sex) => (n === 1 ? either(s, 'батько', 'мати') : either(s, pra(n - 2, 'дід'), pra(n - 2, 'бабуся')))
/** n generations down. */
const desc = (n: number, s: Sex) => {
  if (n === 1) return either(s, 'син', 'дочка', 'дитина')
  // A grandchild is "онук", a great-grandchild "правнук": "пра" goes on "внук".
  return n === 2 ? either(s, 'онук', 'онука') : either(s, pra(n - 2, 'внук'), pra(n - 2, 'внучка'))
}
const STEMS = ['', '', 'двоюрідн', 'троюрідн', 'чотириюрідн', 'п’ятиюрідн', 'шестиюрідн', 'семиюрідн', 'восьмиюрідн']
/** The degree of a cousin's line before a word: "двоюрідний", "двоюрідна"; nothing for one's own line. */
const degree = (n: number, f: boolean, word: string) => (n < 2 ? word : `${STEMS[n] ?? `${n}-юрідн`}${f ? 'а' : 'ий'} ${word}`)
/** A word with its degree for a man, a woman, or both when the sex is not known. */
const ranked = (n: number, s: Sex, m: string, f: string) => either(s, degree(n, false, m), degree(n, true, f))

/** Nominative to genitive, by how the word ends ("прабабуся" is "бабуся"). Kin words are a closed list. */
const NOUNS: [string, string, 'f' | 'm'][] = [
  ['батько', 'батька', 'm'], ['мати', 'матері', 'f'], ['дід', 'діда', 'm'], ['бабуся', 'бабусі', 'f'],
  ['син', 'сина', 'm'], ['дочка', 'дочки', 'f'], ['дитина', 'дитини', 'f'], ['онук', 'онука', 'm'], ['онука', 'онуки', 'f'],
  ['внук', 'внука', 'm'], ['внучка', 'внучки', 'f'],
  ['брат', 'брата', 'm'], ['сестра', 'сестри', 'f'], ['дядько', 'дядька', 'm'], ['тітка', 'тітки', 'f'],
  ['племінник', 'племінника', 'm'], ['племінниця', 'племінниці', 'f'],
  ['вітчим', 'вітчима', 'm'], ['мачуха', 'мачухи', 'f'], ['пасинок', 'пасинка', 'm'], ['падчерка', 'падчерки', 'f'],
  ['усиновлювач', 'усиновлювача', 'm'], ['усиновлювачка', 'усиновлювачки', 'f'],
  ['чоловік', 'чоловіка', 'm'], ['дружина', 'дружини', 'f'], ['партнер', 'партнера', 'm'],
  ['свекор', 'свекра', 'm'], ['свекруха', 'свекрухи', 'f'], ['тесть', 'тестя', 'm'], ['теща', 'тещі', 'f'],
  ['дівер', 'дівера', 'm'], ['зовиця', 'зовиці', 'f'], ['шурин', 'шурина', 'm'], ['своячка', 'своячки', 'f'],
  ['зять', 'зятя', 'm'], ['невістка', 'невістки', 'f'],
]
/** A great-grandchild's word starts with "пра", and "4×" may stand before it; a longer word is not this one with a prefix. */
const prefixOnly = (head: string) => head === '' || /^(\d+×)?(пра)+$/.test(head)
const noun = (word: string) => NOUNS.find(([nom]) => word.endsWith(nom) && prefixOnly(word.slice(0, -nom.length)))
/** The adjectives kin words take; a man's ends in "ий", a woman's in "а". */
const ADJECTIVE = /(юрідн|рідн|кровн|утробн|прийомн|усиновлен|удочерен|зведен|внучат|онучат)(ий|а)$/
const inGenitive = (word: string): string | null => {
  const parts = word.split('-')
  if (parts.length === 2) {
    const [a, b] = parts.map(inGenitive)
    return a && b ? `${a}-${b}` : null
  }
  if (ADJECTIVE.test(word)) return word.endsWith('ий') ? `${word.slice(0, -2)}ого` : `${word.slice(0, -1)}ої`
  const found = noun(word)
  return found ? word.slice(0, -found[0].length) + found[1] : null
}
/** Declines the head of a phrase and stops where it is in the genitive already: "брат за усиновленням" → "брата за усиновленням". */
const genitive = (term: string) => term.split(' або ').map((part) => {
  const words = part.split(' ')
  for (let i = 0; i < words.length; i++) {
    const made = inGenitive(words[i])
    if (!made) break
    words[i] = made
  }
  return words.join(' ')
}).join(' або ')

/** Whether a word is a woman's: by its noun, else by the adjective's ending. */
const feminine = (part: string) => {
  const found = part.split(/[ -]/).map(noun).find(Boolean)
  return found ? found[2] === 'f' : /а$/.test(part.split(' ')[0])
}
/** Puts an adjective before each word, agreeing with it. */
const described = (label: string, stem: string) => label.split(' або ').map((part) => `${stem}${feminine(part) ? 'а' : 'ий'} ${part}`).join(' або ')

/** Who a genitive word names, for "твого" or "твоєї": null when the word is not one. */
const owner = (word: string): 'f' | 'm' | null => NOUNS.find(([, gen]) => word.split('-')[0].endsWith(gen) && prefixOnly(word.split('-')[0].slice(0, -gen.length)))?.[2] ?? null

const HALF: Record<Side | 'unknown', string> = { paternal: 'єдинокровн', maternal: 'єдиноутробн', unknown: 'неповнорідн' }
const SPOUSE = (s: Sex) => either(s, 'чоловік', 'дружина')
const OF_SPOUSE = (s: Sex) => bySex(s, 'чоловіка', 'дружини', 'партнера')
const PARENT_WORD = /^(батько|мати)( або мати)?$/

export const UK: KinWords = {
  blood(up, down, s, half, side) {
    if (down === 0) return anc(up, s)
    if (up === 0) return desc(down, s)
    if (up === down) {
      if (up > 1) return ranked(up, s, 'брат', 'сестра')
      if (!half) return either(s, 'брат', 'сестра')
      const stem = HALF[side ?? 'unknown']
      return either(s, `${stem}ий брат`, `${stem}а сестра`)
    }
    const gap = Math.abs(up - down)
    if (up > down) {
      if (gap === 1) return ranked(down, s, 'дядько', 'тітка')
      return ranked(down + 1, s, pra(gap - 2, 'дід'), pra(gap - 2, 'бабуся'))
    }
    if (gap === 1) return ranked(up, s, 'племінник', 'племінниця')
    const stem = gap === 2 ? 'онучат' : `${pra(gap - 2, '')}внучат`
    return either(s, degree(up, false, `${stem}ий племінник`), degree(up, true, `${stem}а племінниця`))
  },
  // Someone who took me in is "усиновлювач"; someone taken in is "усиновлений"; the rest are relatives "за усиновленням".
  adopted: (label, s, theirs) => {
    if (theirs) {
      return label.split(' або ').map((part) => (/дочка$/.test(part) ? `удочерена ${part}` : `усиновлен${feminine(part) ? 'а' : 'ий'} ${part}`)).join(' або ')
    }
    if (PARENT_WORD.test(label)) return either(s, 'батько-усиновлювач', 'мати-усиновлювачка')
    return label.split(' або ').map((part) => `${part} за усиновленням`).join(' або ')
  },
  foster: (label) => described(label, 'прийомн'),
  stepKin: (label, s, up, down) => (up === 1 && down === 1 ? either(s, 'зведений брат', 'зведена сестра') : described(label, 'нерідн')),
  spouse: SPOUSE,
  stepParent: (s) => either(s, 'вітчим', 'мачуха'),
  stepChild: (s) => either(s, 'пасинок', 'падчерка'),
  partnersChild: (s, partner) => `${desc(1, s)} ${OF_SPOUSE(partner)}`,
  parentsPartner: (s, parent) => `${SPOUSE(s)} ${bySex(parent, 'батька', 'матері', 'одного з батьків')}`,
  inLawViaSpouse(key, _me, spouse, s) {
    // A husband's family and a wife's have their own words.
    if (key === '1,0') {
      return spouse === 'M' ? either(s, 'свекор', 'свекруха') : spouse === 'F' ? either(s, 'тесть', 'теща')
        : either(s, 'свекор або тесть', 'свекруха або теща')
    }
    if (key === '1,1') {
      return spouse === 'M' ? either(s, 'дівер', 'зовиця') : spouse === 'F' ? either(s, 'шурин', 'своячка')
        : either(s, 'дівер або шурин', 'зовиця або своячка')
    }
    return null
  },
  inLawOfKin(key, s) {
    if (key === '0,1' || key === '1,1') return either(s, 'зять', 'невістка')
    return null
  },
  spouseKin: (term, spouse) => `${term} ${OF_SPOUSE(spouse)}`,
  kinSpouse: (term, s) => `${SPOUSE(s)} ${genitive(term)}`,
  your(label, s) {
    const words = label.split(' ')
    // "брат або сестра": a possessive each.
    const or = words.indexOf('або')
    if (or > 0 && !owner(words[or + 1])) return `${UK.your(words.slice(0, or).join(' '), 'M')} або ${UK.your(words.slice(or + 1).join(' '), 'F')}`
    // One of my parents is "одного з твоїх батьків".
    if (label.includes('одного з батьків')) return label.replace('одного з батьків', 'одного з твоїх батьків')
    // "дружина двоюрідного брата": the possessive goes on the relative nearest to the reader.
    const at = words.findIndex((w, i) => i > 0 && (owner(w) || /(ого|ої)$/.test(w)))
    if (at > 0) {
      const whose = words.slice(at).map(owner).find(Boolean)
      return [...words.slice(0, at), whose === 'f' ? 'твоєї' : 'твого', ...words.slice(at)].join(' ')
    }
    const head = words.flatMap((w) => w.split('-')).map(noun).find(Boolean)
    const f = head ? head[2] === 'f' : s === 'F' || /(ха|ця|ка|ща)$/.test(label)
    return `${f ? 'твоя' : 'твій'} ${label}`
  },
}
