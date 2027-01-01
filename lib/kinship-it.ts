// Italian kinship terms. The contract is lib/kinship-words.ts; tests/kinship-six.test.ts says what each must answer.
//
// Ancestors: padre, nonno, bisnonno, trisnonno, quadrisnonno, quintisnonno, then "antenato, 7 generazioni prima".
// Descendants: figlio, nipote, pronipote, trisnipote, then "discendente". "Nipote" is both a grandchild and a nephew or
// niece, as Italian has it. Collaterals: fratello, cugino, cugino di secondo grado; zio, prozio, then "fratello del
// bisnonno"; nipote, pronipote. A cousin a generation away is said as it is: "cugino del padre", "figlia della cugina".
// Half = fratellastro (Treccani: a brother through one parent only), step = "acquisito" for brothers and grandparents,
// patrigno, matrigna, figliastro; adopted = adottivo; foster = affidatario for a parent, "in affido" for the rest.
import { bySex, type KinWords } from './kinship-words'
import type { Sex } from './types'

const either = (s: Sex, m: string, f: string, n?: string) => bySex(s, m, f, n ?? `${m} o ${f}`)

const UP: [string, string][] = [['', ''], ['padre', 'madre'], ['nonno', 'nonna'], ['bisnonno', 'bisnonna'], ['trisnonno', 'trisnonna'], ['quadrisnonno', 'quadrisnonna'], ['quintisnonno', 'quintisnonna']]
/** n generations up: padre, nonno, bisnonno… */
const anc = (n: number, s: Sex) => (UP[n]
  ? either(s, UP[n][0], UP[n][1], n === 1 ? 'genitore' : undefined)
  : either(s, `antenato, ${n} generazioni prima`, `antenata, ${n} generazioni prima`))
/** n generations down: figlio, nipote, pronipote… */
const desc = (n: number, s: Sex) => {
  if (n === 1) return either(s, 'figlio', 'figlia')
  return n === 2 ? 'nipote' : n === 3 ? 'pronipote' : n === 4 ? 'trisnipote' : `discendente, ${n} generazioni dopo`
}
const DEGREE = ['', '', 'secondo', 'terzo', 'quarto', 'quinto', 'sesto', 'settimo', 'ottavo', 'nono', 'decimo']
/** Same generation, sharing an ancestor c generations up (c ≥ 2). */
const cousin = (c: number, s: Sex) => {
  const degree = c === 2 ? '' : ` di ${DEGREE[c - 1] ?? `${c - 1}°`} grado`
  return either(s, `cugino${degree}`, `cugina${degree}`)
}

const feminine = (word: string) => /^(madre|matrigna|.*nonna|sorella|sorellastra|figlia|figliastra|zia|prozia|cugina|moglie|suocera|cognata|nuora|antenata)$/.test(word.split(/[ ,]/)[0])
const vowel = (word: string) => /^[aeiou]/i.test(word)
/** z, gn, ps and s before a consonant take "lo". */
const lo = (word: string) => /^(z|gn|ps|s[^aeiou])/i.test(word)
/** "del cugino", "della cugina", "dello zio", "dell’antenato". */
const di = (word: string, f: boolean) => (vowel(word) ? `dell’${word}` : f ? `della ${word}` : lo(word) ? `dello ${word}` : `del ${word}`)
const ofKin = (word: string, s: Sex) => di(word, feminine(word) || (s === 'F' && /^(nipote|pronipote|trisnipote|coniuge|discendente)/.test(word)))

/** Puts a word after the head noun: "cugino adottivo di secondo grado". */
const after = (label: string, word: (part: string) => string) => label.split(' o ').map((part) => {
  const at = part.search(/( di | del| della | dello | dell’|,)/)
  return at < 0 ? `${part} ${word(part)}` : `${part.slice(0, at)} ${word(part)}${part.slice(at)}`
}).join(' o ')
/** "adottivo/adottiva" agrees with the word, or with the person for a word both sexes share ("nipote"). */
const agreed = (label: string, s: Sex, m: string, f: string) => after(label, (part) => (feminine(part) || (s === 'F' && /^(nipote|pronipote|trisnipote|discendente)/.test(part)) ? f : m))

const SPOUSE = (s: Sex) => bySex(s, 'marito', 'moglie', 'coniuge')
/** A bare family noun takes the possessive with no article ("tuo padre"); anything added to it brings the article back. */
const BARE = /^(padre|madre|(bis|tris|quadris|quintis)?nonn[oa]|figli[oa]|(pro|tris)?nipote|fratello|sorella|(pro)?zi[oa]|cugin[oa]( di \S+ grado)?|marito|moglie|suocer[oa]|cognat[oa]|genero|nuora)$/

export const IT: KinWords = {
  blood(up, down, s, half, _side, line = []) {
    if (down === 0) return anc(up, s)
    if (up === 0) return desc(down, s)
    if (up === down) {
      if (up === 1) return half ? either(s, 'fratellastro', 'sorellastra') : either(s, 'fratello', 'sorella')
      return cousin(up, s)
    }
    const gap = Math.abs(up - down)
    if (up > down) {
      const through = line[down === 1 ? up - 1 : gap] ?? 'U'
      if (down === 1) {
        if (gap <= 2) return gap === 1 ? either(s, 'zio', 'zia') : either(s, 'prozio', 'prozia')
        const theirs = anc(up - 1, through === 'F' ? 'F' : 'M')
        return `${either(s, 'fratello', 'sorella')} ${ofKin(theirs, through)}`
      }
      const theirs = anc(gap, through === 'F' ? 'F' : 'M')
      return `${cousin(down, s)} ${ofKin(theirs, through)}`
    }
    if (up === 1) {
      if (gap <= 2) return gap === 1 ? 'nipote' : 'pronipote'
      const through = line[2] ?? 'U'
      return `${desc(down - 1, s)} ${ofKin(through === 'F' ? 'sorella' : 'fratello', through)}`
    }
    const through = line[2 * up] ?? 'U'
    return `${desc(gap, s)} ${ofKin(cousin(up, through === 'F' ? 'F' : 'M'), through)}`
  },
  adopted: (label, s) => agreed(label, s, 'adottivo', 'adottiva'),
  foster: (label, s) => (/^(padre|madre|genitore)( o madre)?$/.test(label) ? agreed(label, s, 'affidatario', 'affidataria') : after(label, () => 'in affido')),
  stepKin: (label, s) => agreed(label, s, 'acquisito', 'acquisita'),
  spouse: SPOUSE,
  stepParent: (s) => either(s, 'patrigno', 'matrigna'),
  stepChild: (s) => either(s, 'figliastro', 'figliastra'),
  partnersChild: (s, partner) => `${desc(1, s)} ${di(SPOUSE(partner), partner === 'F')}`,
  parentsPartner: (s, parent) => `${SPOUSE(s)} ${bySex(parent, 'del padre', 'della madre', 'del genitore')}`,
  inLawViaSpouse(key, _me, _spouse, s) {
    if (key === '1,0') return either(s, 'suocero', 'suocera')
    if (key === '1,1') return either(s, 'cognato', 'cognata')
    return null
  },
  inLawOfKin(key, s) {
    if (key === '0,1') return either(s, 'genero', 'nuora')
    if (key === '1,1') return either(s, 'cognato', 'cognata')
    return null
  },
  spouseKin: (term, spouse) => `${term} ${di(SPOUSE(spouse), spouse === 'F')}`,
  kinSpouse: (term, s, via) => `${SPOUSE(s)} ${term.split(' o ').map((part) => ofKin(part, via)).join(' o ')}`,
  your(label, s) {
    const fem = (w: string) => feminine(w) || (s === 'F' && /^(nipote|pronipote|trisnipote|coniuge|discendente|genitore)/.test(w))
    const article = (w: string, f: boolean) => (f ? 'la' : lo(w) || vowel(w) ? 'lo' : 'il')
    const mine = (w: string, f: boolean) => (BARE.test(w) ? `${f ? 'tua' : 'tuo'} ${w}` : `${f ? 'la tua' : 'il tuo'} ${w}`)
    // "moglie del cugino": the possessive goes on the relative nearest to the reader, "la moglie di tuo cugino".
    const phrase = label.match(/^(.*?) (del |della |dello |dell’)(.+)$/)
    if (phrase) {
      const [, head, link, tail] = phrase
      const owners = tail.split(/ o (?:del |della |dello |dell’)/).map((w, i) => {
        const f = i === 0 ? link === 'della ' || (link === 'dell’' && feminine(w)) : feminine(w)
        return BARE.test(w) ? `di ${f ? 'tua' : 'tuo'} ${w}` : `${f ? 'della tua' : 'del tuo'} ${w}`
      }).join(' o ')
      const named = head.split(' o ').map((w) => {
        const a = article(w, fem(w))
        return vowel(w) ? `l’${w}` : `${a} ${w}`
      }).join(' o ')
      return `${named} ${owners}`
    }
    return label.split(' o ').map((w) => mine(w, fem(w))).join(' o ')
  },
}
