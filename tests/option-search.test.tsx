// The lists of choices (components/ui/picker-list.tsx) and their search (lib/person-search.ts): what is found, in what order,
// and how the groups stand. Invented words only.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { OptionList, type PickerOption } from '@/components/ui/picker-list'
import { findOptions } from '@/lib/person-search'

const kinds = [
  { text: 'Близкие', group: 'Близость', search: 'Close' },
  { text: 'Слияние', group: 'Близость', search: 'Fused, без границ' },
  { text: 'Отдалённые', group: 'Отдаление и разрыв', search: 'Distant' },
  { text: 'Разрыв', group: 'Отдаление и разрыв', search: 'Cutoff' },
  { text: 'Примирение после разрыва', group: 'Отдаление и разрыв', search: 'Repaired' },
  { text: 'Конфликт', group: 'Ссоры и вражда', search: 'Conflict, споры и разрыв' },
  { text: 'Близость с конфликтом', group: 'Ссоры и вражда', search: 'Close and hostile' },
]
const found = (query: string) => findOptions(kinds, query).map((o) => o.text)

describe('the search of a list of choices', () => {
  it('puts the name first, then its group, then what is only in the description', () => {
    expect(found('разрыв')).toEqual(['Разрыв', 'Примирение после разрыва', 'Отдалённые', 'Конфликт'])
  })
  it('brings the group of the best row up in one piece', () => {
    expect(found('конфликт')).toEqual(['Конфликт', 'Близость с конфликтом'])
    expect(findOptions(kinds, 'близость').map((o) => o.group)).toEqual(['Ссоры и вражда', 'Близость', 'Близость'])
  })
  it('does not mind case, ё, spaces or the order of the words', () => {
    expect(found('  ОТДАЛЕННЫЕ ')).toEqual(['Отдалённые'])
    expect(found('конфликтом   близость')).toEqual(['Близость с конфликтом'])
    expect(found('conflict')).toEqual(['Конфликт', 'Близость с конфликтом'])
  })
  it('gives everything back in its own order for an empty box, and nothing for words no one has', () => {
    expect(found('   ')).toEqual(kinds.map((o) => o.text))
    expect(found('zzz')).toEqual([])
  })
})

const draw = (options: PickerOption[], more = {}) => renderToStaticMarkup(createElement(OptionList, { options, onPick: () => {}, ...more }))

describe('the list itself', () => {
  it('names every group once and keeps its rows together', () => {
    const html = draw(kinds.map((k) => ({ value: k.text, label: k.text, group: k.group })), { value: 'Разрыв' })
    expect(html.match(/class="picker-group"/g)).toHaveLength(3)
    expect(html.match(/class="picker-heading"/g)).toHaveLength(3)
  })
})
