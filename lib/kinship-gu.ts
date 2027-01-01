// Gujarati (ગુજરાતી) and Gujlish (roman transliteration) kinship terms.
// Contract: lib/kinship-words.ts. Modelled on kinship-es.ts / kinship-ca.ts.
//
// Side-dependent terms (from blood()'s `side` argument):
//   grandparents:  father's side → દાદા/દાદી (dada/dadi), mother's → નાના/નાની (nana/nani)
//   aunt / uncle:  father's brother → કાકા (kaka), father's sister → ફઈ (fai),
//                  mother's brother → મામા (mama), mother's sister → માસી (masi)
//   aunt/uncle's spouse (kinSpouse): કાકા→કાકી (kaki), ફઈ→ફુઆ (fua),
//                                    મામા→મામી (mami), માસી→માસા (masa)
//
// Register in lib/kinship.ts:   gu: GU, 'gu-Latn': GU_LATN   (add to KINSHIP_WORDS)
// Add 'gu' | 'gu-Latn' to Lang in lib/types.ts.
import type { KinWords, Side } from './kinship-words'
import type { Sex } from './types'

type MF = 'M' | 'F'
type Pair = [string, string] // [Gujarati, Gujlish]

const make = (script: 'gu' | 'latn'): KinWords => {
  const T = (p: Pair): string => (script === 'latn' ? p[1] : p[0])
  const pick = (row: Pair[], x: MF): string => T(row[x === 'M' ? 0 : 1])
  const both = (s: Sex, term: (x: MF) => string, neutral?: string): string =>
    s === 'M' || s === 'F' ? term(s) : neutral ?? `${term('M')}/${term('F')}`
  const na = (s: Sex): string => T(s === 'F' ? ['ની', 'ni'] : ['ના', 'na'])

  // ---- Ordinals -------------------------------------------------------------
  const OM: Pair[] = [['', ''], ['પહેલા', 'pahela'], ['બીજા', 'bija'], ['ત્રીજા', 'trija'], ['ચોથા', 'chotha'], ['પાંચમા', 'panchma'], ['છઠ્ઠા', 'chhatha'], ['સાતમા', 'satma'], ['આઠમા', 'athma'], ['નવમા', 'navma'], ['દસમા', 'dasma']]
  const OF: Pair[] = [['', ''], ['પહેલી', 'pahli'], ['બીજી', 'biji'], ['ત્રીજી', 'triji'], ['ચોથી', 'chothi'], ['પાંચમી', 'panchmi'], ['છઠ્ઠી', 'chhathi'], ['સાતમી', 'satmi'], ['આઠમી', 'athmi'], ['નવમી', 'navmi'], ['દસમી', 'dasmi']]
  const ord = (n: number, x: MF): string => {
    const row = (x === 'F' ? OF : OM)[n]
    return row ? T(row) : (script === 'latn' ? `${n}mi` : `${n}મી`)
  }

  // ---- Term builders --------------------------------------------------------
  const parentT = (x: MF) => pick([['પિતા', 'pita'], ['માતા', 'mata']], x)
  const dadaT  = (x: MF) => pick([['દાદા', 'dada'], ['દાદી', 'dadi']], x)
  const nanaT  = (x: MF) => pick([['નાના', 'nana'], ['નાની', 'nani']], x)
  const childT = (x: MF) => pick([['પુત્ર', 'putra'], ['પુત્રી', 'putri']], x)
  const grandchildT = (x: MF) => pick([['પૌત્ર', 'pautra'], ['પૌત્રી', 'pautri']], x)
  const sibT = (x: MF, half: boolean) => half
    ? pick([['સાવકો ભાઈ', 'savko bhai'], ['સાવકી બહેન', 'savki bahen']], x)
    : pick([['ભાઈ', 'bhai'], ['બહેન', 'bahen']], x)
  const nephT  = (x: MF) => pick([['ભત્રીજો', 'bhatrijo'], ['ભત્રીજી', 'bhatriji']], x)
  const cousinT = (x: MF) => pick([['કઝિન ભાઈ', 'kazin bhai'], ['કઝિન બહેન', 'kazin bahen']], x)
  const uncleT = (x: MF, side?: Side) => side === 'maternal'
    ? pick([['મામા', 'mama'], ['માસી', 'masi']], x)
    : pick([['કાકા', 'kaka'], ['ફઈ', 'fai']], x)   // paternal default

  // ---- Ancestors / descendants ---------------------------------------------
  const anc = (n: number, x: MF, side?: Side): string => {
    if (n === 1) return parentT(x)
    const par = script === 'latn' ? 'par'.repeat(n - 2) : 'પર'.repeat(n - 2)
    if (side === 'maternal') return par + nanaT(x)
    return par + dadaT(x)                           // paternal default
  }
  const desc = (n: number, x: MF): string => {
    if (n === 1) return childT(x)
    const par = script === 'latn' ? 'par'.repeat(n - 2) : 'પર'.repeat(n - 2)
    return par + grandchildT(x)
  }

  // ---- Aunt/uncle spouse map for kinSpouse ---------------------------------
  const AUNT_UNCLE_SPOUSE: Record<string, Pair> = {
    'કાકા': ['કાકી', 'kaki'], 'kaka': ['કાકી', 'kaki'],
    'ફઈ':  ['ફુઆ', 'fua'],   'fai':  ['ફુઆ', 'fua'],
    'મામા': ['મામી', 'mami'], 'mama': ['મામી', 'mami'],
    'માસી': ['માસા', 'masa'], 'masi': ['માસા', 'masa'],
  }

  // ---- Blood ----------------------------------------------------------------
  const blood = (up: number, down: number, s: Sex, half: boolean, side?: Side): string => {
    const term = (x: MF): string => {
      if (down === 0) return anc(up, x, side)
      if (up === 0)   return desc(down, x)
      if (up === 1 && down === 1) return sibT(x, half)
      if (up === 2 && down === 1) return uncleT(x, side)
      if (up === 1 && down === 2) return nephT(x)
      if (up === 2 && down === 2) return cousinT(x)
      if (up === down) return `${ord(up - 1, x)} ${T(['કઝિન', 'kazin'])}`

      if (up > down) {
        const gap = up - down
        if (down === 1) {
          // Great-uncle line: ancestor's sibling ("દાદાના ભાઈ")
          const ref = anc(gap, 'M', side)
          return `${ref}${na(x)} ${T(x === 'M' ? ['ભાઈ', 'bhai'] : ['બહેન', 'bahen'])}`
        }
        // Parent's cousin line ("પિતાના કઝિન", "દાદાના બીજા કઝિન")
        const refG: MF = gap === 1 && side === 'maternal' ? 'F' : 'M'
        const ref = anc(gap, refG, side)
        const n = down - 1
        const ct = n === 1 ? cousinT(x) : `${ord(n, x)} ${T(['કઝિન', 'kazin'])}`
        return `${ref}${na(x)} ${ct}`
      }

      // down > up: nephew / cousin line descending
      const gap = down - up
      if (up === 1) {
        const ref = T(['ભત્રીજો', 'bhatrijo'])
        return `${ref}${na(x)} ${desc(gap - 1, x)}`
      }
      const ref = up === 2
        ? T(['કઝિન', 'kazin'])
        : `${ord(up - 1, 'M')} ${T(['કઝિન', 'kazin'])}`
      return `${ref}${na(x)} ${desc(gap, x)}`
    }
    return both(s, term)
  }

  return {
    blood,
    adopted: (label) => `${T(['દત્તક', 'dattak'])} ${label}`,
    spouse: (s) => both(s, (x) => pick([['પતિ', 'pati'], ['પત્ની', 'patni']], x), T(['જીવનસાથી', 'jivansathi'])),
    stepParent: (s) => both(s, (x) => pick([['સાવકો પિતા', 'savko pita'], ['સાવકી માતા', 'savki mata']], x)),
    stepChild: (s) => both(s, (x) => pick([['સાવકો પુત્ર', 'savko putra'], ['સાવકી પુત્રી', 'savki putri']], x)),
    partnersChild: (s, partner) => {
      const sp = partner === 'M' ? T(['પતિ', 'pati']) : partner === 'F' ? T(['પત્ની', 'patni']) : T(['જીવનસાથી', 'jivansathi'])
      return both(s, (x) => `${sp}${na(x)} ${childT(x)}`)
    },
    parentsPartner: (s, parent) => {
      const par = parent === 'M' ? T(['પિતા', 'pita']) : parent === 'F' ? T(['માતા', 'mata']) : T(['વાલી', 'vali'])
      return both(s, (x) => `${par}${na(x)} ${pick([['પતિ', 'pati'], ['પત્ની', 'patni']], x)}`)
    },
    inLawViaSpouse: (key, _me, spouse, s) => {
      if (key === '1,0') return both(s, (x) => pick([['સસરા', 'sasra'], ['સાસુ', 'sasu']], x))
      if (key === '1,1') {
        if (spouse === 'M') return both(s, (x) => pick([['જેઠ/દિયર', 'jeth/diyar'], ['નણંદ', 'nanand']], x))
        if (spouse === 'F') return both(s, (x) => pick([['સાળો', 'salo'], ['સાળી', 'sali']], x))
      }
      return null
    },
    inLawOfKin: (key, s) => {
      if (key === '0,1') return both(s, (x) => pick([['જમાઈ', 'jamai'], ['વહુ', 'vahu']], x))
      if (key === '1,1') return both(s, (x) => pick([['બનેવી', 'banevi'], ['ભાભી', 'bhabhi']], x))
      return null
    },
    spouseKin: (term, spouse) => {
      const sp = spouse === 'M' ? T(['પતિ', 'pati']) : spouse === 'F' ? T(['પત્ની', 'patni']) : T(['જીવનસાથી', 'jivansathi'])
      return `${sp} ${T(['તરફથી', 'tarafthi'])} ${term}`
    },
    kinSpouse: (term, s, via) => {
      const parts = term.split('/')
      const mapped = parts.map((p) => AUNT_UNCLE_SPOUSE[p] ? T(AUNT_UNCLE_SPOUSE[p]) : null)
      // Traditional opposite-sex: use specific term (kaka→kaki, fai→fua, mama→mami, masi→masa)
      if (mapped.every((m) => m !== null) && (s === 'U' || s !== via)) return mapped.join('/')
      // Descriptive fallback
      return both(s, (x) => `${term}${na(x)} ${pick([['પતિ', 'pati'], ['પત્ની', 'patni']], x)}`)
    },
    your: (label, s) => {
      const parts = label.split('/')
      if (parts.length === 2) {
        // both() always produces [masculine]/[feminine]
        return `${T(['તમારા', 'tamara'])} ${parts[0]}/${T(['તમારી', 'tamari'])} ${parts[1]}`
      }
      return `${T(s === 'F' ? ['તમારી', 'tamari'] : ['તમારા', 'tamara'])} ${label}`
    },
  }
}

export const GU: KinWords = make('gu')
export const GU_LATN: KinWords = make('latn')
