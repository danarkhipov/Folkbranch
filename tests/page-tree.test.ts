import { describe, expect, it } from 'vitest'
import { ancestors, edgeScroll, flatten, headingsOf, LONG_PRESS_MS, LONG_PRESS_SLOP, longPress, parentOf, placement, rootPage, shift } from '../lib/page-tree'
import type { PageMeta } from '../lib/types'

const page = (id: string, position: number, parentPageId: string | null = null): PageMeta => ({ id, personId: 'x', parentPageId, title: id, icon: '', position, updatedAt: 0 })
// bio
//   ports
//   war
//     letters
// photos   (a second top-level page, as an older version let people make; there is one root, so it stands inside bio)
const pages = [page('bio', 1), page('ports', 1, 'bio'), page('war', 2, 'bio'), page('letters', 1, 'war'), page('photos', 3)]
const by = (id: string) => pages.find((p) => p.id === id)!
const order = (list: PageMeta[]) => flatten(list).map((r) => `${'-'.repeat(r.depth)}${r.page.id}`)
const apply = (id: string, to: { parentPageId: string | null; position: number } | null) => pages.map((p) => (p.id === id && to ? { ...p, ...to } : p))

describe('the page tree', () => {
  it('reads top to bottom, and a collapsed page hides what is under it', () => {
    expect(order(pages)).toEqual(['bio', '-ports', '-war', '--letters', '-photos'])
    expect(flatten(pages, new Set(['war'])).map((r) => r.page.id)).toEqual(['bio', 'ports', 'war', 'photos'])
    expect(flatten(pages).find((r) => r.page.id === 'war')!.children).toBe(1)
  })

  it('puts a page whose parent belongs to nobody here inside the root, after the others', () => {
    expect(order([...pages, page('lost', 3, 'elsewhere')]).at(-1)).toBe('-lost')
  })

  it('has one root: the first top-level page by position, then id; only it has no parent', () => {
    expect(rootPage(pages)!.id).toBe('bio')
    expect(rootPage([page('b', 1), page('a', 1), page('c', 0, 'a')])!.id).toBe('a')
    expect(rootPage([])).toBeNull()
    expect(parentOf(pages, by('bio'))).toBeNull()
    expect(parentOf(pages, by('photos'))).toBe('bio')
    expect(flatten(pages).filter((r) => r.depth === 0).map((r) => r.page.id)).toEqual(['bio'])
  })

  it('offers no place beside the root or above it: nothing is dropped there, and the root is dropped nowhere', () => {
    for (const id of ['ports', 'war', 'letters', 'photos']) for (const zone of ['before', 'after'] as const) expect(placement(pages, id, by('bio'), zone), `${id} ${zone}`).toBeNull()
    for (const target of ['ports', 'war', 'letters', 'photos']) for (const zone of ['before', 'after', 'inside'] as const) expect(placement(pages, 'bio', by(target), zone), `bio ${zone} ${target}`).toBeNull()
    // Inside the root is where "the top level" is.
    expect(placement(pages, 'letters', by('bio'), 'inside')).toMatchObject({ parentPageId: 'bio' })
    expect(shift(pages, 'bio', 'up')).toBeNull(); expect(shift(pages, 'bio', 'down')).toBeNull(); expect(shift(pages, 'bio', 'indent')).toBeNull()
    // A page directly in the root cannot go "out one level": there is no level above.
    expect(shift(pages, 'ports', 'outdent')).toBeNull()
  })

  it('names the pages above one, the top first', () => {
    expect(ancestors(pages, 'letters').map((p) => p.id)).toEqual(['bio', 'war'])
    expect(ancestors(pages, 'bio')).toEqual([])
  })

  it('drops a page before, after or inside another', () => {
    expect(order(apply('photos', placement(pages, 'photos', by('ports'), 'before')))).toEqual(['bio', '-photos', '-ports', '-war', '--letters'])
    expect(order(apply('photos', placement(pages, 'photos', by('ports'), 'after')))).toEqual(['bio', '-ports', '-photos', '-war', '--letters'])
    expect(order(apply('photos', placement(pages, 'photos', by('war'), 'inside')))).toEqual(['bio', '-ports', '-war', '--letters', '--photos'])
    expect(order(apply('letters', placement(pages, 'letters', by('photos'), 'inside')))).toEqual(['bio', '-ports', '-war', '-photos', '--letters'])
  })

  it('refuses a drop into the page itself or under it, and a drop that changes nothing', () => {
    expect(placement(pages, 'bio', by('letters'), 'inside')).toBeNull()
    expect(placement(pages, 'war', by('war'), 'after')).toBeNull()
    expect(placement(pages, 'ports', by('war'), 'before')).toBeNull()
    expect(placement(pages, 'war', by('ports'), 'after')).toBeNull()
    expect(placement(pages, 'letters', by('war'), 'inside')).toBeNull()
  })

  it('moves from the keyboard: up, down, into the page above, out to the parent level', () => {
    expect(order(apply('war', shift(pages, 'war', 'up')))).toEqual(['bio', '-war', '--letters', '-ports', '-photos'])
    expect(order(apply('war', shift(pages, 'war', 'down')))).toEqual(['bio', '-ports', '-photos', '-war', '--letters'])
    expect(shift(pages, 'photos', 'down')).toBeNull()
    expect(order(apply('war', shift(pages, 'war', 'indent')))).toEqual(['bio', '-ports', '--war', '---letters', '-photos'])
    expect(shift(pages, 'ports', 'indent')).toBeNull()
    expect(order(apply('letters', shift(pages, 'letters', 'outdent')))).toEqual(['bio', '-ports', '-war', '-letters', '-photos'])
    expect(shift(pages, 'bio', 'outdent')).toBeNull()
  })

  it('places a copy right after the original', () => {
    const to = placement(pages, 'copy', by('ports'), 'after')!
    expect(order([...pages, { ...page('copy', 0), ...to }])).toEqual(['bio', '-ports', '-copy', '-war', '--letters', '-photos'])
  })
})

describe('dragging with a finger', () => {
  it('waits for a still finger, starts the drag after the press, and gives a swipe back to scrolling', () => {
    expect(longPress(0, 0, 0)).toBe('wait')
    expect(longPress(LONG_PRESS_MS - 1, 2, 2)).toBe('wait')
    expect(longPress(LONG_PRESS_MS, LONG_PRESS_SLOP - 1, 0)).toBe('drag')
    expect(longPress(120, 0, LONG_PRESS_SLOP + 1)).toBe('cancel')
    expect(longPress(LONG_PRESS_MS, LONG_PRESS_SLOP + 1, 0)).toBe('cancel')
  })

  it('scrolls toward an edge, faster the nearer it is, and not at all in the middle', () => {
    expect(edgeScroll(300, 100, 500)).toBe(0)
    expect(edgeScroll(100, 100, 500)).toBeLessThan(0)
    expect(edgeScroll(499, 100, 500)).toBeGreaterThan(0)
    expect(Math.abs(edgeScroll(105, 100, 500))).toBeGreaterThan(Math.abs(edgeScroll(120, 100, 500)))
    expect(edgeScroll(-40, 100, 500)).toBe(edgeScroll(100, 100, 500))
    expect(edgeScroll(110, 100, 500, 56)).toBeLessThan(0)
  })
})

describe('the contents of a page', () => {
  it('lists the headings of three levels with their text, nested ones too', () => {
    const blocks = [
      { id: 'a', type: 'heading', props: { level: 1 }, content: [{ type: 'text', text: 'Childhood' }], children: [] },
      { id: 'b', type: 'paragraph', content: [{ type: 'text', text: 'text' }], children: [{ id: 'c', type: 'heading', props: { level: 3 }, content: [{ type: 'text', text: 'In ' }, { type: 'mention', props: { label: 'Odessa' } }], children: [] }] },
      { id: 'd', type: 'heading', props: { level: 2 }, content: [], children: [] },
      { id: 'e', type: 'heading', props: { level: 2 }, content: [{ type: 'link', content: [{ type: 'text', text: 'War' }] }], children: [] },
    ]
    expect(headingsOf(blocks)).toEqual([{ id: 'a', level: 1, text: 'Childhood' }, { id: 'c', level: 3, text: 'In Odessa' }, { id: 'e', level: 2, text: 'War' }])
  })
})
