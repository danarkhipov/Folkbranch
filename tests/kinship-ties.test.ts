// Step, foster, adopted and half relatives, in every language with words of its own: only birth makes blood. Invented people only.
import { describe, expect, it } from 'vitest'
import { Family, genitive } from '../lib/kinship'
import type { Graph, Lang, Sex } from '../lib/types'

const sexes: Record<string, Sex> = { me: 'M', mum: 'F', dad: 'M', step: 'M', stepSis: 'F', stepGran: 'M', halfByMum: 'F', halfByDad: 'M', ex: 'F', fosterMum: 'F', fosterKid: 'F', adoptBro: 'M', adoptSis: 'F', adoptMum: 'F', wife: 'F', wifeStep: 'M', wifeMum: 'F' }
const links: [string, string, string?][] = [
  ['mum', 'me'], ['dad', 'me'], ['step', 'me', 'step'], ['step', 'stepSis'], ['stepGran', 'step'],
  ['mum', 'halfByMum'], ['step', 'halfByMum'], ['dad', 'halfByDad'], ['ex', 'halfByDad'],
  ['fosterMum', 'me', 'foster'], ['fosterMum', 'fosterKid'],
  ['adoptMum', 'adoptBro'], ['adoptMum', 'adoptSis', 'adopted'],
  ['wifeMum', 'wife'], ['wifeStep', 'wife', 'step'],
]
const graph = {
  persons: Object.entries(sexes).map(([id, sex]) => ({ id, sex })),
  parentChild: links.map(([parentId, childId, kind = 'birth'], i) => ({ id: `${i}`, parentId, childId, kind })),
  unions: [['mum', 'step'], ['me', 'wife'], ['wifeMum', 'wifeStep']].map(([aId, bId], i) => ({ id: `u${i}`, aId, bId })),
} as unknown as Graph
const family = new Family(graph)
const call = (from: string, to: string) => (['en', 'ru', 'es', 'ca'] as Lang[]).map((lang) => family.relation(from, to, lang)?.label ?? '')
const kindOf = (from: string, to: string) => { const k = family.relation(from, to, 'en'); return k ? `${k.kind}${k.blood ? ' by blood' : ''}` : '' }

// from, to, English, Russian, Spanish, Catalan, how related
const TABLE: [string, string, string, string, string, string, string][] = [
  ['me', 'step', 'stepfather', 'отчим', 'padrastro', 'padrastre', 'step'],
  ['me', 'stepSis', 'stepsister', 'сводная сестра', 'hermanastra', 'germanastra', 'step'],
  ['me', 'stepGran', 'step-grandfather', 'неродной дед', 'abuelo político', 'avi polític', 'step'],
  ['me', 'fosterMum', 'foster mother', 'приёмная мать', 'madre de acogida', 'mare d\'acollida', 'foster'],
  ['me', 'fosterKid', 'foster sister', 'приёмная сестра', 'hermana de acogida', 'germana d\'acollida', 'foster'],
  ['me', 'halfByMum', 'half-sister', 'единоутробная сестра', 'media hermana', 'germanastra', 'blood by blood'],
  ['me', 'halfByDad', 'half-brother', 'единокровный брат', 'medio hermano', 'germanastre', 'blood by blood'],
  // One word for both directions in Russian, Spanish and Catalan; two in English.
  ['adoptBro', 'adoptSis', 'adopted sister', 'приёмная сестра', 'hermana adoptiva', 'germana adoptiva', 'adopted'],
  ['adoptSis', 'adoptBro', 'adoptive brother', 'приёмный брат', 'hermano adoptivo', 'germà adoptiu', 'adopted'],
  ['adoptMum', 'adoptSis', 'adopted daughter', 'приёмная дочь', 'hija adoptiva', 'filla adoptiva', 'adopted'],
  ['adoptSis', 'adoptMum', 'adoptive mother', 'приёмная мать', 'madre adoptiva', 'mare adoptiva', 'adopted'],
  ['wife', 'wifeStep', 'stepfather', 'отчим', 'padrastro', 'padrastre', 'step'],
  ['me', 'wifeStep', "wife's stepfather", 'отчим жены', 'padrastro de la esposa', "padrastre de l'esposa", 'marriage'],
]

describe('relatives not all by birth', () => {
  it.each(TABLE)('%s calls %s', (from, to, en, ru, es, ca, kind) => expect([...call(from, to), kindOf(from, to)]).toEqual([en, ru, es, ca, kind]))
  it('a step-sister needs no step link: the child of my mother\'s partner, when both parents of both of us are on record', () => {
    const of = (links: [string, string, string?][]) => new Family({
      persons: ['me', 'mum', 'dad', 'partner', 'hers', 'ex', 'guest'].map((id) => ({ id, sex: ['mum', 'hers', 'ex'].includes(id) ? 'F' : 'M' })),
      parentChild: links.map(([parentId, childId, kind = 'birth'], i) => ({ id: `${i}`, parentId, childId, kind })),
      unions: [{ id: 'u', aId: 'mum', bId: 'partner' }],
    } as unknown as Graph)
    const both = of([['mum', 'me'], ['dad', 'me'], ['partner', 'hers'], ['ex', 'hers']])
    expect(both.relation('me', 'hers', 'en')).toMatchObject({ label: 'stepsister', kind: 'step', blood: false })
    expect(both.relation('hers', 'me', 'en')).toMatchObject({ label: 'stepbrother', kind: 'step', blood: false })
    // The parent nobody wrote down may be the very partner: then we are half-siblings. Nothing is said, whoever is asked about.
    for (const links of [[['mum', 'me'], ['dad', 'me'], ['partner', 'hers']], [['mum', 'me'], ['partner', 'hers'], ['ex', 'hers']], [['mum', 'me'], ['partner', 'hers']]] as [string, string][][])
      expect([of(links).relation('me', 'hers', 'en'), of(links).relation('hers', 'me', 'en')]).toEqual([null, null])
    // Someone who only fostered me is not my other parent: that one is still unknown.
    const fostered = of([['mum', 'me'], ['guest', 'me', 'foster'], ['partner', 'hers'], ['ex', 'hers']])
    expect([fostered.relation('me', 'hers', 'en'), fostered.relation('hers', 'me', 'en')]).toEqual([null, null])
    expect(fostered.relation('me', 'partner', 'en')?.label).toBe("mother's husband")
    expect(fostered.relation('partner', 'me', 'en')?.label).toBe("wife's son")
    expect(genitive('неродной дед')).toBe('неродного деда')
  })
})
