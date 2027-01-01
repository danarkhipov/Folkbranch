// One base for comparing written words (lib/util/fold.ts): the search, the person picker, page titles and places agree.
// Invented words only.
import { describe, expect, it } from 'vitest'
import { matchPages } from '../lib/page-mentions'
import { matchPeople } from '../lib/person-search'
import { findPlace } from '../lib/places'
import { normal } from '../lib/search/words'
import { fold, foldText } from '../lib/util/fold'
import type { PageMeta, Place } from '../lib/types'

const search = (a: string, b: string) => normal(a) === normal(b)
const picker = (a: string, b: string) => matchPeople([{ search: a }], b).length > 0
const pageTitle = (a: string, b: string) => matchPages([{ id: '1', title: a, parentPageId: null, position: 0 } as unknown as PageMeta], '', b, '').shown.length > 0
const place = (a: string, b: string) => !!findPlace(b, [{ id: '1', name: a, kind: '', parentId: null, otherNames: [], lat: null, lon: null, note: '', updatedAt: 0 } as Place])

// written, typed, the same
const TABLE: [string, string, boolean][] = [
  ['José', 'Jose', true],
  ['Алёна', 'Алена', true],
  ['Андрей', 'Андреи', false],
  ['Barça', 'Barca', true],
  // typed as a letter and a separate accent mark, as some keyboards and file names do
  ['José', 'Jose', true],
  ['Nguyễn', 'Nguyen', true],
]

describe('written words', () => {
  it.each(TABLE)('%s ~ %s', (a, b, same) => expect([picker(a, b), pageTitle(a, b), place(a, b), foldText(a) === foldText(b)]).toEqual([same, same, same, same]))
  it('the search marks a match where it stands, so it takes one letter for one', () => {
    expect([search('José', 'Jose'), fold('Алёна Łódź').length]).toEqual([true, 'Алёна Łódź'.length])
  })
})
