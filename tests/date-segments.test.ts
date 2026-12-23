import { describe, expect, it } from 'vitest'
import { fromDraft, rangeProblem, segmentOrder, step, toDraft } from '@/lib/date-segments'

describe('the compact date control', () => {
  it('writes the same stored text as before and reads it back', () => {
    for (const v of ['1887', '1887-04', '1887-04-09', '0999-01', '']) {
      const d = toDraft(v)
      expect(d, v).not.toBeNull()
      expect(fromDraft(d!), v).toEqual({ ok: true, value: v === '0999-01' ? '0999-01' : v })
    }
    expect(fromDraft({ y: '1887', m: '4', d: '' })).toEqual({ ok: true, value: '1887-04' })
    expect(toDraft('09.04.1887')).toEqual({ y: '1887', m: '04', d: '09' })
  })
  it('shows text it cannot read as written', () => {
    expect(toDraft('~1930')).toBeNull()
    expect(toDraft('spring 1900')).toBeNull()
  })
  it('refuses what cannot be a date, and waits for a year', () => {
    expect(fromDraft({ y: '1887', m: '13', d: '' })).toEqual({ ok: false, reason: 'impossible' })
    expect(fromDraft({ y: '1951', m: '02', d: '29' })).toEqual({ ok: false, reason: 'impossible' })
    expect(fromDraft({ y: '1952', m: '02', d: '29' })).toEqual({ ok: true, value: '1952-02-29' })
    expect(fromDraft({ y: '1887', m: '', d: '09' })).toEqual({ ok: false, reason: 'impossible' })
    expect(fromDraft({ y: '18', m: '', d: '' })).toEqual({ ok: false, reason: 'incomplete' })
  })
  it('follows the date format for the order of the boxes', () => {
    expect(segmentOrder({ format: 'auto', lang: 'ru' })).toEqual({ order: ['d', 'm', 'y'], sep: '.' })
    expect(segmentOrder({ format: 'iso', lang: 'ru' })).toEqual({ order: ['y', 'm', 'd'], sep: '-' })
    expect(segmentOrder({ format: 'mdy-slash', lang: 'en' })).toEqual({ order: ['m', 'd', 'y'], sep: '/' })
  })
  it('steps a box and keeps the day inside the month', () => {
    const o = { start: 1900, max: 2026 }
    expect(step({ y: '', m: '', d: '' }, 'y', 1, o).y).toBe('1900')
    expect(step({ y: '2026', m: '', d: '' }, 'y', 1, o).y).toBe('2026')
    expect(step({ y: '1887', m: '12', d: '' }, 'm', 1, o).m).toBe('01')
    expect(step({ y: '1887', m: '01', d: '' }, 'm', -1, o).m).toBe('12')
    expect(step({ y: '1887', m: '02', d: '28' }, 'd', 1, o).d).toBe('01')
    expect(step({ y: '1887', m: '01', d: '31' }, 'm', 1, o)).toEqual({ y: '1887', m: '02', d: '28' })
  })
  it('says when the end is before the start, comparing only what both have', () => {
    expect(rangeProblem('1930', '1920')).toBe('end-before-start')
    expect(rangeProblem('1930-05', '1930-04')).toBe('end-before-start')
    expect(rangeProblem('1930-05-09', '1930-05-08')).toBe('end-before-start')
    expect(rangeProblem('1930-05-09', '1930-05-09')).toBeNull()
    expect(rangeProblem('1930-05', '1930')).toBeNull()
    expect(rangeProblem('1930', '')).toBeNull()
    expect(rangeProblem('1930', '~1920')).toBe('end-before-start')
    expect(rangeProblem('~1930', '1930-02')).toBeNull()
    expect(rangeProblem('1930-06-01', '1930')).toBeNull()
    expect(rangeProblem('1930-06-01', '1929')).toBe('end-before-start')
    expect(rangeProblem('1930-06-01', '1930-05')).toBe('end-before-start')
    expect(rangeProblem('', '1920')).toBeNull()
    expect(rangeProblem('spring 1900', '1800')).toBeNull()
    expect(rangeProblem('1930', 'in the war')).toBeNull()
  })
})
