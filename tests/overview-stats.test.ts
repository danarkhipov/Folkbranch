// What the family overview adds up: decade bins, generations, coming dates by month. Invented people only.
import { describe, expect, it } from 'vitest'
import { comingDays } from '../lib/family-dates'
import { generationCounts, inMonth, monthCounts, topPlaces, topSurnames, upcomingYear, yearBins } from '../lib/overview-stats'
import type { Graph, Person } from '../lib/types'

const person = (id: string, extra: Partial<Person> = {}): Person => ({ id, givenName: id, surname: 'Лис', maidenName: '', patronymic: '', otherNames: '', sex: 'U', birthDate: '', birthYear: null, birthPlace: '', deathDate: '', deathYear: null, deathPlace: '', living: false, certainty: 'documented', avatarMediaId: null, avatarCrop: null, updatedAt: 0, tags: [], facts: [], sources: [], claims: [], ...extra })
const link = (parentId: string, childId: string) => ({ id: `${parentId}-${childId}`, parentId, childId, kind: 'birth' as const, certainty: 'documented' as const })
const graphOf = (persons: Person[], parentChild: Graph['parentChild'] = []): Graph => ({ persons, parentChild, unions: [] })

describe('years in steps', () => {
  it('puts people in decades, keeps the empty decades between, and counts those with no year apart', () => {
    const r = yearBins(graphOf([person('a', { birthYear: 1901 }), person('b', { birthYear: 1909 }), person('c', { birthYear: 1930 }), person('d')]), 'birth')
    expect(r.step).toBe(10)
    expect(r.bins.map((b) => [b.from, b.to, b.ids.length])).toEqual([[1900, 1909, 2], [1910, 1919, 0], [1920, 1929, 0], [1930, 1939, 1]])
    expect([r.dated, r.undated]).toEqual([3, 1])
  })
  it('takes a year from an approximate or partial date, as the card stores it', () => {
    const r = yearBins(graphOf([person('a', { birthDate: '~1850', birthYear: 1850 }), person('b', { birthDate: '03.1851', birthYear: 1851 })]), 'birth')
    expect(r.bins).toHaveLength(1)
    expect(r.bins[0].ids).toEqual(['a', 'b'])
  })
  it('widens the step when a family spans too many decades, so 1000 people stay one shape', () => {
    const many = Array.from({ length: 1000 }, (_, i) => person(`p${i}`, { birthYear: 1400 + (i % 600) }))
    const r = yearBins(graphOf(many), 'birth')
    expect(r.bins.length).toBeLessThanOrEqual(36)
    expect(r.step).toBeGreaterThan(10)
    expect(r.bins.reduce((n, b) => n + b.ids.length, 0)).toBe(1000)
  })
  it('counts deaths on their own, and ignores someone hidden and a year no card could mean', () => {
    const r = yearBins(graphOf([person('a', { deathYear: 1980 }), person('h', { deathYear: 1985, hidden: true }), person('z', { deathYear: 7 })]), 'death')
    expect(r.bins.map((b) => b.ids)).toEqual([['a']])
    expect(yearBins(graphOf([]), 'birth').bins).toEqual([])
  })
})

describe('generations, surnames, places', () => {
  it('counts people in each generation, oldest first', () => {
    const g = graphOf([person('a'), person('b'), person('c'), person('d'), person('e')], [link('a', 'c'), link('b', 'c'), link('c', 'd')])
    expect(generationCounts(g)).toEqual([3, 1, 1])
  })
  it('survives a loop in the parents without hanging', () => {
    expect(generationCounts(graphOf([person('a'), person('b')], [link('a', 'b'), link('b', 'a')])).reduce((x, y) => x + y, 0)).toBe(2)
  })
  it('ranks surnames and places by the people they are written on', () => {
    const g = graphOf([person('a', { surname: 'Лис', birthPlace: 'Тверь' }), person('b', { surname: 'Лис', maidenName: 'Кот', birthPlace: 'Тверь', deathPlace: 'Рига' }), person('c', { surname: 'Кот' })])
    expect(topSurnames(g)).toEqual([{ name: 'Кот', count: 2 }, { name: 'Лис', count: 2 }])
    expect(topPlaces(g)).toEqual([{ name: 'Тверь', count: 2 }, { name: 'Рига', count: 1 }])
  })
})

describe('dates by month', () => {
  const people = [
    person('a', { birthDate: '05.01.1980', birthYear: 1980, living: true }),
    person('b', { birthDate: '20.12.1990', birthYear: 1990, living: true }),
    person('c', { birthDate: '1990', birthYear: 1990, living: true }),
    person('d', { birthDate: '29.02.2000', birthYear: 2000, living: true }),
  ]
  const g = graphOf(people)
  const today = new Date(2026, 11, 15)
  it('reaches across the year end, soonest first, with the age they will turn', () => {
    const days = upcomingYear(g, today)
    expect(days.map((d) => [d.personIds[0], d.daysAway, d.years])).toEqual([['b', 5, 36], ['a', 21, 47], ['d', 76, 27]])
  })
  it('skips a date with no day and month', () => {
    expect(upcomingYear(g, today).some((d) => d.personIds[0] === 'c')).toBe(false)
  })
  it('lays the dates on twelve months from this one', () => {
    const days = upcomingYear(g, today)
    const m = monthCounts(days, today)
    expect(m).toHaveLength(12)
    expect(m[0]).toEqual({ year: 2026, month: 12, count: 1 })
    expect(m[1]).toEqual({ year: 2027, month: 1, count: 1 })
    expect(m.reduce((n, x) => n + x.count, 0)).toBe(days.length)
    expect(inMonth(days, m[1], today).map((d) => d.personIds[0])).toEqual(['a'])
  })
  it('keeps a leap-day birthday: in a year with no 29 February it comes the day after', () => {
    const d = comingDays(graphOf([people[3]]), new Date(2026, 1, 20), 30)
    expect(d).toHaveLength(1)
    expect(d[0].daysAway).toBe(9)
  })
  it('has nothing for a family without dates', () => {
    expect(upcomingYear(graphOf([person('x')]), today)).toEqual([])
    expect(monthCounts([], today).every((m) => m.count === 0)).toBe(true)
  })
})
