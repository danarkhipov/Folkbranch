// collator(lang): the one way a list of names is put in order for a reader. It is cached, and it counts digits as
// numbers and ignores case and accents, which plain localeCompare does not: "Иванов 2" comes before "Иванов 10".
import { describe, expect, it } from 'vitest'
import { collator } from '@/lib/languages'

describe('collator', () => {
  it('is one object per language', () => {
    expect(collator('ru')).toBe(collator('ru'))
    expect(collator('ru')).not.toBe(collator('en'))
  })

  it('puts numbers in number order and ignores case', () => {
    const names = ['Иванов 10', 'иванов 2', 'Иванов 1']
    expect([...names].sort(collator('ru').compare)).toEqual(['Иванов 1', 'иванов 2', 'Иванов 10'])
    expect(['Place 10', 'Place 2'].sort((a, b) => a.localeCompare(b))).toEqual(['Place 10', 'Place 2'])
    expect(['Place 10', 'Place 2'].sort(collator('en').compare)).toEqual(['Place 2', 'Place 10'])
  })

  it('sorts by the reader\'s alphabet', () => {
    expect(['o', 'ñ', 'n'].sort(collator('es').compare)).toEqual(['n', 'ñ', 'o'])
    // Accents and case are ties here (base sensitivity): the Russian letters ye and yo keep the order they came in.
    expect(collator('ru').compare('е', 'ё')).toBe(0)
    expect(['ж', 'ё', 'е'].sort(collator('ru').compare)).toEqual(['ё', 'е', 'ж'])
  })
})
