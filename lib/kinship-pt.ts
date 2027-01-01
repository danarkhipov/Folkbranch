// Brazilian Portuguese kinship terms. The contract is lib/kinship-words.ts; tests/kinship-six.test.ts says what each must answer.
//
// Ancestors: pai, avô, bisavô, trisavô, tetravô, pentavô, hexavô, then the count ("7º avô" is the eighth generation up,
// as "pentavô" is the fifth grandfather). Descendants: filho, neto, bisneto, trineto, tetraneto, pentaneto, hexaneto.
// Collaterals: irmão, primo, primo de segundo grau; tio, tio-avô, tio-bisavô; sobrinho, sobrinho-neto, sobrinho-bisneto.
// A cousin a generation away is said as it is: "primo do pai", "filha da prima". Half = meio-irmão, step = padrasto,
// madrasta, enteado and "postiço" for the rest; adopted = adotivo; foster = "de criação".
import { bySex, type KinWords } from './kinship-words'
import type { Sex } from './types'

const either = (s: Sex, m: string, f: string, n?: string) => bySex(s, m, f, n ?? `${m} ou ${f}`)

const UP: [string, string][] = [['', ''], ['pai', 'mãe'], ['avô', 'avó'], ['bisavô', 'bisavó'], ['trisavô', 'trisavó'], ['tetravô', 'tetravó'], ['pentavô', 'pentavó'], ['hexavô', 'hexavó']]
const DOWN: [string, string][] = [['', ''], ['filho', 'filha'], ['neto', 'neta'], ['bisneto', 'bisneta'], ['trineto', 'trineta'], ['tetraneto', 'tetraneta'], ['pentaneto', 'pentaneta'], ['hexaneto', 'hexaneta']]
/** n generations up: pai, avô, bisavô… */
const anc = (n: number, s: Sex) => (UP[n] ? either(s, ...UP[n]) : either(s, `${n - 1}º avô`, `${n - 1}ª avó`))
/** n generations down: filho, neto, bisneto… */
const desc = (n: number, s: Sex) => (DOWN[n] ? either(s, ...DOWN[n]) : either(s, `${n - 1}º neto`, `${n - 1}ª neta`))
const DEGREE = ['', '', 'segundo', 'terceiro', 'quarto', 'quinto', 'sexto', 'sétimo', 'oitavo', 'nono', 'décimo']
/** Same generation, sharing an ancestor c generations up (c ≥ 2). */
const cousin = (c: number, s: Sex) => {
  const degree = c === 2 ? '' : ` de ${DEGREE[c - 1] ?? `${c - 1}º`} grau`
  return either(s, `primo${degree}`, `prima${degree}`)
}

const feminine = (word: string) => /(mãe|avó|filha|neta|irmã|tia(-\S+)?|prima|sobrinha(-\S+)?|sogra|nora|madrasta|enteada|cunhada|esposa)$/.test(word.replace(/^\d+ª /, '').split(' ')[0])
/** "do primo", "da prima". */
const de = (word: string) => (feminine(word) ? `da ${word}` : `do ${word}`)

/** Puts a word after the head noun: "primo adotivo de segundo grau". */
const after = (label: string, word: (part: string) => string) => label.split(' ou ').map((part) => {
  const at = part.search(/ (de |do |da )/)
  return at < 0 ? `${part} ${word(part)}` : `${part.slice(0, at)} ${word(part)}${part.slice(at)}`
}).join(' ou ')

const SPOUSE = (s: Sex) => bySex(s, 'marido', 'esposa', 'cônjuge')

export const PT_BR: KinWords = {
  blood(up, down, s, half, _side, line = []) {
    if (down === 0) return anc(up, s)
    if (up === 0) return desc(down, s)
    if (up === down) {
      if (up === 1) return half ? either(s, 'meio-irmão', 'meia-irmã') : either(s, 'irmão', 'irmã')
      return cousin(up, s)
    }
    const gap = Math.abs(up - down)
    if (up > down) {
      if (down === 1) return gap === 1 ? either(s, 'tio', 'tia') : either(s, `tio-${anc(gap, 'M')}`, `tia-${anc(gap, 'F')}`)
      const through = line[gap] ?? 'U'
      return `${cousin(down, s)} ${through === 'F' ? `da ${anc(gap, 'F')}` : `do ${anc(gap, 'M')}`}`
    }
    if (up === 1) return gap === 1 ? either(s, 'sobrinho', 'sobrinha') : either(s, `sobrinho-${desc(gap, 'M')}`, `sobrinha-${desc(gap, 'F')}`)
    const through = line[2 * up] ?? 'U'
    return `${desc(gap, s)} ${de(cousin(up, through === 'F' ? 'F' : 'M'))}`
  },
  adopted: (label) => after(label, (part) => (feminine(part) ? 'adotiva' : 'adotivo')),
  foster: (label) => after(label, () => 'de criação'),
  stepKin: (label) => after(label, (part) => (feminine(part) ? 'postiça' : 'postiço')),
  spouse: SPOUSE,
  stepParent: (s) => either(s, 'padrasto', 'madrasta'),
  stepChild: (s) => either(s, 'enteado', 'enteada'),
  partnersChild: (s, partner) => `${desc(1, s)} ${de(SPOUSE(partner))}`,
  parentsPartner: (s, parent) => `${SPOUSE(s)} ${bySex(parent, 'do pai', 'da mãe', 'do pai ou da mãe')}`,
  inLawViaSpouse(key, _me, _spouse, s) {
    if (key === '1,0') return either(s, 'sogro', 'sogra')
    if (key === '1,1') return either(s, 'cunhado', 'cunhada')
    return null
  },
  inLawOfKin(key, s) {
    if (key === '0,1') return either(s, 'genro', 'nora')
    if (key === '1,1') return either(s, 'cunhado', 'cunhada')
    return null
  },
  spouseKin: (term, spouse) => `${term} ${de(SPOUSE(spouse))}`,
  kinSpouse: (term, s) => `${SPOUSE(s)} ${term.split(' ou ').map(de).join(' ou ')}`,
  your(label) {
    const mine = (w: string) => `${feminine(w) ? 'sua' : 'seu'} ${w}`
    // "esposa do primo": the possessive goes on the relative nearest to the reader, "a esposa do seu primo".
    const phrase = label.match(/^(.*?) (do |da )(.+)$/)
    if (phrase) {
      const [, head, link, tail] = phrase
      const named = head.split(' ou ').map((w) => `${feminine(w) ? 'a' : 'o'} ${w}`).join(' ou ')
      const owners = `${link}${tail}`.split(' ou ').map((w) => w.replace(/^do /, 'do seu ').replace(/^da /, 'da sua ')).join(' ou ')
      return `${named} ${owners}`
    }
    return label.split(' ou ').map(mine).join(' ou ')
  },
}
