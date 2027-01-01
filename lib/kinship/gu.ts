// Gujarati vocabulary contributed by ankitbharakhda in Folkbranch #65.
// Use only known paths. In particular, age order between brothers is unknown.
import { bySex, type KinWords } from '../kinship-words'
import type { Sex } from '../types'

const spouse = (s: Sex) => bySex(s, 'પતિ', 'પત્ની', 'જીવનસાથી')
const parent = (s: Sex) => bySex(s, 'પિતા', 'માતા', 'વાલી')
const child = (s: Sex) => bySex(s, 'પુત્ર', 'પુત્રી', 'સંતાન')
const step = (s: Sex) => bySex(s, 'સાવકા', 'સાવકી', 'સાવકું')
const through = (term: string, via: string) => `${term} (${via} તરફથી)`

export const GU: KinWords = {
  blood(up, down, s, half, side, line) {
    if (!down) {
      if (up === 1) return parent(s)
      if (up <= 4) {
        const prefix = 'પર'.repeat(up - 2)
        const maternal = prefix + bySex(s, 'નાના', 'નાની')
        const paternal = prefix + bySex(s, 'દાદા', 'દાદી')
        return side === 'maternal' ? maternal : side === 'paternal' ? paternal : `${paternal}/${maternal}`
      }
      return `${up} પેઢી પહેલાંના પૂર્વજ`
    }
    if (!up) {
      if (down === 1) return child(s)
      if (down === 2 && line?.[1] === 'F') return bySex(s, 'દોહિત્ર', 'દોહિત્રી')
      if (down === 2 && line?.[1] !== 'M') return bySex(s, 'પૌત્ર/દોહિત્ર', 'પૌત્રી/દોહિત્રી')
      if (down <= 4) return 'પર'.repeat(down - 2) + bySex(s, 'પૌત્ર', 'પૌત્રી')
      return `${down} પેઢી પછીના વંશજ`
    }
    if (up === 1 && down === 1) {
      const sibling = bySex(s, 'ભાઈ', 'બહેન')
      return half ? `${sibling} (${side === 'paternal' ? 'એક જ પિતા' : side === 'maternal' ? 'એક જ માતા' : 'એક વાલી સામાન્ય'})` : sibling
    }
    if (up === 2 && down === 1) {
      if (side === 'maternal') return bySex(s, 'મામા', 'માસી')
      if (side === 'paternal') return bySex(s, 'કાકા/મોટા પપ્પા', 'ફોઈ')
      return bySex(s, 'માતા કે પિતાના ભાઈ', 'માતા કે પિતાની બહેન')
    }
    if (up === 1 && down === 2) {
      if (line?.[2] === 'F') return bySex(s, 'ભાણેજ', 'ભાણેજી')
      if (line?.[2] === 'M') return bySex(s, 'ભત્રીજો', 'ભત્રીજી')
      return bySex(s, 'ભાઈ કે બહેનનો પુત્ર', 'ભાઈ કે બહેનની પુત્રી')
    }
    if (up === 2 && down === 2) {
      const via = line?.[3]
      const branch = side === 'maternal' ? bySex(via ?? 'U', 'મામા', 'માસી', '')
        : side === 'paternal' ? bySex(via ?? 'U', 'કાકા', 'ફોઈ', '') : ''
      if (branch) return branch + bySex(s, 'નો દીકરો', 'ની દીકરી', 'નું સંતાન')
      return bySex(s, 'પિતરાઈ ભાઈ', 'પિતરાઈ બહેન')
    }
    return `સગાં (સામાન્ય પૂર્વજ સુધી ${up} પેઢી ઉપર, પછી ${down} પેઢી નીચે)`
  },
  adopted: (label, s, theirs) => theirs && label === child(s) ? `દત્તક ${label}` : `${label} (દત્તક સંબંધ)`,
  foster: (label) => `${label} (પાલક સંબંધ)`,
  stepKin: (label, s) => `${step(s)} ${label}`,
  spouse,
  stepParent: (s) => `${step(s)} ${parent(s)}`,
  stepChild: (s) => `${step(s)} ${child(s)}`,
  partnersChild: (s, partner) => spouse(partner) + bySex(s, 'નો પુત્ર', 'ની પુત્રી', 'નું સંતાન'),
  parentsPartner: (s, p) => parent(p) + bySex(s, 'ના પતિ', 'ની પત્ની', 'ના જીવનસાથી'),
  inLawViaSpouse(key, _me, partner, s) {
    if (key === '1,0') return bySex(s, 'સસરા', 'સાસુ')
    if (key !== '1,1') return null
    if (partner === 'F') return bySex(s, 'સાળો', 'સાળી')
    return partner === 'M' ? bySex(s, 'દિયર/જેઠ', 'નણંદ') : null
  },
  inLawOfKin(key, s, via) {
    if (key === '0,1') return bySex(s, 'જમાઈ', 'વહુ')
    if (key === '1,1' && via === 'F' && s === 'M') return 'બનેવી'
    if (key === '1,1' && via === 'M' && s === 'F') return 'ભાભી'
    return null
  },
  spouseKin: (term, partner) => through(term, spouse(partner)),
  kinSpouse: (term, s) => through(spouse(s), term),
  your(label, s) {
    // A chain agrees with its first relative, even if the last person has a different gender.
    if (/^(માતા|ફોઈ|માસી|પત્ની)/.test(label)) return `તમારી ${label}`
    if (/^(પિતા|મામા|કાકા|પતિ|ભાઈ)/.test(label)) return `તમારા ${label}`
    if (/^(ભત્રીજો|સાળો|પુત્ર)( |$)/.test(label)) return `તમારો ${label}`
    return `${bySex(s, 'તમારા', 'તમારી', 'તમારું')} ${label}`
  },
}
