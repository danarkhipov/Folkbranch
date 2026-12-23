// The pages the "@" popup offers after the people: filtered by the typed words in the title or the path above, never the page
// being written, at most five, with the count of those left out.
import { describe, expect, it } from 'vitest'
import { matchPages } from '@/lib/page-mentions'
import type { PageMeta } from '@/lib/types'

const page = (id: string, title: string, parentPageId: string | null = null, position = 0) => ({ id, title, parentPageId, position, icon: '' }) as unknown as PageMeta

describe('matchPages', () => {
  const pages = [page('a', 'Biography'), page('b', 'The Farm', 'a'), page('c', 'Barn', 'b'), page('d', 'Écrit'), ...Array.from({ length: 6 }, (_, i) => page(`z${i}`, `Zebra ${i}`, null, i + 1))]
  it('lists the pages in tree order with the path above, without the page being written', () => {
    const r = matchPages(pages, 'a', 'farm', 'Untitled')
    expect(r.shown.map((m) => [m.page.id, m.path])).toEqual([['b', 'Biography'], ['c', 'Biography › The Farm']])
    expect(matchPages(pages, 'b', 'farm', 'Untitled').shown.map((m) => m.page.id)).toEqual(['c'])
  })
  it('matches case and accents aside, and an empty query matches all', () => {
    expect(matchPages(pages, 'x', 'ECRIT', 'Untitled').shown.map((m) => m.page.id)).toEqual(['d'])
    expect(matchPages(pages, 'x', 'ecrit', 'Untitled').shown).toHaveLength(1)
    expect(matchPages(pages, 'x', '', 'Untitled').shown).toHaveLength(5)
  })
  it('shows at most five and says how many more fit', () => {
    expect(matchPages(pages, 'x', 'zebra', 'Untitled')).toMatchObject({ more: 1 })
    expect(matchPages(pages, 'x', 'zebra 5', 'Untitled')).toMatchObject({ more: 0 })
  })
})
