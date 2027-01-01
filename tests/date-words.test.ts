// A date written in words is a date in every language the interface speaks.
import { describe, expect, it } from 'vitest'
import { toStored } from '../lib/dates-format'

const typed = (text: string) => { const r = toStored(text, { format: 'auto', lang: 'en' }); return r.ok ? r.iso : null }

describe('a date in words', () => {
  it.each([
    ['8 février 1950', '1950-02-08'], ['1er mai 1950', '1950-05-01'], ['8. Februar 1950', '1950-02-08'], ['8 März 1950', '1950-03-08'], ['8 серпня 1950', '1950-08-08'],
    ['8 lutego 1950', '1950-02-08'], ['8 sierpnia 1950', '1950-08-08'], ['8 agosto 1950', '1950-08-08'], ['8 de fevereiro de 1950', '1950-02-08'], ['Aug 8, 1970', '1970-08-08'],
    ['August 8th 1970', '1970-08-08'], ['février 1950', '1950-02'], ['~8 août 1950', '~1950-08-08'],
  ])('%s', (text, iso) => expect(typed(text)).toBe(iso))

  it.each(['8 sons 1950', 'born 8 May 1950', '8 May 1950 in Riga', 'весна 1950', '31 février 1950', 'Lima 8, 1950'])('"%s" is not taken for one', (text) => {
    expect(typed(text)).toBeNull()
  })
})
