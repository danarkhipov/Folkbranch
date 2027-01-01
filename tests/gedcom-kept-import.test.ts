// An import keeps every word a file has for a person, on a new card and on one that is already there. Invented people only.
import { describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import type { Actor } from '../lib/ops/core'
import { exportGedcom, importGedcom } from '../lib/ops/gedcom'
import { pageLines } from '../lib/page-text'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const ged = (note: string) => `0 HEAD
0 @I1@ INDI
1 NAME Нина /Пробная/
1 SEX F
1 BIRT
2 DATE 1901
1 DEAT
2 CAUS тиф
1 NOTE ${note}
0 TRLR`
const text = () => [...getDb().select().from(schema.pages).all().flatMap((p) => pageLines(JSON.parse(p.content))), ...getDb().select().from(schema.stories).all().flatMap((s) => s.body.split('\n'))]

describe('the words of a file', () => {
  it('come in with the card, are not repeated by the same file, and a new note is added beside the old', () => {
    importGedcom(owner, ged('первая заметка'), 'add')
    expect(text()).toContain('2 CAUS тиф')
    expect(text()).toContain('первая заметка')
    const pages = getDb().select().from(schema.pages).all().length
    importGedcom(owner, ged('первая заметка'), 'merge')
    expect(getDb().select().from(schema.pages).all()).toHaveLength(pages)
    importGedcom(owner, ged('вторая заметка'), 'merge')
    expect(text()).toContain('первая заметка')
    expect(text()).toContain('вторая заметка')
    expect(getDb().select().from(schema.persons).all()).toHaveLength(1)
  })
})

describe('the pages of a person', () => {
  it('leave with a file that hides nobody, come back as text, and stay out when the living are hidden', () => {
    const full = exportGedcom(owner, false)
    expect(full).toContain('NOTE первая заметка')
    expect(full).toContain('CAUS тиф')
    expect(exportGedcom(owner, true)).not.toContain('заметка')
    const pages = getDb().select().from(schema.pages).all().length
    importGedcom(owner, full, 'merge')
    expect(getDb().select().from(schema.pages).all()).toHaveLength(pages)
  })
})
