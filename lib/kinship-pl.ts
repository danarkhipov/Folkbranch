// Polish kinship terms. The contract is lib/kinship-words.ts; tests/kinship-six.test.ts says what each must answer.
//
// Ancestors: ojciec, dziadek, pradziadek, prapradziadek, praprapradziadek, then "4×pradziadek". Descendants: syn, wnuk,
// prawnuk, praprawnuk. A father's brother is "stryj", a mother's "wuj"; either aunt is "ciotka". A nephew or niece is
// named by the sex of the sibling: bratanek, bratanica (a brother's), siostrzeniec, siostrzenica (a sister's). The old
// "cioteczny", "stryjeczny" and "wujeczny" have given way to "kuzyn", and a grandparent's sibling is said as it is,
// "brat babci", which no dictionary disputes. A cousin a generation away the same: "kuzyn ojca", "córka kuzynki".
// Half = przyrodni (one shared parent), step = przybrany, ojczym, macocha, pasierb; adopted = adopcyjny (they took me in)
// or adoptowany (they were taken in); foster = zastępczy, a foster child "wychowanek".
// Polish declines: "mąż kuzynki", "brat twojej żony".
import { bySex, type KinWords } from './kinship-words'
import type { Sex } from './types'

const either = (s: Sex, m: string, f: string, n?: string) => bySex(s, m, f, n ?? `${m} lub ${f}`)

/** "pra" n times: dziadek, pradziadek, prapradziadek, praprapradziadek, then 4×pradziadek. */
const pra = (n: number, word: string) => (n > 3 ? `${n}×pra${word}` : 'pra'.repeat(Math.max(0, n)) + word)
/** n generations up. */
const anc = (n: number, s: Sex) => (n === 1 ? either(s, 'ojciec', 'matka', 'rodzic') : either(s, pra(n - 2, 'dziadek'), pra(n - 2, 'babcia')))
/** n generations down. */
const desc = (n: number, s: Sex) => (n === 1 ? either(s, 'syn', 'córka', 'dziecko') : either(s, pra(n - 2, 'wnuk'), pra(n - 2, 'wnuczka')))
const DEGREE = ['', '', 'drugiego', 'trzeciego', 'czwartego', 'piątego', 'szóstego', 'siódmego', 'ósmego', 'dziewiątego', 'dziesiątego']
/** Same generation, sharing an ancestor c generations up (c ≥ 2). */
const cousin = (c: number, s: Sex) => {
  const degree = c === 2 ? '' : ` ${DEGREE[c - 1] ?? `${c - 1}.`} stopnia`
  return either(s, `kuzyn${degree}`, `kuzynka${degree}`)
}

/** Nominative to genitive, by how the word ends ("prababcia" is "babcia"). Kin words are a closed list. */
const NOUNS: [string, string, 'f' | 'm'][] = [
  ['ojciec', 'ojca', 'm'], ['matka', 'matki', 'f'], ['rodzic', 'rodzica', 'm'], ['dziadek', 'dziadka', 'm'], ['babcia', 'babci', 'f'],
  ['syn', 'syna', 'm'], ['córka', 'córki', 'f'], ['dziecko', 'dziecka', 'm'], ['wnuk', 'wnuka', 'm'], ['wnuczka', 'wnuczki', 'f'],
  ['brat', 'brata', 'm'], ['siostra', 'siostry', 'f'], ['kuzyn', 'kuzyna', 'm'], ['kuzynka', 'kuzynki', 'f'],
  ['stryj', 'stryja', 'm'], ['wuj', 'wuja', 'm'], ['ciotka', 'ciotki', 'f'],
  ['bratanek', 'bratanka', 'm'], ['bratanica', 'bratanicy', 'f'], ['siostrzeniec', 'siostrzeńca', 'm'], ['siostrzenica', 'siostrzenicy', 'f'],
  ['ojczym', 'ojczyma', 'm'], ['macocha', 'macochy', 'f'], ['pasierb', 'pasierba', 'm'], ['pasierbica', 'pasierbicy', 'f'],
  ['wychowanek', 'wychowanka', 'm'], ['wychowanka', 'wychowanki', 'f'],
  ['mąż', 'męża', 'm'], ['żona', 'żony', 'f'], ['małżonek', 'małżonka', 'm'],
  ['teść', 'teścia', 'm'], ['teściowa', 'teściowej', 'f'], ['szwagier', 'szwagra', 'm'], ['szwagierka', 'szwagierki', 'f'],
  ['bratowa', 'bratowej', 'f'], ['zięć', 'zięcia', 'm'], ['synowa', 'synowej', 'f'],
]
/** Nominative, genitive, for a man's word, a woman's and a neuter one ("dziecko adopcyjne"). */
const ADJECTIVES: Record<string, string> = {
  przyrodni: 'przyrodniego', przyrodnia: 'przyrodniej',
  adopcyjny: 'adopcyjnego', adopcyjna: 'adopcyjnej', adopcyjne: 'adopcyjnego',
  adoptowany: 'adoptowanego', adoptowana: 'adoptowanej', adoptowane: 'adoptowanego',
  przybrany: 'przybranego', przybrana: 'przybranej', przybrane: 'przybranego',
  zastępczy: 'zastępczego', zastępcza: 'zastępczej', zastępcze: 'zastępczego',
}
const noun = (word: string) => NOUNS.find(([nom]) => word === nom || (word.endsWith(nom) && /(pra|×pra)$/.test(word.slice(0, -nom.length))))
const inGenitive = (word: string) => {
  if (ADJECTIVES[word]) return ADJECTIVES[word]
  const found = noun(word)
  return found ? word.slice(0, -found[0].length) + found[1] : null
}
/** Declines the head of a phrase and stops where it is in the genitive already: "kuzyn ojca" → "kuzyna ojca". */
const genitive = (term: string) => term.split(' lub ').map((part) => {
  const words = part.split(' ')
  for (let i = 0; i < words.length; i++) {
    const made = inGenitive(words[i])
    if (!made) break
    words[i] = made
  }
  return words.join(' ')
}).join(' lub ')

/** A noun's adjective follows it ("brat przyrodni"); before a longer phrase it leads: "przybrany kuzyn ojca". */
const described = (label: string, m: string, f: string, n: string, s: Sex) => {
  const parts = label.split(' lub ')
  const phrase = parts.some((part) => part.includes(' '))
  return parts.map((part) => {
    const head = noun(part.split(' ')[0])
    // "prababci" in "brat pradziadka lub prababci" is already in the genitive: it takes no adjective.
    if (!head && phrase) return part
    const form = head?.[0] === 'dziecko' ? n : (head ? head[2] === 'f' : s === 'F') ? f : m
    return phrase ? `${form} ${part}` : `${part} ${form}`
  }).join(' lub ')
}

/** Who a genitive word names, for "twojego" or "twojej": null when the word is not one. */
const owner = (word: string): 'f' | 'm' | null => {
  for (const [nom, gen, g] of NOUNS) if (word === gen || (word.endsWith(gen) && /(pra|×pra)$/.test(word.slice(0, -gen.length)) && noun(word.slice(0, -gen.length) + nom))) return g
  return null
}
const genitiveAdjectives = new Set(Object.values(ADJECTIVES))

const SPOUSE = (s: Sex) => either(s, 'mąż', 'żona', 'małżonek')
const OF_SPOUSE = (s: Sex) => bySex(s, 'męża', 'żony', 'małżonka')

export const PL: KinWords = {
  blood(up, down, s, half, side, line = []) {
    if (down === 0) return anc(up, s)
    if (up === 0) return desc(down, s)
    if (up === down) {
      if (up === 1) return half ? either(s, 'brat przyrodni', 'siostra przyrodnia') : either(s, 'brat', 'siostra')
      return cousin(up, s)
    }
    const gap = Math.abs(up - down)
    if (up > down) {
      if (down === 1) {
        if (gap === 1) return either(s, side === 'paternal' ? 'stryj' : 'wuj', 'ciotka')
        const whose = line[up - 1] ?? 'U'
        return `${either(s, 'brat', 'siostra')} ${bySex(whose, genitive(anc(up - 1, 'M')), genitive(anc(up - 1, 'F')), `${genitive(anc(up - 1, 'M'))} lub ${genitive(anc(up - 1, 'F'))}`)}`
      }
      const through = line[gap] ?? 'U'
      return `${cousin(down, s)} ${genitive(anc(gap, through))}`
    }
    if (up === 1) {
      const sibling = line[2] ?? 'U'
      if (gap === 1) {
        const [m, f] = sibling === 'M' ? ['bratanek', 'bratanica'] : sibling === 'F' ? ['siostrzeniec', 'siostrzenica'] : ['bratanek lub siostrzeniec', 'bratanica lub siostrzenica']
        return either(s, m, f, sibling === 'U' ? 'bratanek, bratanica, siostrzeniec lub siostrzenica' : undefined)
      }
      return `${desc(gap, s)} ${bySex(sibling, 'brata', 'siostry', 'brata lub siostry')}`
    }
    const through = line[2 * up] ?? 'U'
    return `${desc(gap, s)} ${genitive(cousin(up, through))}`
  },
  adopted: (label, s, theirs) => (theirs ? described(label, 'adoptowany', 'adoptowana', 'adoptowane', s) : described(label, 'adopcyjny', 'adopcyjna', 'adopcyjne', s)),
  foster: (label, s) => {
    if (label === 'syn' || label === 'córka' || label === 'dziecko') return either(s, 'wychowanek', 'wychowanka')
    return described(label, 'zastępczy', 'zastępcza', 'zastępcze', s)
  },
  stepKin: (label, s) => described(label, 'przybrany', 'przybrana', 'przybrane', s),
  spouse: SPOUSE,
  stepParent: (s) => either(s, 'ojczym', 'macocha'),
  stepChild: (s) => either(s, 'pasierb', 'pasierbica'),
  partnersChild: (s, partner) => `${desc(1, s)} ${OF_SPOUSE(partner)}`,
  parentsPartner: (s, parent) => `${SPOUSE(s)} ${bySex(parent, 'ojca', 'matki', 'rodzica')}`,
  inLawViaSpouse(key, _me, _spouse, s) {
    if (key === '1,0') return either(s, 'teść', 'teściowa')
    if (key === '1,1') return either(s, 'szwagier', 'szwagierka')
    return null
  },
  inLawOfKin(key, s, via) {
    if (key === '0,1') return either(s, 'zięć', 'synowa')
    // A brother's wife has her own word.
    if (key === '1,1') return either(s, 'szwagier', via === 'M' ? 'bratowa' : 'szwagierka')
    return null
  },
  spouseKin: (term, spouse) => `${term} ${OF_SPOUSE(spouse)}`,
  kinSpouse: (term, s) => `${SPOUSE(s)} ${genitive(term)}`,
  your(label, s) {
    const words = label.split(' ')
    // "mąż kuzynki": the possessive goes on the relative nearest to the reader, "mąż twojej kuzynki".
    // ("wychowanek lub wychowanka" is two nominatives, though the second word is also a genitive.)
    const at = words.findIndex((w, i) => i > 0 && (genitiveAdjectives.has(w) || (owner(w) && !(words[i - 1] === 'lub' && noun(w)))))
    if (at > 0) {
      const whose = words.slice(at).map(owner).find(Boolean)
      return [...words.slice(0, at), whose === 'f' ? 'twojej' : 'twojego', ...words.slice(at)].join(' ')
    }
    // "brat lub siostra": a possessive each.
    const or = words.indexOf('lub')
    if (or > 0) return `${PL.your(words.slice(0, or).join(' '), 'M')} lub ${PL.your(words.slice(or + 1).join(' '), 'F')}`
    const head = noun(words.find((w) => noun(w)) ?? '')
    const possessive = head?.[0] === 'dziecko' ? 'twoje' : (head ? head[2] === 'f' : s === 'F') ? 'twoja' : 'twój'
    return `${possessive} ${label}`
  },
}
