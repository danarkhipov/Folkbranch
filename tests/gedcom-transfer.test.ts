// What must survive moving a tree out to another program and back: every stored date, every set of parents, a civil
// union, names in any encoding. And what a crafted or damaged file must not do: stall the reader. Invented people only.
import { describe, expect, it } from 'vitest'
import { fromGedDate, parseGedcom, toGedDate, unreadTags, writeGedcom } from '../lib/gedcom'
import { decodeText } from '../lib/gedcom-encoding'
import { unreadSummary } from '../lib/gedcom-unread'
import { findLoops } from '../lib/ancestry-loops'
import { parseXml } from '../lib/gramps'
import type { Graph, Person } from '../lib/types'

const person = (id: string, over: Partial<Person> = {}): Person => ({ id, givenName: id, surname: 'Тестов', maidenName: '', patronymic: '', otherNames: '', sex: 'U', birthDate: '', birthYear: null, birthPlace: '', deathDate: '', deathYear: null, deathPlace: '', living: false, certainty: 'family', avatarMediaId: null, avatarCrop: null, updatedAt: 0, tags: [], facts: [], sources: [], claims: [], ...over })
const graphOf = (persons: Person[], parentChild: [string, string, string][] = [], unions: Record<string, unknown>[] = []) =>
  ({ persons, parentChild: parentChild.map(([parentId, childId, kind], i) => ({ id: `l${i}`, parentId, childId, kind })), unions }) as unknown as Graph

describe('every stored date is a GEDCOM date and comes back the same', () => {
  const CALENDAR = /^((ABT|BEF|AFT) )?((\d{1,2} )?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) )?\d{3,4}$/
  const valid = (v: string) => /^\(.*\)$/.test(v) || CALENDAR.test(v) || (/^BET .+ AND .+$/.test(v) && v.slice(4).split(' AND ').every((x) => CALENDAR.test(x)))

  it.each([
    ['1890-03-12', '12 MAR 1890'], ['1890-03', 'MAR 1890'], ['1890', '1890'], ['950', '950'],
    ['~1890-03-12', 'ABT 12 MAR 1890'], ['~1890-03', 'ABT MAR 1890'], ['~1890', 'ABT 1890'], ['<1890-03-12', 'BEF 12 MAR 1890'], ['>1890-03', 'AFT MAR 1890'],
    ['1941–1944', 'BET 1941 AND 1944'], ['1941-06-22–1945-05-09', 'BET 22 JUN 1941 AND 9 MAY 1945'],
  ])('%s', (stored, ged) => {
    expect(toGedDate(stored)).toBe(ged)
    expect(fromGedDate(ged)).toBe(stored)
  })

  it.each(['1883 или 1886', 'весна 1900', 'около 1890', '~1890-03-12–~1895', '1890-02-30', '(вероятно) 1900', '?', 'abt spring'])('free or inexact text %s stays as written', (stored) => {
    expect(valid(toGedDate(stored))).toBe(true)
    expect(fromGedDate(toGedDate(stored))).toBe(stored)
  })

  it('reads the older day-first forms, and the other ways a range is typed, as the same date', () => {
    expect(fromGedDate(toGedDate('12.03.1890'))).toBe('1890-03-12')
    expect(fromGedDate(toGedDate('~03.1890'))).toBe('~1890-03')
    expect(toGedDate('1941-1944')).toBe('BET 1941 AND 1944')
    expect(toGedDate('1890-03-12 – 1890-04')).toBe('BET 12 MAR 1890 AND APR 1890')
  })

  it.each(['5.5.1', '7.0'] as const)('a whole file keeps them, GEDCOM %s', (version) => {
    const dates = { birthDate: '1890-03-12', deathDate: 'весна 1950' }
    const facts = [{ kind: 'Служба', date: '~1915', place: '', note: 'Флот', source: '' }]
    const markers = [{ id: 'm', kind: 'patriarch', from: '1910-05', to: 'до войны' }]
    const out = writeGedcom(graphOf([person('a', { ...dates, facts, markers }), person('b')], [], [{ id: 'u', aId: 'a', bId: 'b', kind: 'marriage', startDate: '1915-06-01', endDate: 'после пожара', place: '' }]), { hideLiving: false, source: 't', version })
    // 7.0 has no text inside a date: the words go under it.
    if (version === '7.0') expect(out).toContain('2 DATE\n3 PHRASE весна 1950')
    const g = parseGedcom(out)
    expect(g.persons[0]).toMatchObject(dates)
    expect(g.persons[0].facts[0].date).toBe('~1915')
    expect(g.persons[0].markers[0]).toMatchObject({ from: '1910-05', to: 'до войны' })
    expect(g.families[0]).toMatchObject({ date: '1915-06-01', end: 'после пожара' })
  })

  it('does not recurse or slow down on a date made of junk', () => {
    const junk = 'FROM '.repeat(200_000) + '1900'
    expect(fromGedDate(junk)).toBe(junk)
    expect(() => toGedDate('1–'.repeat(100_000))).not.toThrow()
    expect(() => parseGedcom(`0 HEAD\n0 @I1@ INDI\n1 NAME А /Б/\n1 _GENOGRAM x\n2 DATE FROM ${' '.repeat(200_000)}x`)).not.toThrow()
  })
})

describe('every set of parents is exported', () => {
  const people = ['Мать', 'Отец', 'Приёмная', 'Приёмный', 'Опекун', 'Отчим', 'Ребёнок'].map((id) => person(id, { sex: ['Мать', 'Приёмная'].includes(id) ? 'F' : 'M' }))
  const links: [string, string, string][] = [['Мать', 'Ребёнок', 'birth'], ['Отец', 'Ребёнок', 'birth'], ['Приёмная', 'Ребёнок', 'adopted'], ['Приёмный', 'Ребёнок', 'adopted'], ['Опекун', 'Ребёнок', 'foster'], ['Отчим', 'Ребёнок', 'step']]
  const back = (text: string) => {
    const g = parseGedcom(text)
    const name = (xref?: string) => g.persons.find((p) => p.xref === xref)?.givenName
    return g.families.flatMap((f) => f.children.flatMap((c) => [f.husb, f.wife].flatMap((p) => (p ? [[name(p), name(c.xref), c.adopted ? 'adopted' : c.foster ? 'foster' : c.step ? 'step' : 'birth']] : []))))
  }

  it.each(['5.5.1', '7.0'] as const)('birth, adoptive, foster and step, GEDCOM %s', (version) => {
    const out = writeGedcom(graphOf(people, links), { hideLiving: false, source: 't', version })
    expect(back(out).sort()).toEqual([...links].sort())
  })

  it('a birth mother and an adoptive father do not both become adoptive', () => {
    const two: [string, string, string][] = [['Мать', 'Ребёнок', 'birth'], ['Приёмный', 'Ребёнок', 'adopted']]
    const out = writeGedcom(graphOf(people, two, [{ id: 'u', aId: 'Мать', bId: 'Приёмный', kind: 'marriage', startDate: '', endDate: '' }]), { hideLiving: false, source: 't' })
    expect(back(out).sort()).toEqual([...two].sort())
    // A mother on her own is written as a wife.
    expect(out).toMatch(/1 WIFE @I1@\n1 CHIL/)
  })

  it('does not go through every family for every person', () => {
    const many = Array.from({ length: 45_000 }, (_, i) => person(`p${i}`))
    const unions = Array.from({ length: 22_000 }, (_, i) => ({ id: `u${i}`, aId: `p${2 * i}`, bId: `p${2 * i + 1}`, kind: 'marriage', startDate: '', endDate: '' }))
    const started = performance.now()
    writeGedcom(graphOf(many, [], unions), { hideLiving: false, source: 't' })
    expect(performance.now() - started).toBeLessThan(4000)
  }, 60_000)
})

describe('a civil union', () => {
  const union = { id: 'u', aId: 'a', bId: 'b', kind: 'civil', startDate: '2015-06-01', endDate: '', place: 'Пермь' }
  it('keeps its kind, date and place', () => {
    const g = parseGedcom(writeGedcom(graphOf([person('a'), person('b')], [], [union]), { hideLiving: false, source: 't' }))
    expect(g.families[0]).toMatchObject({ kind: 'civil', date: '2015-06-01', place: 'Пермь' })
  })
  it('says nothing about when and where if a spouse is hidden', () => {
    const out = writeGedcom(graphOf([person('a', { living: true }), person('b')], [], [union]), { hideLiving: true, source: 't' })
    expect(out).not.toMatch(/2015|Пермь/)
    expect(parseGedcom(out).families[0].kind).toBe('civil')
  })
})

/** windows-1251: the Cyrillic block sits at 0xC0–0xFF, "Ё" and "ё" apart. */
const cp1251 = (s: string) => Uint8Array.from(s, (c) => { const n = c.charCodeAt(0); return n < 0x80 ? n : c === 'Ё' ? 0xa8 : c === 'ё' ? 0xb8 : n - 0x410 + 0xc0 })
const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
const file = (char: string, ...names: string[]) => `0 HEAD\n1 CHAR ${char}\n${names.map((n, i) => `0 @I${i}@ INDI\n1 NAME ${n}\n`).join('')}0 TRLR\n`
const namesIn = (text: string) => parseGedcom(text).persons.map((p) => `${p.givenName} ${p.surname}`)

describe('the encoding of a file', () => {
  const russian = ['Пётр /Выдуманный/', 'Анна /Придуманная/']
  const western = ['José /Muñoz/', 'Günter /Müller/']

  it.each(['ANSI', 'WINDOWS-1251', 'ASCII', 'IBMPC'])('Russian in windows-1251 named %s', (char) => {
    const read = decodeText(cp1251(file(char, ...russian)))
    expect(read.encoding).toBe('windows-1251')
    expect(namesIn(read.text)).toEqual(['Пётр Выдуманный', 'Анна Придуманная'])
    expect(read.sure).toBe(char === 'ANSI' || char === 'WINDOWS-1251')
  })

  it('Western names in windows-1252', () => {
    const read = decodeText(latin1(file('ANSI', ...western)))
    expect(read).toMatchObject({ encoding: 'windows-1252', sure: true })
    expect(namesIn(read.text)).toEqual(['José Muñoz', 'Günter Müller'])
  })

  it('ANSEL, where a mark comes before its letter', () => {
    const bytes = latin1(file('ANSEL', 'Jos\xe2e /Mu\xe4noz/', 'Micha\xb1 /\xa1uka\xe2s/'))
    const read = decodeText(bytes)
    expect(read).toMatchObject({ encoding: 'ansel', sure: true })
    expect(namesIn(read.text)).toEqual(['José Muñoz', 'Michał Łukaś'])
  })

  it('a file that says ANSEL and is windows-1252 is not taken at its word', () => {
    const read = decodeText(latin1(file('ANSEL', ...western)))
    expect(read.sure).toBe(false)
    expect(namesIn(read.text)).toEqual(['José Muñoz', 'Günter Müller'])
  })

  it('UTF-16 with a mark, either way round, and plain UTF-8', () => {
    const text = file('UNICODE', ...russian)
    const le = Buffer.from('﻿' + text, 'utf16le')
    for (const bytes of [le, Buffer.from(le).swap16(), Buffer.from(text, 'utf8'), Buffer.from('﻿' + text, 'utf8')]) {
      const read = decodeText(bytes)
      expect(read.sure).toBe(true)
      expect(namesIn(read.text)).toEqual(['Пётр Выдуманный', 'Анна Придуманная'])
    }
  })

  it('asks when the letters do not settle it, and reads what the person chooses', () => {
    // Polish in windows-1250 looks like windows-1252 with signs in the middle of words.
    const polish = latin1(file('ANSI', 'Ma\xb3gorzata /Wi\x9cniewska/', 'Ren\xe9 /Test/'))
    expect(decodeText(polish).sure).toBe(false)
    expect(namesIn(decodeText(polish, 'windows-1250').text)[0]).toBe('Małgorzata Wiśniewska')
    // One lone accented letter between spaces is no evidence at all.
    expect(decodeText(latin1(file('ANSI', '\xc9 /X/'))).sure).toBe(false)
  })

  it('a UTF-8 file with one letter cut in two stays UTF-8, and says it is not certain', () => {
    const bytes = [...Buffer.from(file('UTF-8', ...russian))]
    bytes.splice(bytes.lastIndexOf(0xd0) + 1, 1)
    expect(decodeText(Uint8Array.from(bytes))).toMatchObject({ encoding: 'utf-8', sure: false })
  })
})

describe('what a file holds that will not come across', () => {
  const lossy = `0 HEAD
0 @I1@ INDI
1 NAME Анна /Лес/
2 NPFX Dr.
2 NSFX Jr.
1 NAME Анна /Бор/
2 TYPE married
1 SEX X
1 BIRT
2 DATE 1900
2 NOTE дома
1 BIRT
2 DATE 1901
1 DEAT
2 CAUS тиф
2 AGE 40
1 RESI
2 ADDR ул. Выдуманная
2 SOUR @S1@
3 PAGE л. 1
1 PHON 000
0 @F1@ FAM
1 HUSB @I1@
1 NOTE о семье
1 CENS
1 ENGA
0 @S1@ SOUR
1 TITL Книга
1 AUTH Архив
0 @R1@ REPO
1 NAME Архив
1 ADDR где-то`

  it('names each, at any depth', () => {
    expect(unreadTags(lossy).map((u) => u.tag).sort()).toEqual(['BIRT', 'BIRT.NOTE', 'DEAT.AGE', 'DEAT.CAUS', 'FAM.CENS', 'FAM.ENGA', 'FAM.NOTE', 'NAME.NPFX', 'NAME.NSFX', 'NAME.TYPE', 'PHON', 'REPO.ADDR', 'RESI.ADDR', 'RESI.SOUR.PAGE', 'SEX X', 'SOUR.AUTH'])
  })
  it('gives every one of them words a person reads', () => {
    expect(unreadSummary(unreadTags(lossy)).filter((u) => !u.words)).toEqual([])
  })
})

describe('parent links that would make someone their own ancestor', () => {
  const link = (parent: string, child: string) => ({ parent, child })
  it('leaves out the one that closes the loop, and says through whom', () => {
    expect(findLoops([link('a', 'b'), link('b', 'c'), link('c', 'a'), link('c', 'd'), link('d', 'd')])).toEqual([
      { parent: 'c', child: 'a', through: ['a', 'b', 'c'] }, { parent: 'd', child: 'd', through: ['d'] },
    ])
  })
  it('counts the links already in the archive, and never drops one of those', () => {
    expect(findLoops([link('b', 'a'), link('a', 'c')], [link('a', 'b')])).toEqual([{ parent: 'b', child: 'a', through: ['a', 'b'] }])
  })
  it('handles a very long line without running out of stack', () => {
    const chain = Array.from({ length: 50_000 }, (_, i) => link(`p${i}`, `p${i + 1}`))
    expect(findLoops(chain)).toEqual([])
  })
})

describe('the Gramps reader takes one pass', () => {
  it.each(['<', '<!--', '<![CDATA[', '<?', '<a x="', '<a x ', '&', '<a></'])('a long run of %s', (junk) => {
    const started = performance.now()
    parseXml(junk.repeat(Math.ceil(200_000 / junk.length)))
    parseXml(`<a ${'b'.repeat(200_000)}>`)
    parseXml(`<a ${' '.repeat(200_000)}>`)
    expect(performance.now() - started).toBeLessThan(1500)
  })
  it('still reads elements, attributes, comments, CDATA and entities', () => {
    const [db] = parseXml('<?xml version="1.0"?><!DOCTYPE database><!-- <no> --><g:database a=\'1 > 0\' b="&amp;&#x41;"><x/>t<![CDATA[<y>]]></g:database>').children
    expect(db).toMatchObject({ name: 'database', attrs: { a: '1 > 0', b: '&A' }, text: 't<y>' })
    expect(db.children.map((c) => c.name)).toEqual(['x'])
  })
  it('does not run out of stack on deep nesting or a huge entity', () => {
    expect(() => parseXml('<a>'.repeat(100_000) + '&#99999999;' + '</a>'.repeat(100_000))).not.toThrow()
  })
})
