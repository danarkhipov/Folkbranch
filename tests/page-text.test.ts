import { describe, expect, it } from 'vitest'
import { diffLines, GUARDED_WEIGHT, pageLines, pageText, pageWeight } from '../lib/page-text'

const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })

describe('how much a page holds', () => {
  it('counts words given as plain text, as programs send them', () => {
    expect(pageWeight([{ type: 'paragraph', content: 'слово' }])).toBe(5)
  })
  it('is 0 for an empty document, an empty paragraph and blanks', () => {
    for (const empty of [[], [{ type: 'paragraph' }], [{ type: 'paragraph', content: [] }], [para('   '), para('')], null, 'x', undefined]) expect(pageWeight(empty)).toBe(0)
  })
  it('counts letters, also nested and in links, and a weight for a photo, a file or a page link', () => {
    expect(pageWeight([para('abc')])).toBe(3)
    expect(pageWeight([{ type: 'bulletListItem', content: [{ type: 'link', href: 'x', content: [{ type: 'text', text: 'link', styles: {} }] }], children: [para('inner')] }])).toBe(9)
    expect(pageWeight([{ type: 'image', props: { url: '/api/v1/media/a/file' } }])).toBeGreaterThanOrEqual(GUARDED_WEIGHT)
    expect(pageWeight([{ type: 'pageLink', props: { pageId: 'p' } }])).toBeGreaterThanOrEqual(GUARDED_WEIGHT)
    expect(pageWeight([{ type: 'image', props: { url: '' } }])).toBe(0)
  })
})

describe('a page as text', () => {
  it('one line a block, nested blocks indented, mentions and tags written out', () => {
    const blocks = [para('First'), { type: 'paragraph', content: [{ type: 'text', text: 'Met ', styles: {} }, { type: 'mention', props: { personId: 'x', label: 'Anna' } }, { type: 'text', text: ' ', styles: {} }, { type: 'tag', props: { name: 'war' } }], children: [para('nested')] }]
    expect(pageLines(blocks)).toEqual(['First', 'Met @Anna #war', '  nested'])
    expect(pageText('Title', blocks)).toBe('Title\nFirst\nMet @Anna #war\n  nested')
  })
  it('shows a photo or a file as its kind', () => {
    expect(pageLines([{ type: 'image', props: { url: '/x' } }])).toEqual(['[image]'])
  })
})

describe('the difference of two versions', () => {
  it('marks what only one has, keeps what both have', () => {
    expect(diffLines(['a', 'b', 'c'], ['a', 'x', 'c'])).toEqual([{ kind: 'same', text: 'a' }, { kind: 'mine', text: 'b' }, { kind: 'theirs', text: 'x' }, { kind: 'same', text: 'c' }])
  })
  it('identical texts are all the same, and empty against full is all one side', () => {
    expect(diffLines(['a'], ['a']).every((r) => r.kind === 'same')).toBe(true)
    expect(diffLines([], ['a', 'b'])).toEqual([{ kind: 'theirs', text: 'a' }, { kind: 'theirs', text: 'b' }])
  })
  it('does not stall on a very long page: both are shown whole', () => {
    const long = Array.from({ length: 3000 }, (_, i) => `line ${i}`)
    const t0 = Date.now()
    const out = diffLines(long, long.map((l) => l + '!'))
    expect(Date.now() - t0).toBeLessThan(2000)
    expect(out.length).toBe(6000)
  })
})
