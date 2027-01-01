// What a file from another program says and the card has no field for must not be lost on the way in or out.
import { describe, expect, it } from 'vitest'
import { parseGedcom, unreadTags, writeGedcom } from '../lib/gedcom'
import { fromGedDate, toGedDate } from '../lib/gedcom-dates'
import { rangeProblem } from '../lib/date-segments'
import { yearOf, type Graph } from '../lib/types'

const file = (body: string) => `0 HEAD\n1 CHAR UTF-8\n${body}\n0 TRLR`

describe('dates of other calendars and before our era', () => {
  it.each(['@#DJULIAN@ 11 FEB 1700', '@#DHEBREW@ 13 CSH 5700', '@#DFRENCH R@ 1 VEND 12', '44 B.C.', '11 FEB 1731/32', 'INT 1850 (about the war)', 'BET @#DJULIAN@ 1700 AND @#DJULIAN@ 1701'])('"%s" comes back as it was', (date) => {
    const stored = fromGedDate(date)
    expect(stored).not.toContain('@')
    expect(toGedDate(stored)).toBe(date)
  })

  it('is written with single "@" in the file, and read back the same', () => {
    const graph = { persons: [{ id: 'a', givenName: 'A', surname: 'B', sex: 'U', birthDate: 'JULIAN 11 FEB 1700', birthPlace: '', deathDate: '', living: false, facts: [], sources: [] }], parentChild: [], unions: [], ties: [] } as unknown as Graph
    const out = writeGedcom(graph, { hideLiving: false, source: 'Folkbranch' })
    expect(out).toContain('2 DATE @#DJULIAN@ 11 FEB 1700')
    expect(parseGedcom(out).persons[0].birthDate).toBe('JULIAN 11 FEB 1700')
  })

  it('a person\'s own words that mention a calendar stay a phrase', () => {
    expect(toGedDate('Julian calendar, spring')).toBe('(Julian calendar, spring)')
  })

  it('counts no age by a year of another calendar or before our era', () => {
    expect(yearOf('HEBREW 13 CSH 5700')).toBeNull()
    expect(yearOf('120 B.C.')).toBeNull()
    expect(yearOf('JULIAN 11 FEB 1700')).toBe(1700)
  })
})

describe('periods', () => {
  it('a residence or a job keeps FROM … TO, a birth keeps BET … AND', () => {
    const src = file('0 @I1@ INDI\n1 NAME A /B/\n1 BIRT\n2 DATE BET 1880 AND 1890\n1 RESI\n2 DATE FROM 1900 TO 1910\n1 OCCU smith\n2 DATE FROM 1920\n1 EDUC\n2 DATE TO 1899')
    const [p] = parseGedcom(src).persons
    const graph = { persons: [{ ...p, id: 'a', birthPlace: '', deathDate: '', living: false, sources: [] }], parentChild: [], unions: [], ties: [] } as unknown as Graph
    const out = writeGedcom(graph, { hideLiving: false, source: 'Folkbranch' }).split('\n').filter((l) => l.startsWith('2 DATE'))
    expect(out).toEqual(['2 DATE BET 1880 AND 1890', '2 DATE FROM 1900 TO 1910', '2 DATE FROM 1920', '2 DATE TO 1899'])
  })

  it('a start "before" or an end "after" a year contradicts nothing', () => {
    expect(rangeProblem('<1950', '1940')).toBeNull()
    expect(rangeProblem('1950', '>1940')).toBeNull()
    expect(rangeProblem('>1950', '1940')).toBe('end-before-start')
  })
})

describe('who has died', () => {
  it('a burial or a cremation with no death record says so', () => {
    const src = file('0 @I1@ INDI\n1 NAME A /B/\n1 BURI\n2 DATE 1990\n0 @I2@ INDI\n1 NAME C /B/\n1 CREM')
    expect(parseGedcom(src).persons.map((p) => p.dead)).toEqual([true, true])
  })
})

const person = `0 @I1@ INDI
1 NAME Ivan /Sample/
2 NPFX Dr.
2 NSFX Jr.
1 SEX X
1 BIRT
2 DATE 1880
1 BIRT
2 DATE 1881
2 SOUR @S1@
1 DEAT
2 DATE 1940
2 AGE 60y
2 CAUS fever
2 ADDR Invented Street 1
1 REFN A-17
1 NAME Jan //
2 TYPE immigrant
1 SOUR @S1@
2 DATA
3 TEXT the line of the register
1 CHAN
2 DATE 1 JAN 2000
1 FAMS @F1@
0 @F1@ FAM
1 HUSB @I1@
1 NOTE married in secret
1 CENS
2 DATE 1910
0 @S1@ SOUR
1 TITL Invented register
1 AUTH A. Clerk
1 PUBL Town press`

describe('lines no field takes', () => {
  it('are kept with the person as the file wrote them', () => {
    const kept = parseGedcom(file(person)).persons[0].kept!.join('\n')
    for (const words of ['2 NPFX Dr.', '2 NSFX Jr.', '1 SEX X', '2 DATE 1881', '2 AGE 60y', '2 CAUS fever', '2 ADDR Invented Street 1', '1 REFN A-17', '2 TYPE immigrant', '3 TEXT the line of the register', '0 FAM Ivan Sample', '1 NOTE married in secret', '1 CENS', '0 SOUR Invented register', '1 AUTH A. Clerk', '1 PUBL Town press']) expect(kept).toContain(words)
    expect(kept).not.toContain('1 CHAN')
    expect(kept.match(/A\. Clerk/g)).toHaveLength(1)
  })

  it('are said to be kept by the preview; what nobody owns is said to be left behind', () => {
    const unread = unreadTags(file(`${person}\n0 @S9@ SOUR\n1 TITL Unused\n1 AUTH Nobody\n0 @X1@ _TASK\n1 NOTE x`))
    expect(unread.find((u) => u.tag === 'DEAT.CAUS')?.kept).toBe(true)
    expect(unread.find((u) => u.tag === '_TASK')?.kept).toBe(false)
    expect(unread.filter((u) => u.tag === 'SOUR.AUTH').map((u) => u.kept).sort()).toEqual([false, true])
  })
})
