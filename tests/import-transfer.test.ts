// Importing a tree into the archive: a loop in ancestry, the encoding of an upload, its size, and dates that keep one
// stored form. Invented people only.
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import { OpError, type Actor } from '../lib/ops/core'
import { exportGedcom, importGedcom, previewGedcom, uploadedTree } from '../lib/ops/gedcom'
import * as people from '../lib/ops/people'
import { listHistory } from '../lib/ops/settings'
import { MAX_TREE_CHARS } from '../lib/import-formats'

const owner: Actor = { userId: 'u-transfer', name: 'Ольга', role: 'owner', personId: null }
const indi = (x: string, given: string, born = '') => `0 @${x}@ INDI\n1 NAME ${given} /Петлин/\n1 SEX M\n${born ? `1 BIRT\n2 DATE ${born}\n` : ''}`
const fam = (x: string, father: string, child: string) => `0 @${x}@ FAM\n1 HUSB @${father}@\n1 CHIL @${child}@\n`
const ged = (...records: string[]) => `0 HEAD\n1 GEDC\n2 VERS 5.5.1\n${records.join('')}0 TRLR\n`
const linksOf = (ids: Record<string, string>, x: string) => getDb().select().from(schema.parentChild).where(eq(schema.parentChild.childId, ids[`@${x}@`])).all()

describe('a loop in ancestry', () => {
  const file = ged(indi('A', 'Арсений'), indi('B', 'Борис'), indi('C', 'Савва'), fam('F1', 'A', 'B'), fam('F2', 'B', 'A'), fam('F3', 'B', 'C'))

  it('is named in the preview before anything is imported', () => {
    expect(previewGedcom(owner, file).loops).toEqual([{ parent: 'Борис Петлин', child: 'Арсений Петлин', through: ['Арсений Петлин', 'Борис Петлин'] }])
  })

  it('does not cancel the import: the rest comes in, and the answer and the history name the link left out', () => {
    const done = importGedcom(owner, file, 'add')
    expect(done.persons).toBe(3)
    expect(linksOf(done.ids, 'B')).toHaveLength(1)
    expect(linksOf(done.ids, 'C')).toHaveLength(1)
    expect(linksOf(done.ids, 'A')).toHaveLength(0)
    expect(done.loops).toHaveLength(1)
    expect(listHistory(owner, 1)[0].summary).toContain('Борис Петлин → Арсений Петлин')
  })

  it('is found against the archive when merging', () => {
    const father = people.createPerson(owner, { givenName: 'Ефим', surname: 'Кольцов', sex: 'M', birthDate: '1900' })
    people.createPerson(owner, { givenName: 'Захар', surname: 'Кольцов', sex: 'M', birthDate: '1925' }, { type: 'son', to: father.id })
    const turned = ged('0 @S@ INDI\n1 NAME Захар /Кольцов/\n1 SEX M\n1 BIRT\n2 DATE 1925\n', '0 @E@ INDI\n1 NAME Ефим /Кольцов/\n1 SEX M\n1 BIRT\n2 DATE 1900\n', fam('F1', 'S', 'E'))
    const preview = previewGedcom(owner, turned)
    expect(preview.loops).toEqual([])
    expect(preview.mergeLoops).toMatchObject([{ parent: 'Захар Кольцов', child: 'Ефим Кольцов' }])
    expect(preview.newLinks).toBe(0)
    const done = importGedcom(owner, turned, 'merge')
    expect(done.loops).toHaveLength(1)
    expect(linksOf(done.ids, 'E')).toHaveLength(0)
  })
})

describe('parents and dates through the archive', () => {
  it('keeps birth and adoptive parents from a file and back into one, with dates in the form the card saves', () => {
    const file = ged(indi('M', 'Матвей', '12 MAR 1890'), indi('N', 'Назар'), indi('K', 'Клим'), fam('F1', 'M', 'K'), fam('F2', 'N', 'K'))
      .replace('1 NAME Клим /Петлин/', '1 NAME Клим /Петлин/\n1 FAMC @F2@\n2 PEDI adopted')
    const done = importGedcom(owner, file, 'add')
    expect(people.getPersonRow(done.ids['@M@']).birthDate).toBe('1890-03-12')
    expect(linksOf(done.ids, 'K').map((l) => l.kind).sort()).toEqual(['adopted', 'birth'])
    const out = exportGedcom(owner, false)
    expect(out).toContain('2 DATE 12 MAR 1890')
    expect(out).toContain('2 PEDI adopted')
  })

  it('a merge does not repeat a fact whose date an older version stored the other way round', () => {
    const card = people.createPerson(owner, { givenName: 'Фома', surname: 'Старов', sex: 'M', birthDate: '1900', facts: [{ kind: 'Профессия', date: '12.03.1920', place: '', note: 'плотник' }] as never })
    importGedcom(owner, ged('0 @T@ INDI\n1 NAME Фома /Старов/\n1 SEX M\n1 BIRT\n2 DATE 1900\n1 OCCU плотник\n2 DATE 12 MAR 1920\n'), 'merge')
    expect(JSON.parse(people.getPersonRow(card.id).facts)).toHaveLength(1)
  })
})

describe('an uploaded file', () => {
  const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0)).buffer
  const cp1251Name = '\xcf\xb8\xf2\xf0 /\xd2\xe5\xf1\xf2\xee\xe2/'

  it('in an older Windows encoding is read, not garbled', () => {
    expect(uploadedTree(bytes(ged(`0 @P@ INDI\n1 NAME ${cp1251Name}\n`)), null, true)).toContain('Пётр /Тестов/')
  })
  it('that cannot be told for certain is refused unless the sender names the encoding', () => {
    const doubtful = bytes(ged('0 @P@ INDI\n1 NAME \xc9 /X/\n'))
    expect(() => uploadedTree(doubtful, null, true)).toThrow(OpError)
    expect(uploadedTree(doubtful, 'windows-1252', true)).toContain('É /X/')
  })
  it('too large to read is refused with the limit, before it is parsed', () => {
    const huge = 'x'.repeat(MAX_TREE_CHARS + 1)
    for (const read of [() => previewGedcom(owner, huge), () => importGedcom(owner, huge)]) expect(read).toThrow(/30/)
  })
})
