import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { checkFamily, summarize } from './support/demo-family-check'
import { span, type Problem, type Severity } from './support/demo-family-check/model'
import { TEXTS } from '../lib/demo-data/demo-text'
import { mentionLabel } from '../lib/demo'
import type { DemoFamilyData, FactKind, FactRow, Lang, PersonNames, PersonRow, PhotoRow, PlaceRow, UnionRow } from '../lib/demo-data/demo-family-types'

// A tiny family, valid in both languages: every rule's good case is this family unchanged.
const place = (key: string, kind: PlaceRow['kind'], parent: string, ru: string, en: string): PlaceRow => ({
  key, kind, parent, names: { ru: { name: ru, lat: null, lon: null }, en: { name: en, lat: null, lon: null } },
})

const person = (key: string, sex: 'M' | 'F', birth: string, death: string, where: string, ru: PersonNames, en: PersonNames, links: { father?: string; mother?: string } = {}): PersonRow => ({
  key, sex, birth, death, birthPlace: where, deathPlace: death ? where : '', ...links,
  parentKind: 'birth', certainty: 'family', names: { ru, en },
})

const union = (a: string, b: string, date: string, place: string, endDate = '', endKind: UnionRow['endKind'] = ''): UnionRow => ({
  a, b, kind: 'marriage', date, place, endDate, endKind,
})

const fact = (who: string, kind: FactKind, date: string, where: string, ru: string, en: string): FactRow => ({
  person: who, kind, date, place: where, note: { ru, en },
})

/** Ann had a first marriage, to a man who divorced her in 1921; she married iva in 1922. */
const withFormerHusband = (f: DemoFamilyData): DemoFamilyData => ({
  ...f,
  people: [...f.people, person('exh', 'M', '1890', '1960', 'ysl', { given: 'Павел', patronymic: 'Петрович', surname: 'Орлов' }, { given: 'Paul', surname: 'Harlan' })],
  unions: [...f.unions, union('ann', 'exh', '1918', 'ysl', '1921', 'divorce')],
})

/** A woman with two husbands, each marriage given as [start, end]; hu1 dies in 1990 unless changed. */
const withTwoHusbands = (f: DemoFamilyData, first: [string, string], second: [string, string]): DemoFamilyData => ({
  ...f,
  people: [
    ...f.people,
    person('wom', 'F', '1930', '', 'ysl', { given: 'Ольга', patronymic: 'Ивановна', surname: 'Белова' }, { given: 'Olga', surname: 'Bell' }),
    person('hu1', 'M', '1920', '1990', 'ysl', { given: 'Степан', patronymic: 'Петрович', surname: 'Белов' }, { given: 'Stan', surname: 'Bell' }),
    person('hu2', 'M', '1925', '1990', 'ysl', { given: 'Глеб', patronymic: 'Андреевич', surname: 'Белов' }, { given: 'Gleb', surname: 'Bell' }),
  ],
  unions: [...f.unions, union('wom', 'hu1', first[0], 'ysl', first[1]), union('wom', 'hu2', second[0], 'ysl', second[1])],
})

const makePhoto = (over: Partial<PhotoRow> = {}): PhotoRow => ({
  id: 'p1', year: '1915', place: 'ysl',
  occasion: { ru: 'Семейный снимок', en: 'Family portrait' },
  caption: { ru: 'Семья у дома', en: 'The family at home' },
  people: ['nik', 'var', 'iva'],
  ...over,
})
const withPhoto = (f: DemoFamilyData, over: Partial<PhotoRow> = {}): DemoFamilyData => ({ ...f, photos: [makePhoto(over)] })

/** A child of nik and var (full sibling of pet and iva). */
const sibling = (key: string, sex: 'M' | 'F', birth: string): PersonRow =>
  sex === 'M'
    ? person(key, 'M', birth, '', 'ysl', { given: 'Борис', patronymic: 'Николаевич', surname: 'Соколов' }, { given: 'Boris', surname: 'Whitlock' }, { father: 'nik', mother: 'var' })
    : person(key, 'F', birth, '', 'ysl', { given: 'Бэла', patronymic: 'Николаевна', surname: 'Соколова' }, { given: 'Bella', surname: 'Whitlock' }, { father: 'nik', mother: 'var' })

function goodFamily(): DemoFamilyData {
  return {
    root: 'sof',
    places: [
      place('rus', 'country', '', 'Россия', 'United States'),
      place('yar', 'region', 'rus', 'Ярославская область', 'Maine'),
      place('ysl', 'city', 'yar', 'Ярославль', 'Portland'),
    ],
    people: [
      person('nik', 'M', '1870', '1930', 'ysl', { given: 'Николай', patronymic: 'Петрович', surname: 'Соколов' }, { given: 'Nicholas', surname: 'Whitlock' }),
      person('var', 'F', '1875', '1950', 'ysl', { given: 'Варвара', patronymic: 'Ивановна', surname: 'Соколова', maiden: 'Лебедева' }, { given: 'Barbara', surname: 'Whitlock', maiden: 'Lowell' }),
      person('fed', 'M', '1872', '1925', 'ysl', { given: 'Фёдор', patronymic: 'Иванович', surname: 'Белов' }, { given: 'Frederick', surname: 'Bell' }),
      person('olg', 'F', '1876', '1950', 'ysl', { given: 'Ольга', patronymic: 'Петровна', surname: 'Белова' }, { given: 'Olive', surname: 'Bell' }),
      person('iva', 'M', '1898', '1960', 'ysl', { given: 'Иван', patronymic: 'Николаевич', surname: 'Соколов' }, { given: 'John', surname: 'Whitlock' }, { father: 'nik', mother: 'var' }),
      person('ann', 'F', '1901', '1980', 'ysl', { given: 'Анна', patronymic: 'Фёдоровна', surname: 'Соколова', maiden: 'Белова' }, { given: 'Anne', surname: 'Whitlock', maiden: 'Bell' }, { father: 'fed', mother: 'olg' }),
      person('pet', 'M', '1903', '1943', 'ysl', { given: 'Пётр', patronymic: 'Николаевич', surname: 'Соколов' }, { given: 'Peter', surname: 'Whitlock' }, { father: 'nik', mother: 'var' }),
      person('sof', 'F', '1925', '', 'ysl', { given: 'Софья', patronymic: 'Ивановна', surname: 'Соколова' }, { given: 'Sophie', surname: 'Whitlock' }, { father: 'iva', mother: 'ann' }),
    ],
    unions: [union('nik', 'var', '1895', 'ysl'), union('fed', 'olg', '1895', 'ysl'), union('iva', 'ann', '1922', 'ysl')],
    facts: [
      fact('iva', 'Образование', '1916', 'ysl', 'Техникум', 'Technical college'),
      fact('iva', 'Профессия', '1920', 'ysl', 'Слесарь', 'Fitter'),
      fact('pet', 'Воинская служба', '1941', 'ysl', 'Призван', 'Called up'),
      fact('ann', 'Место жительства', '1925', 'ysl', '', ''),
      fact('sof', 'Образование', '1942', 'ysl', 'Школа', 'School'),
    ],
  }
}

type Mutate = (f: DemoFamilyData) => DemoFamilyData
const withPerson = (f: DemoFamilyData, key: string, patch: Partial<PersonRow>): DemoFamilyData => ({
  ...f, people: f.people.map((p) => (p.key === key ? { ...p, ...patch } : p)),
})
const withName = (f: DemoFamilyData, key: string, lang: Lang, patch: Partial<PersonNames>): DemoFamilyData => ({
  ...f, people: f.people.map((p) => (p.key === key ? { ...p, names: { ...p.names, [lang]: { ...p.names[lang], ...patch } } } : p)),
})
const withFacts = (f: DemoFamilyData, change: (x: FactRow) => FactRow): DemoFamilyData => ({ ...f, facts: f.facts.map(change) })
const withPlaces = (f: DemoFamilyData, change: (x: PlaceRow) => PlaceRow): DemoFamilyData => ({ ...f, places: f.places.map(change) })

type Bad = { name: string; severity: Severity; make: Mutate }
type Case = { rule: string; bad: Bad[] }

// One rule per entry: a bad change to the good family that the rule must report at the given severity.
const CASES: Case[] = [
  { rule: 'parent-age', bad: [
    { name: 'a child born when the mother is 9', severity: 'error', make: (f) => withPerson(f, 'sof', { birth: '1910' }) },
  ] },
  { rule: 'father-death', bad: [
    { name: 'a child born more than 9 months after the father died, years only', severity: 'warn', make: (f) => withPerson(f, 'nik', { death: '1902' }) },
    { name: 'a child born 3 years after the father died, years only (impossible at any month)', severity: 'error', make: (f) => withPerson(f, 'nik', { death: '1900' }) },
    { name: 'the same with exact dates', severity: 'error', make: (f) => withPerson(withPerson(f, 'nik', { death: '1902-01-01' }), 'pet', { birth: '1903-05-12' }) },
  ] },
  { rule: 'death-after-birth', bad: [
    { name: 'a death before the birth', severity: 'error', make: (f) => withPerson(f, 'fed', { death: '1860' }) },
  ] },
  { rule: 'max-age', bad: [
    { name: 'a living woman born in 1900', severity: 'error', make: (f) => withPerson(f, 'sof', { birth: '1900' }) },
    { name: 'a man who lives to 118', severity: 'error', make: (f) => withPerson(f, 'fed', { death: '1990' }) },
  ] },
  { rule: 'union-age', bad: [
    { name: 'a marriage at 9 years old', severity: 'error', make: (f) => ({ ...f, unions: f.unions.map((u) => (u.a === 'iva' ? { ...u, date: '1910' } : u)) }) },
  ] },
  { rule: 'union-before-death', bad: [
    { name: 'a marriage after the husband died', severity: 'error', make: (f) => ({ ...f, unions: f.unions.map((u) => (u.a === 'nik' ? { ...u, date: '1935' } : u)) }) },
  ] },
  { rule: 'overlapping-marriages', bad: [
    { name: 'two open marriages for one man', severity: 'error', make: (f) => ({ ...f, unions: [...f.unions, union('nik', 'olg', '1900', 'ysl')] }) },
    { name: 'year-only marriages 1960–1980 and 1965–1975 nested', severity: 'error', make: (f) => withTwoHusbands(f, ['1960', '1980'], ['1965', '1975']) },
    { name: 'a marriage that may overlap a year-only end (1970) and a start in August 1970', severity: 'warn', make: (f) => withTwoHusbands(f, ['1960-05-01', '1970'], ['1970-08-01', '']) },
  ] },
  { rule: 'union-end-order', bad: [
    { name: 'a marriage that ends before it starts', severity: 'error', make: (f) => withTwoHusbands(f, ['1960', '1950'], ['1990', '']) },
  ] },
  { rule: 'union-end-death', bad: [
    { name: 'a divorce after the husband died', severity: 'error', make: (f) => { const g = withTwoHusbands(f, ['1960', '1970'], ['1980', '']); return { ...g, people: g.people.map((p) => (p.key === 'hu1' ? { ...p, death: '1965' } : p)) } } },
  ] },
  { rule: 'mother-death', bad: [
    { name: 'a child born a year after the mother died', severity: 'error', make: (f) => ({ ...f, people: [...f.people, person('late2', 'F', '1951', '', 'ysl', { given: 'Лиза', patronymic: 'Ивановна', surname: 'Соколова' }, { given: 'Liza', surname: 'Whitlock' }, { father: 'nik', mother: 'var' })] }) },
    { name: 'a child born in the year the mother died, years only', severity: 'warn', make: (f) => ({ ...f, people: [...f.people, person('late3', 'F', '1950', '', 'ysl', { given: 'Лиза', patronymic: 'Ивановна', surname: 'Соколова' }, { given: 'Liza', surname: 'Whitlock' }, { father: 'nik', mother: 'var' })] }) },
  ] },
  { rule: 'photo-year', bad: [
    { name: 'a photo with no year', severity: 'error', make: (f) => withPhoto(f, { year: '' }) },
  ] },
  { rule: 'photo-id', bad: [
    { name: 'two photos with the same id', severity: 'error', make: (f) => ({ ...f, photos: [makePhoto(), makePhoto()] }) },
  ] },
  { rule: 'photo-people', bad: [
    { name: 'a person shown twice in one photo', severity: 'error', make: (f) => withPhoto(f, { people: ['nik', 'nik', 'var'] }) },
    { name: 'a photo with one person', severity: 'warn', make: (f) => withPhoto(f, { people: ['nik'] }) },
  ] },
  { rule: 'photo-alive', bad: [
    { name: 'a person shown before being born', severity: 'error', make: (f) => withPhoto(f, { year: '1880', people: ['nik', 'iva'] }) },
    { name: 'a person shown in the year of death', severity: 'warn', make: (f) => withPhoto(f, { year: '1930', people: ['nik', 'var'] }) },
    { name: 'a person shown after dying', severity: 'error', make: (f) => withPhoto(f, { year: '1940', people: ['nik', 'var'] }) },
  ] },
  { rule: 'en-male-surname', bad: [
    { name: 'a son with a surname other than his birth father\'s', severity: 'error', make: (f) => withName(f, 'pet', 'en', { surname: 'Bell' }) },
  ] },
  { rule: 'child-after-marriage', bad: [
    { name: 'a child born before the parents marry', severity: 'warn', make: (f) => ({ ...f, unions: f.unions.map((u) => (u.a === 'iva' ? { ...u, date: '1926' } : u)) }) },
  ] },
  { rule: 'union-undated', bad: [
    { name: 'a marriage without a date', severity: 'warn', make: (f) => ({ ...f, unions: f.unions.map((u) => (u.a === 'iva' ? { ...u, date: '' } : u)) }) },
  ] },
  { rule: 'fact-in-life', bad: [
    { name: 'an education before the birth', severity: 'error', make: (f) => withFacts(f, (x) => (x.kind === 'Образование' && x.person === 'iva' ? { ...x, date: '1880' } : x)) },
    { name: 'a residence after the death', severity: 'error', make: (f) => withFacts(f, (x) => (x.person === 'ann' ? { ...x, date: '1990' } : x)) },
  ] },
  { rule: 'fact-age', bad: [
    { name: 'an education at 2 years old', severity: 'error', make: (f) => withFacts(f, (x) => (x.kind === 'Образование' && x.person === 'iva' ? { ...x, date: '1900' } : x)) },
    { name: 'a job at 7 years old', severity: 'error', make: (f) => ({ ...f, facts: [...f.facts, fact('iva', 'Профессия', '1905', 'ysl', 'Подмастерье', 'Apprentice')] }) },
    { name: 'a woman in military service without a note', severity: 'error', make: (f) => ({ ...f, facts: [...f.facts, fact('ann', 'Воинская служба', '1943', 'ysl', '', '')] }) },
  ] },
  { rule: 'fact-order', bad: [
    { name: 'an education after the first job', severity: 'warn', make: (f) => withFacts(f, (x) => (x.kind === 'Образование' && x.person === 'iva' ? { ...x, date: '1921' } : x)) },
  ] },
  { rule: 'fact-place-exists', bad: [
    { name: 'a job at a place that is not a row', severity: 'error', make: (f) => withFacts(f, (x) => (x.kind === 'Профессия' ? { ...x, place: 'nowhere' } : x)) },
  ] },
  { rule: 'fact-kind', bad: [
    { name: 'a kind that is not stored', severity: 'error', make: (f) => ({ ...f, facts: [...f.facts, fact('iva', 'Хобби' as unknown as FactKind, '1930', 'ysl', '', '')] }) },
  ] },
  { rule: 'place-parent', bad: [
    { name: 'a parent that does not exist', severity: 'error', make: (f) => withPlaces(f, (x) => (x.key === 'yar' ? { ...x, parent: 'nope' } : x)) },
    { name: 'a country inside its own region', severity: 'error', make: (f) => withPlaces(f, (x) => (x.key === 'rus' ? { ...x, parent: 'yar' } : x)) },
  ] },
  { rule: 'place-region', bad: [
    { name: 'a city inside a city', severity: 'error', make: (f) => ({ ...f, places: [...f.places, place('sub', 'city', 'ysl', 'Пригород', 'Suburb')] }) },
    { name: 'a top country that reads Atlantis in English', severity: 'error', make: (f) => withPlaces(f, (x) => (x.key === 'rus' ? { ...x, names: { ...x.names, en: { ...x.names.en, name: 'Atlantis' } } } : x)) },
  ] },
  { rule: 'en-wife-surname', bad: [
    { name: 'a married woman with her birth surname', severity: 'error', make: (f) => withName(f, 'ann', 'en', { surname: 'Bell' }) },
    { name: 'an unmarried daughter with another surname', severity: 'error', make: (f) => withName(f, 'sof', 'en', { surname: 'Bell' }) },
  ] },
  { rule: 'ru-endings', bad: [
    { name: 'a married woman with the male surname', severity: 'error', make: (f) => withName(f, 'ann', 'ru', { surname: 'Соколов' }) },
    { name: 'a man with a female surname', severity: 'error', make: (f) => withName(f, 'pet', 'ru', { surname: 'Соколова' }) },
  ] },
  { rule: 'ru-patronymic', bad: [
    { name: 'a daughter with the male patronymic', severity: 'error', make: (f) => withName(f, 'sof', 'ru', { patronymic: 'Иванов' }) },
    { name: 'a man with no patronymic', severity: 'error', make: (f) => withName(f, 'iva', 'ru', { patronymic: '' }) },
    { name: 'a father whose name has no stem', severity: 'warn', make: (f) => withName(f, 'fed', 'ru', { given: 'Федул' }) },
    { name: 'a daughter of Даниил with the typo Даниловна', severity: 'error', make: (f) => withName(withName(f, 'fed', 'ru', { given: 'Даниил' }), 'ann', 'ru', { patronymic: 'Даниловна' }) },
  ] },
  { rule: 'en-no-patronymic', bad: [
    { name: 'an English patronymic', severity: 'error', make: (f) => withName(f, 'sof', 'en', { patronymic: 'Ivanovna' }) },
  ] },
  { rule: 'names-required', bad: [
    { name: 'no English given name', severity: 'error', make: (f) => withName(f, 'pet', 'en', { given: '' }) },
    { name: 'no English surname and no nickname', severity: 'error', make: (f) => withName(f, 'sof', 'en', { surname: '' }) },
  ] },
  { rule: 'parity', bad: [
    { name: 'a given name only in Russian', severity: 'error', make: (f) => withName(f, 'pet', 'en', { given: '' }) },
    { name: 'a job note only in Russian', severity: 'error', make: (f) => withFacts(f, (x) => (x.kind === 'Профессия' ? { ...x, note: { ...x.note, en: '' } } : x)) },
  ] },
  { rule: 'reachable', bad: [
    { name: 'a person with no links', severity: 'error', make: (f) => ({ ...f, people: [...f.people, person('lone', 'M', '1950', '', 'ysl', { given: 'Лев', patronymic: 'Львович', surname: 'Лонев' }, { given: 'Leo', surname: 'Lone' })] }) },
  ] },
  { rule: 'duplicates', bad: [
    { name: 'the same man entered twice', severity: 'error', make: (f) => ({ ...f, people: [...f.people, person('pet2', 'M', '1903', '1943', 'ysl', { given: 'Пётр', patronymic: 'Николаевич', surname: 'Соколов' }, { given: 'Peter', surname: 'Whitlock' }, { father: 'nik', mother: 'var' })] }) },
  ] },
  { rule: 'parents', bad: [
    { name: 'a father who is a woman', severity: 'error', make: (f) => withPerson(f, 'sof', { father: 'ann' }) },
    { name: 'the same person as father and mother', severity: 'error', make: (f) => withPerson(f, 'sof', { mother: 'iva' }) },
    { name: 'a man who is his own ancestor', severity: 'error', make: (f) => withPerson(f, 'nik', { father: 'iva' }) },
    { name: 'a child with one parent known', severity: 'warn', make: (f) => withPerson(f, 'sof', { mother: undefined }) },
  ] },
  { rule: 'unknown-keys', bad: [
    { name: 'a fact of a person who is not in the tables', severity: 'error', make: (f) => withFacts(f, (x) => (x.person === 'sof' ? { ...x, person: 'ghost' } : x)) },
    { name: 'a marriage at a place that is not a row', severity: 'error', make: (f) => ({ ...f, unions: f.unions.map((u) => (u.a === 'iva' ? { ...u, place: 'nowhere' } : u)) }) },
    { name: 'a photo of a person who is not in the tables', severity: 'error', make: (f) => withPhoto(f, { people: ['ghost', 'nik'] }) },
  ] },
  { rule: 'date-format', bad: [
    { name: 'a birth date that is not a date', severity: 'error', make: (f) => withPerson(f, 'nik', { birth: '18x0' }) },
  ] },
  { rule: 'en-wife-surname', bad: [
    { name: 'a woman who keeps a former husband\'s surname (English)', severity: 'warn', make: (f) => withName(withFormerHusband(f), 'ann', 'en', { surname: 'Harlan' }) },
  ] },
  { rule: 'ru-endings', bad: [
    { name: 'a woman who keeps a former husband\'s surname (Russian)', severity: 'warn', make: (f) => withName(withFormerHusband(f), 'ann', 'ru', { surname: 'Орлова' }) },
  ] },
  { rule: 'consanguinity', bad: [
    { name: 'spouses who are brother and sister', severity: 'error', make: (f) => ({ ...f, unions: [...f.unions, union('iva', 'pet', '1930', 'ysl')] }) },
    { name: 'a child of two siblings', severity: 'error', make: (f) => ({ ...f, people: [...f.people, person('kid', 'M', '1930', '', 'ysl', { given: 'Алексей', patronymic: 'Иванович', surname: 'Соколов' }, { given: 'Alex', surname: 'Whitlock' }, { father: 'iva', mother: 'pet' })] }) },
  ] },
  { rule: 'sibling-spacing', bad: [
    { name: 'full siblings born 3 months apart, exact dates', severity: 'error', make: (f) => { const g = withPerson(f, 'pet', { birth: '1903-05-12' }); return { ...g, people: [...g.people, sibling('bro', 'M', '1903-08-01')] } } },
    { name: 'full siblings in the same year, years only', severity: 'warn', make: (f) => ({ ...f, people: [...f.people, sibling('bro2', 'F', '1903')] }) },
  ] },
  { rule: 'spouse-gap', bad: [
    { name: 'a partner 32 years younger', severity: 'warn', make: (f) => ({ ...f, people: [...f.people, person('girl', 'F', '1930', '', 'ysl', { given: 'Галина', patronymic: 'Ивановна', surname: 'Соколова' }, { given: 'Grace', surname: 'Whitlock' })], unions: [...f.unions, { ...union('iva', 'girl', '', 'ysl'), kind: 'partners' as const }] }) },
  ] },
  { rule: 'self-relation', bad: [
    { name: 'a spouse who is the father', severity: 'error', make: (f) => ({ ...f, unions: [...f.unions, union('iva', 'nik', '1930', 'ysl')] }) },
    { name: 'a spouse who is a sibling', severity: 'error', make: (f) => ({ ...f, unions: [...f.unions, union('iva', 'pet', '1930', 'ysl')] }) },
    { name: 'a spouse who is a child', severity: 'error', make: (f) => ({ ...f, unions: [...f.unions, union('iva', 'sof', '1950', 'ysl')] }) },
  ] },
  { rule: 'adoption-age', bad: [
    { name: 'an adopted child born 7 years after the adopter', severity: 'error', make: (f) => ({ ...f, people: [...f.people, { ...person('adp', 'F', '1905', '', 'ysl', { given: 'Анна', patronymic: 'Ивановна', surname: 'Соколова' }, { given: 'Anna', surname: 'Whitlock' }, { father: 'iva', mother: 'ann' }), parentKind: 'adopted' as const }] }) },
  ] },
  { rule: 'late-childbirth', bad: [
    { name: 'a mother of 44 at the birth', severity: 'warn', make: (f) => ({ ...f, people: [...f.people, person('late', 'F', '1945', '', 'ysl', { given: 'Галина', patronymic: 'Ивановна', surname: 'Соколова' }, { given: 'Grace', surname: 'Whitlock' }, { father: 'iva', mother: 'ann' })] }) },
  ] },
  { rule: 'key-unique', bad: [
    { name: 'two rows with the same key', severity: 'error', make: (f) => ({ ...f, people: [...f.people, person('pet', 'M', '1930', '', 'ysl', { given: 'Пётр', surname: 'Соколов', patronymic: 'Петрович' }, { given: 'Peter', surname: 'Whitlock' })] }) },
  ] },
]

const problemsOf = (f: DemoFamilyData, rule: string): Problem[] => checkFamily(f).filter((p) => p.rule === rule)

describe('checkFamily on the valid family', () => {
  it('reports nothing at all', () => {
    expect(checkFamily(goodFamily())).toEqual([])
  })
})

describe.each(CASES)('rule $rule', ({ rule, bad }) => {
  it('is silent on the valid family', () => {
    expect(problemsOf(goodFamily(), rule)).toEqual([])
  })
  for (const b of bad) {
    it(`reports ${b.name} as ${b.severity}`, () => {
      const found = problemsOf(b.make(goodFamily()), rule)
      expect(found.map((p) => p.severity)).toContain(b.severity)
    })
  }
})

describe('dates and summary', () => {
  it('reads years, months and days, and marks approximate dates', () => {
    expect(span('1890')).toMatchObject({ lo: 1890, hi: 1891, precise: false, approx: false })
    expect(span('~1895')).toMatchObject({ precise: false, approx: true })
    expect(span('1890-05-12')).toMatchObject({ precise: true, approx: false })
    expect(span('')).toBeNull()
    expect(span('1890-13')).toBeNull()
  })

  it('counts errors and warnings per rule', () => {
    const problems = checkFamily(withPerson(goodFamily(), 'sof', { mother: undefined, birth: '1910' }))
    const summary = summarize(problems)
    expect(summary.errors).toBeGreaterThan(0)
    expect(summary.warnings).toBeGreaterThan(0)
    expect(summary.byRule['parents']).toEqual({ errors: 0, warnings: 1 })
    expect(summary.errors + summary.warnings).toBe(problems.length)
  })
})

describe('the marriage that counts for a woman with several husbands', () => {
  it('takes the open marriage over a divorced earlier one', () => {
    // ann's first marriage is divorced in 1921; the open marriage to iva is the one her surname follows.
    const f = withFormerHusband(goodFamily())
    expect(checkFamily(f)).toEqual([])
  })

  it('takes the latest ended marriage when none is open', () => {
    const f = withFormerHusband(goodFamily())
    const ended = { ...f, unions: f.unions.map((u) => (u.a === 'iva' ? { ...u, endDate: '1930', endKind: 'divorce' as const } : u)) }
    expect(checkFamily(ended)).toEqual([])
  })

  it('still reports a surname that matches neither husband', () => {
    const f = withName(withFormerHusband(goodFamily()), 'ann', 'en', { surname: 'Bell' })
    expect(problemsOf(f, 'en-wife-surname').map((p) => p.severity)).toEqual(['error'])
  })
})

describe('the year-only and approximate rules of the second wave', () => {
  it('does not call a year-only end (1970) and an August 1970 start a certain overlap', () => {
    const f = withTwoHusbands(goodFamily(), ['1960-05-01', '1970'], ['1970-08-01', ''])
    expect(problemsOf(f, 'overlapping-marriages').filter((p) => p.severity === 'error')).toEqual([])
  })

  it('lets a marriage end in the year of the spouse\'s death when it is ended by that death', () => {
    const f = withTwoHusbands(goodFamily(), ['1960', '1965'], ['1980', ''])
    const ended = { ...f, unions: f.unions.map((u) => (u.b === 'hu1' ? { ...u, endKind: 'death' as const } : u)), people: f.people.map((p) => (p.key === 'hu1' ? { ...p, death: '1965' } : p)) }
    expect(problemsOf(ended, 'union-end-death')).toEqual([])
  })

  it('warns on an approximate end long after a death, errors on a precise one, and skips only a death in its own year', () => {
    // hu1 dies in 1965; the marriage is marked as ended by that death with the end date given.
    const ended = (endDate: string) => {
      const f = withTwoHusbands(goodFamily(), ['1960', endDate], ['1980', ''])
      return { ...f, unions: f.unions.map((u) => (u.b === 'hu1' ? { ...u, endKind: 'death' as const } : u)), people: f.people.map((p) => (p.key === 'hu1' ? { ...p, death: '1965' } : p)) }
    }
    expect(problemsOf(ended('~1970'), 'union-end-death').map((p) => p.severity)).toEqual(['warn'])
    expect(problemsOf(ended('1970'), 'union-end-death').map((p) => p.severity)).toEqual(['error'])
    expect(problemsOf(ended('~1965'), 'union-end-death')).toEqual([])
    expect(problemsOf(ended('1965'), 'union-end-death')).toEqual([])
  })

  it('keeps a marriage that ends after it starts', () => {
    expect(problemsOf(withTwoHusbands(goodFamily(), ['1960', '1970'], ['1980', '']), 'union-end-order')).toEqual([])
  })

  it('accepts a valid photo of the family, with nothing else reported', () => {
    expect(checkFamily(withPhoto(goodFamily()))).toEqual([])
  })

  it('accepts the Даниил patronymic Данииловна and the Данила patronymic Даниловна', () => {
    const daniil = withName(withName(goodFamily(), 'fed', 'ru', { given: 'Даниил' }), 'ann', 'ru', { patronymic: 'Данииловна' })
    const dan = withName(withName(goodFamily(), 'fed', 'ru', { given: 'Данила' }), 'ann', 'ru', { patronymic: 'Даниловна' })
    expect(problemsOf(daniil, 'ru-patronymic')).toEqual([])
    expect(problemsOf(dan, 'ru-patronymic')).toEqual([])
  })

  it('exempts an adopted child from the mother-death and male-surname rules', () => {
    const f = goodFamily()
    const adoptedSon: PersonRow = {
      ...person('adp4', 'M', '1960', '', 'ysl', { given: 'Митя', patronymic: 'Николаевич', surname: 'Соколов' }, { given: 'Mitya', surname: 'Bell' }, { father: 'nik', mother: 'var' }),
      parentKind: 'adopted',
    }
    const g = { ...f, people: [...f.people, adoptedSon] }
    expect(problemsOf(g, 'mother-death')).toEqual([])
    expect(problemsOf(g, 'en-male-surname')).toEqual([])
  })
})

describe('twins and the exemptions for adopted children', () => {
  it('lets twins share one full birth date', () => {
    const f = withPerson(goodFamily(), 'pet', { birth: '1903-05-12' })
    const twins = { ...f, people: [...f.people, sibling('twin', 'M', '1903-05-12')] }
    expect(problemsOf(twins, 'sibling-spacing')).toEqual([])
  })

  it('exempts an adopted child from the birth-age, father-death, child-after-marriage and late-childbirth rules', () => {
    const f = goodFamily()
    const adopted = (key: string, sex: 'M' | 'F', birth: string, father: string, mother: string): PersonRow => ({
      ...(sex === 'M'
        ? person(key, 'M', birth, '', 'ysl', { given: 'Митя', patronymic: 'Фёдорович', surname: 'Белов' }, { given: 'Mitya', surname: 'Bell' }, { father, mother })
        : person(key, 'F', birth, '', 'ysl', { given: 'Маша', patronymic: 'Фёдоровна', surname: 'Белова' }, { given: 'Masha', surname: 'Bell' }, { father, mother })),
      parentKind: 'adopted',
    })
    // ann is 9 at this birth and iva and ann marry later: none of the birth rules may speak of an adopted child.
    const early = { ...f, people: [...f.people, adopted('adp2', 'F', '1910', 'iva', 'ann')] }
    // fed died in 1925 and olg is 54: both are the adopter's ages, not a birth fact.
    const late = { ...f, people: [...f.people, adopted('adp3', 'M', '1930', 'fed', 'olg')] }
    for (const rule of ['parent-age', 'child-after-marriage']) expect(problemsOf(early, rule)).toEqual([])
    for (const rule of ['parent-age', 'father-death', 'late-childbirth']) expect(problemsOf(late, rule)).toEqual([])
  })
})

// lib/demo-data/demo-family.ts is written by a later wave; until it exists this test is skipped. Once it exists, the real family must have no errors, and its warnings are printed.
const realFamily = resolve(process.env.DEMO_FAMILY_FILE ?? 'lib/demo-data/demo-family.ts')
it.skipIf(!existsSync(realFamily))('the demo family in lib/demo-data/demo-family.ts has no errors', async () => {
  const mod = (await import(/* @vite-ignore */ realFamily)) as { DEMO_FAMILY: DemoFamilyData }
  const problems = checkFamily(mod.DEMO_FAMILY)
  const warnings = problems.filter((x) => x.severity === 'warn')
  const errors = problems.filter((x) => x.severity === 'error')
  console.log(`demo family: ${errors.length} errors, ${warnings.length} warnings`)
  for (const p of warnings) console.log(`  warn ${p.rule}${p.lang ? ` [${p.lang}]` : ''} ${p.keys.join(', ')}: ${p.message}`)
  expect(errors).toEqual([])
})

describe('the Russian biographies decline the names they insert', () => {
  // A mention after one of these is not in the nominative: it needs its own case form (`as`) in the text.
  const CASED = /(?:^|[\s(—«])(?:на|за|с|со|к|ко|от|у|для|без|про|о|об|при|из|над|под|перед|после|среди|в семье|на свадьбе|ребёнком|как дочь|дело отца,|механика)\s$/i
  // A plain-text full name after the selected prepositions is the same mistake in a string.
  const PLAIN = /(?:^|[\s(—«])(?:на|за|с|со)\s+[А-ЯЁ][а-яё]+\s+[А-ЯЁ][а-яё]+(?:ич|вна|ична)\s+[А-ЯЁ]/
  const paragraphs = Object.entries(TEXTS).flatMap(([key, t]) =>
    t.pages.flatMap((pg) => pg.blocks.ru.flatMap((b) => ('p' in b ? [{ where: `${key}/${pg.id}`, p: b.p }] : []))))

  it('has no mention after a preposition without its own case form', () => {
    const bad: string[] = []
    for (const { where, p } of paragraphs)
      p.forEach((x, i) => {
        if (typeof x === 'string') return
        const prev = p[i - 1]
        const afterPrep = typeof prev === 'string' && CASED.test(prev)
        const prevMention = typeof prev === 'string' && /^\s*и\s*$/.test(prev) ? p[i - 2] : undefined
        const joinsCased = typeof prevMention === 'object' && prevMention.as !== undefined
        if ((afterPrep || joinsCased) && !x.as) bad.push(`${where}: ${x.m} after "${typeof prev === 'string' ? prev.slice(-20) : ''}"`)
      })
    expect(bad).toEqual([])
  })

  it('has no nominative full name typed after на / за / с', () => {
    const bad: string[] = []
    for (const { where, p } of paragraphs) for (const x of p) if (typeof x === 'string' && PLAIN.test(x)) bad.push(where)
    expect(bad).toEqual([])
  })

  it('writes every case form as first name, patronymic and surname', () => {
    for (const { p } of paragraphs) for (const x of p) if (typeof x !== 'string' && x.as) expect(x.as).toMatch(/^[А-ЯЁ][а-яё]+ [А-ЯЁ][а-яё]+ [А-ЯЁ][а-яё]+$/)
  })

  it('renders the case form in Russian, and the plain name in English and without a form', () => {
    const all = paragraphs.flatMap(({ p }) => p.filter((x) => typeof x !== 'string'))
    const cased = all.filter((x) => typeof x !== 'string' && x.as)
    expect(cased.length).toBeGreaterThan(30)
    const lebedeva = cased.find((x) => typeof x !== 'string' && x.as === 'Евгении Павловне Лебедевой')
    expect(lebedeva).toBeTruthy()
    for (const x of cased) {
      if (typeof x === 'string') continue
      expect(mentionLabel(x, 'ru', 'NOM')).toBe(x.as)
      expect(mentionLabel(x, 'en', 'NOM')).toBe('NOM')
    }
    expect(mentionLabel({}, 'ru', 'NOM')).toBe('NOM')
  })
})
