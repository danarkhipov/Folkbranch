// Kinship terms are computed from links and sex; nothing like "son" or "father" is ever stored.
import type { Graph, Lang, ParentKind, Sex } from './types'
import { CA } from './kinship-ca'
import { DE } from './kinship-de'
import { ES } from './kinship-es'
import { FR } from './kinship-fr'
import { IT } from './kinship-it'
import { PL } from './kinship-pl'
import { PT_BR } from './kinship-pt'
import { UK } from './kinship-uk'
import type { KinWords, Side } from './kinship-words'

export interface Kin {
  /** Term for `to` as seen from `from`, e.g. "дед" (grandfather). */
  label: string
  /** Person ids from `from` to `to`. */
  path: string[]
  blood: boolean
  /** Why this person counts as a relative; see `RELATIVE_KINDS`. */
  kind: KinKind
  /** Blood relatives only: steps up to the nearest shared ancestor plus steps down (a sibling 2, a cousin 4). */
  degree?: number
}

/**
 * The one definition of "a relative": everyone this person is connected to by a birth parent, an adoption, a foster or
 * step relation or a marriage, at any distance. Only links by birth make blood relatives. A spouse of a blood relative
 * counts, as a relative by marriage, but is never counted among the blood relatives. Counts say which kind they count;
 * a total always names what it adds up.
 */
export const RELATIVE_KINDS = ['blood', 'adopted', 'foster', 'step', 'spouse', 'marriage'] as const
export type KinKind = (typeof RELATIVE_KINDS)[number]

/** The links a shared ancestor is looked for through, nearest tie first: the last link a tier adds names the relation. */
const TIERS = (['blood', 'adopted', 'foster', 'step'] as const).map((via, i, all) => ({ via, links: new Set<string>(all.slice(0, i + 1).map((k) => (k === 'blood' ? 'birth' : k))) }))
type Via = (typeof TIERS)[number]['via']
interface Shared { up: number; down: number; path: string[]; lca: string; via: Via }

export class Family {
  parents = new Map<string, string[]>()
  /** Parents by birth: only they make blood relatives, and only they fill a child's two places. */
  birthParents = new Map<string, string[]>()
  children = new Map<string, string[]>()
  spouses = new Map<string, string[]>()
  sex = new Map<string, Sex>()
  private links = new Map<string, ParentKind>()
  private tied: boolean

  constructor(g: Graph) {
    this.tied = g.parentChild.some((l) => l.kind !== 'birth')
    for (const p of g.persons) {
      this.sex.set(p.id, p.sex)
      this.parents.set(p.id, [])
      this.birthParents.set(p.id, [])
      this.children.set(p.id, [])
      this.spouses.set(p.id, [])
    }
    for (const l of g.parentChild) {
      this.parents.get(l.childId)?.push(l.parentId)
      if (l.kind === 'birth') this.birthParents.get(l.childId)?.push(l.parentId)
      this.children.get(l.parentId)?.push(l.childId)
      this.links.set(`${l.parentId}|${l.childId}`, l.kind)
    }
    for (const u of g.unions) {
      this.spouses.get(u.aId)?.push(u.bId)
      this.spouses.get(u.bId)?.push(u.aId)
    }
  }

  /** Every ancestor (and the person) with distance and one upward path, through the links of the kinds given (all by default). */
  ancestors(id: string, through?: ReadonlySet<string>) {
    const out = new Map<string, string[]>([[id, [id]]])
    let level = [id]
    while (level.length) {
      const next: string[] = []
      for (const cur of level)
        for (const p of this.parents.get(cur) ?? []) {
          if (out.has(p) || (through && !through.has(this.links.get(`${p}|${cur}`)!))) continue
          out.set(p, [...out.get(cur)!, p])
          next.push(p)
        }
      level = next
    }
    return out
  }

  private nearest(from: string, to: string, via: Via, through?: ReadonlySet<string>): Shared | null {
    const up = this.ancestors(from, through), down = this.ancestors(to, through)
    let best: Shared | null = null
    for (const [anc, pa] of up) {
      const pb = down.get(anc)
      if (!pb) continue
      const score = pa.length + pb.length
      if (!best || score < best.up + best.down + 2)
        best = { up: pa.length - 1, down: pb.length - 1, lca: anc, path: [...pa, ...pb.slice(0, -1).reverse()], via }
    }
    return best
  }

  /** The nearest shared ancestor, by birth if there is one at all, else by the closest tie that connects the two. */
  private shared(from: string, to: string): Shared | null {
    // Most families have births only, and most pairs share nobody: both are settled by one look through every link.
    const any = this.nearest(from, to, 'blood')
    if (!any || !this.tied) return any
    for (const { via, links } of TIERS) {
      const found = this.nearest(from, to, via, links)
      if (found) return found
    }
    return null
  }

  /** Through my father or my mother: the sex of my parent the path starts with; none for a descendant. */
  private sideOf(b: { up: number; path: string[] }): Side | undefined {
    if (b.up < 1) return undefined
    const first = this.sex.get(b.path[1])
    return first === 'M' ? 'paternal' : first === 'F' ? 'maternal' : undefined
  }

  /**
   * Siblings by birth are half-siblings only when they share one birth parent and the other one is known to differ:
   * each has another birth parent on record, or one's birth parent is only a step, foster or adoptive parent to the
   * other. With the second parent of one of them not recorded, that parent may well be the shared one.
   */
  private isHalf(a: string, b: string) {
    const pa = this.birthParents.get(a) ?? [], pb = this.birthParents.get(b) ?? []
    if (pa.filter((p) => pb.includes(p)).length !== 1) return false
    const tied = (child: string, theirs: string[]) => theirs.some((p) => this.parents.get(child)!.includes(p) && !this.birthParents.get(child)!.includes(p))
    return (pa.some((p) => !pb.includes(p)) && pb.some((p) => !pa.includes(p))) || tied(a, pb) || tied(b, pa)
  }

  /** The word for a relative reached through a shared ancestor, birth or not. A language answers '' for one it has no single word for; its `fallback` (or the English phrase) names them then. */
  private termFor(b: Shared, from: string, to: string, lang: Lang) {
    const T = WORDS[lang] ?? EN
    const s = this.sex.get(to) ?? 'U'
    const half = b.via === 'blood' && b.up === 1 && b.down === 1 && this.isHalf(from, to), side = this.sideOf(b)
    if (b.via === 'step' && b.up === 1 && b.down === 0) return T.stepParent(s)
    if (b.via === 'step' && b.up === 0 && b.down === 1) return T.stepChild(s)
    const word = T.blood(b.up, b.down, s, half, side, b.path.map((id) => this.sex.get(id) ?? 'U')) || (T.fallback ? T.fallback(b.up, b.down, s, side, half) : EN.blood(b.up, b.down, s, half, side))
    // Who was adopted: they, or someone between us on their side; else it was on mine.
    const theirSide = () => b.path.slice(b.up, -1).some((p, i) => this.links.get(`${p}|${b.path[b.up + i + 1]}`) === 'adopted')
    return b.via === 'adopted' ? T.adopted(word, s, theirSide()) : b.via === 'foster' ? T.foster(word, s) : b.via === 'step' ? T.stepKin(word, s, b.up, b.down) : word
  }

  /** Someone's two parents, by birth or adoption, are both on record. Otherwise the partner of the one may well be the other. */
  private bothKnown(id: string) {
    return (this.parents.get(id) ?? []).filter((p) => ['birth', 'adopted'].includes(this.links.get(`${p}|${id}`)!)).length >= 2
  }

  /** A step-brother or step-sister with no step link written: a child of the partner of my parent, and not of my parent, as far as is known of us both. */
  private stepSiblingPath(from: string, to: string) {
    const mine = this.parents.get(from) ?? []
    if (!this.bothKnown(from) || !this.bothKnown(to)) return null
    for (const p of mine)
      for (const partner of this.spouses.get(p) ?? [])
        if (!mine.includes(partner) && (this.parents.get(to) ?? []).includes(partner)) return [from, p, partner, to]
    return null
  }

  relation(from: string, to: string, lang: Lang = 'ru'): Kin | null {
    if (from === to) return null
    const T = WORDS[lang] ?? EN
    const s = this.sex.get(to) ?? 'U'
    const b = this.shared(from, to)
    const near = (): Kin => ({ label: this.termFor(b!, from, to, lang), path: b!.path, blood: b!.via === 'blood', kind: b!.via, degree: b!.up + b!.down })
    if (b?.via === 'blood') return near()
    const spouses = this.spouses.get(from) ?? []
    // A marriage is the closer tie than one through an adoptive, foster or step parent.
    if (spouses.includes(to)) return { label: T.spouse(s), path: [from, to], blood: false, kind: 'spouse' }
    if (b) return near()

    // A parent's spouse who is not a parent: stepparent. A spouse's child: stepchild.
    // Only when the other parent is on record as someone else: with one parent on record, the partner may well be the other parent.
    const mine = this.parents.get(from) ?? []
    for (const p of mine)
      if ((this.spouses.get(p) ?? []).includes(to)) return { label: this.bothKnown(from) ? T.stepParent(s) : T.parentsPartner(s, this.sex.get(p) ?? 'U'), path: [from, p, to], blood: false, kind: 'step' }
    for (const sp of spouses) {
      const theirs = this.parents.get(to) ?? []
      if (theirs.includes(sp)) return { label: this.bothKnown(to) ? T.stepChild(s) : T.partnersChild(s, this.sex.get(sp) ?? 'U'), path: [from, sp, to], blood: false, kind: 'step' }
    }
    const step = this.stepSiblingPath(from, to)
    if (step) return { label: T.stepKin(T.blood(1, 1, s, false), s, 1, 1), path: step, blood: false, kind: 'step' }

    // Through my spouse: their parents and siblings. Step and foster ties keep their own word ("wife's stepfather").
    const inLawWord = (v: Shared) => v.via === 'blood' || v.via === 'adopted'
    for (const sp of spouses) {
      const via = this.shared(sp, to)
      if (!via) continue
      const named = inLawWord(via) ? T.inLawViaSpouse(`${via.up},${via.down}`, this.sex.get(from) ?? 'U', this.sex.get(sp) ?? 'U', s) : null
      return { label: named ?? T.spouseKin(this.termFor(via, sp, to, lang), this.sex.get(sp) ?? 'U'), path: [from, ...via.path], blood: false, kind: 'marriage' }
    }
    // Through the other person's spouse: my child's or sibling's spouse.
    for (const sp of this.spouses.get(to) ?? []) {
      const via = this.shared(from, sp)
      if (!via) continue
      const named = inLawWord(via) ? T.inLawOfKin(`${via.up},${via.down}`, s, this.sex.get(sp) ?? 'U') : null
      return { label: named ?? T.kinSpouse(this.termFor(via, from, sp, lang), s, this.sex.get(sp) ?? 'U'), path: [...via.path, to], blood: false, kind: 'marriage' }
    }
    return null
  }

  /** Terms for everyone relative to one person. */
  relatives(from: string, lang: Lang = 'ru') {
    const out = new Map<string, Kin>()
    for (const id of this.parents.keys()) {
      const k = this.relation(from, id, lang)
      if (k) out.set(id, k)
    }
    return out
  }
}

const g = (s: Sex, m: string, f: string, n = `${m}/${f}`) => (s === 'M' ? m : s === 'F' ? f : n)
const ordinal = ['', '', 'двоюродн', 'троюродн', 'четвероюродн', 'пятиюродн', 'шестиюродн', 'семиюродн', 'восьмиюродн']
const degree = (n: number, s: Sex) => {
  const stem = ordinal[n] ?? `${n}-юродн`
  return stem + g(s, 'ый', 'ая', 'ый')
}
const pra = (n: number) => 'пра'.repeat(Math.max(0, n))

const GENITIVE: Record<string, string> = { отец: 'отца', мать: 'матери', дочь: 'дочери', ребёнок: 'ребёнка' }
/** Kin terms are a closed vocabulary, so these endings cover all of them. */
const genitiveWord = (w: string) => GENITIVE[w] ?? (
  /ый$/.test(w) ? w.replace(/ый$/, 'ого')
    : /ой$/.test(w) ? w.replace(/ой$/, 'ого')
    : /ая$/.test(w) ? w.replace(/ая$/, 'ой')
    : /[кгхжчшщ]а$/.test(w) || /я$/.test(w) ? w.slice(0, -1) + 'и'
    : /а$/.test(w) ? w.slice(0, -1) + 'ы'
    : /ь$/.test(w) ? w.slice(0, -1) + 'я'
    : w + 'а')
export const genitive = (term: string) => term.split(/([ /])/).map((w) => (/^[ /]$/.test(w) ? w : genitiveWord(w))).join('')

const RU: KinWords = {
  blood(up: number, down: number, s: Sex, half: boolean, side?: Side): string {
    if (down === 0) {
      if (up === 1) return g(s, 'отец', 'мать', 'родитель')
      if (up === 2) return g(s, 'дед', 'бабушка', 'дед/бабушка')
      return pra(up - 2) + g(s, 'дед', 'бабушка', 'дед/бабушка')
    }
    if (up === 0) {
      if (down === 1) return g(s, 'сын', 'дочь', 'ребёнок')
      return pra(down - 2) + g(s, 'внук', 'внучка', 'внук/внучка')
    }
    if (up === down) {
      const base = g(s, 'брат', 'сестра')
      // "Сводный" is a step-sibling; one shared parent is named by which of them it is.
      if (up === 1 && half) {
        const [m, f] = side === 'paternal' ? ['единокровный', 'единокровная'] : side === 'maternal' ? ['единоутробный', 'единоутробная'] : ['неполнородный', 'неполнородная']
        return `${g(s, m, f, m)} ${base}`
      }
      if (up === 1) return base
      return `${degree(up, s)} ${base}`
    }
    if (up > down) {
      // Aunt/uncle line: the other person is older by generations.
      const gen = up - down
      if (gen === 1) return (down === 1 ? '' : `${degree(down, s)} `) + g(s, 'дядя', 'тётя')
      return `${degree(down + 1, s)} ${pra(gen - 2)}${g(s, 'дед', 'бабушка', 'дед/бабушка')}`
    }
    const gen = down - up
    if (gen === 1) return (up === 1 ? '' : `${degree(up, s)} `) + g(s, 'племянник', 'племянница')
    const prefix = up > 1 ? `${degree(up, s)} ` : ''
    return `${prefix}${pra(gen - 2)}внучат${g(s, 'ый', 'ая', 'ый')} ${g(s, 'племянник', 'племянница')}`
  },
  adopted: (label: string, s: Sex) => `${g(s, 'приёмный', 'приёмная', 'приёмный')} ${label}`,
  foster: (label: string, s: Sex) => `${g(s, 'приёмный', 'приёмная', 'приёмный')} ${label}`,
  stepKin: (label: string, s: Sex, up: number, down: number) => `${up === 1 && down === 1 ? g(s, 'сводный', 'сводная', 'сводный') : g(s, 'неродной', 'неродная', 'неродной')} ${label}`,
  spouse: (s: Sex) => g(s, 'муж', 'жена', 'супруг'),
  stepParent: (s: Sex) => g(s, 'отчим', 'мачеха'),
  stepChild: (s: Sex) => g(s, 'пасынок', 'падчерица'),
  // The other parent is not on record, so no one is called a step-relative.
  partnersChild: (s: Sex, partner: Sex) => `${g(s, 'сын', 'дочь', 'ребёнок')} ${partner === 'M' ? 'мужа' : partner === 'F' ? 'жены' : 'супруга'}`,
  parentsPartner: (s: Sex, parent: Sex) => `${g(s, 'муж', 'жена', 'супруг')} ${parent === 'F' ? 'матери' : parent === 'M' ? 'отца' : 'родителя'}`,
  inLawViaSpouse(key: string, _me: Sex, spouse: Sex, s: Sex) {
    if (key === '1,0') return spouse === 'M' ? g(s, 'свёкор', 'свекровь') : g(s, 'тесть', 'тёща')
    if (key === '1,1') return spouse === 'M' ? g(s, 'деверь', 'золовка') : g(s, 'шурин', 'свояченица')
    return null
  },
  inLawOfKin(key: string, s: Sex) {
    if (key === '0,1') return g(s, 'зять', 'невестка')
    if (key === '1,1') return g(s, 'зять', 'невестка')
    return null
  },
  spouseKin: (term: string, spouse: Sex) => `${term} ${g(spouse, 'мужа', 'жены', 'супруга')}`,
  kinSpouse: (term: string, s: Sex) => `${g(s, 'муж', 'жена', 'супруг')} ${genitive(term)}`,
  your: (label: string, s: Sex) => (/^(муж|жена|супруг) /.test(label) ? label : `${s === 'F' ? 'ваша' : 'ваш'} ${label}`),
}

const pick = (s: Sex, m: string, f: string, n: string) => (s === 'M' ? m : s === 'F' ? f : n)
const EN: KinWords = {
  blood(up: number, down: number, s: Sex, half: boolean): string {
    const greats = (n: number) => (n > 0 ? 'great-'.repeat(n) : '')
    if (down === 0) return up === 1 ? pick(s, 'father', 'mother', 'parent') : greats(up - 2) + pick(s, 'grandfather', 'grandmother', 'grandparent')
    if (up === 0) return down === 1 ? pick(s, 'son', 'daughter', 'child') : greats(down - 2) + pick(s, 'grandson', 'granddaughter', 'grandchild')
    if (up === 1 && down === 1) return (half ? 'half-' : '') + pick(s, 'brother', 'sister', 'sibling')
    if (down === 1) return greats(up - 2) + pick(s, 'uncle', 'aunt', 'uncle/aunt')
    if (up === 1) return greats(down - 2) + pick(s, 'nephew', 'niece', 'nephew/niece')
    const deg = Math.min(up, down) - 1, removed = Math.abs(up - down)
    const ords = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth']
    return `${ords[deg] ?? `${deg}th`} cousin${removed ? ` ${removed === 1 ? 'once' : removed === 2 ? 'twice' : `${removed} times`} removed` : ''}`
  },
  // An adoptive mother has an adopted son.
  adopted: (label: string, _s: Sex, theirs?: boolean) => `${theirs ? 'adopted' : 'adoptive'} ${label}`,
  foster: (label: string) => `foster ${label}`,
  stepKin: (label: string, _s: Sex, up: number, down: number) => `step${up === 1 && down === 1 ? '' : '-'}${label}`,
  spouse: (s: Sex) => pick(s, 'husband', 'wife', 'spouse'),
  stepParent: (s: Sex) => pick(s, 'stepfather', 'stepmother', 'stepparent'),
  stepChild: (s: Sex) => pick(s, 'stepson', 'stepdaughter', 'stepchild'),
  partnersChild: (s: Sex, partner: Sex) => `${partner === 'M' ? "husband's" : partner === 'F' ? "wife's" : "spouse's"} ${pick(s, 'son', 'daughter', 'child')}`,
  parentsPartner: (s: Sex, parent: Sex) => `${parent === 'F' ? "mother's" : parent === 'M' ? "father's" : "parent's"} ${pick(s, 'husband', 'wife', 'partner')}`,
  inLawViaSpouse(key: string, _me: Sex, _sp: Sex, s: Sex) {
    if (key === '1,0') return pick(s, 'father-in-law', 'mother-in-law', 'parent-in-law')
    if (key === '1,1') return pick(s, 'brother-in-law', 'sister-in-law', 'sibling-in-law')
    return null
  },
  inLawOfKin(key: string, s: Sex) {
    if (key === '0,1') return pick(s, 'son-in-law', 'daughter-in-law', 'child-in-law')
    if (key === '1,1') return pick(s, 'brother-in-law', 'sister-in-law', 'sibling-in-law')
    return null
  },
  spouseKin: (term: string, spouse: Sex) => `${pick(spouse, "husband's", "wife's", "spouse's")} ${term}`,
  kinSpouse: (term: string, s: Sex) => `${term}'s ${pick(s, 'husband', 'wife', 'spouse')}`,
  your: (label: string) => `your ${label}`,
}

/**
 * The words each language has for relatives. A language not listed names relatives in English until its own table is added here:
 * fill in a `KinWords` (lib/kinship-words.ts), with the side-specific uncle and aunt where the language has them.
 */
export const KINSHIP_WORDS: Partial<Record<Lang, KinWords | null>> = { ru: RU, en: EN, es: ES, ca: CA, de: DE, fr: FR, it: IT, pl: PL, 'pt-BR': PT_BR, uk: UK }
const WORDS = KINSHIP_WORDS

/** "ваш прадед" / "ваша бабушка" / "your great-grandfather". */
export const yourTerm = (label: string, sex: Sex, lang: Lang) => (WORDS[lang] ?? EN).your(label, sex)
